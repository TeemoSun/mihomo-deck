package mihomo

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"

	"golang.org/x/sys/unix"
	"gopkg.in/yaml.v3"
)

// HotPatchKeys lists top-level config fields handled at runtime by Mihomo's PATCH /configs endpoint.
var HotPatchKeys = []string{
	"mode",
	"bind-address",
	"mixed-port",
	"port",
	"socks-port",
	"redir-port",
	"tproxy-port",
	"log-level",
	"find-process-mode",
	"allow-lan",
	"ipv6",
	"sniffing",
	"tcp-concurrent",
	"tun",
}

// ReloadRequiredKeys lists General fields exposed in settings that Mihomo ignores on PATCH /configs
// and only applies on config file reload or core restart.
var ReloadRequiredKeys = []string{
	"unified-delay",
	"geodata-mode",
	"geo-auto-update",
	"geo-update-interval",
	"global-ua",
}

var (
	hotPatchSet       = toSet(HotPatchKeys)
	reloadRequiredSet = toSet(ReloadRequiredKeys)
	portKeySet        = toSet([]string{"mixed-port", "port", "socks-port", "redir-port", "tproxy-port"})
	boolKeySet        = toSet([]string{"allow-lan", "ipv6", "sniffing", "tcp-concurrent", "unified-delay", "geodata-mode", "geo-auto-update"})
	enumRules         = map[string]map[string]struct{}{
		"mode":              toSet([]string{"rule", "global", "direct"}),
		"log-level":         toSet([]string{"silent", "error", "warning", "info", "debug"}),
		"find-process-mode": toSet([]string{"always", "strict", "off"}),
	}
	tunEnumRules = map[string]map[string]struct{}{
		"stack":    toSet([]string{"system", "gvisor", "mixed"}),
		"dns-mode": toSet([]string{"normal", "fake-ip", "redir-host"}),
	}
	tunBoolKeySet = toSet([]string{"enable", "auto-route", "auto-detect-interface"})
)

func toSet(items []string) map[string]struct{} {
	set := make(map[string]struct{}, len(items))
	for _, item := range items {
		set[item] = struct{}{}
	}
	return set
}

// ConfigFileStatus describes whether Mihomo YAML config management is enabled and writable.
type ConfigFileStatus struct {
	Managed            bool     `json:"managed"`
	Path               string   `json:"path,omitempty"`
	Writable           bool     `json:"writable"`
	Error              string   `json:"error,omitempty"`
	HotPatchKeys       []string `json:"hotPatchKeys"`
	ReloadRequiredKeys []string `json:"reloadRequiredKeys"`
}

// ParsedConfigPatch holds validated config changes partitioned into hot-patch vs reload-required sets.
type ParsedConfigPatch struct {
	All                map[string]any
	HotPatch           map[string]any
	HotPatchKeys       []string
	ReloadRequiredKeys []string
}

// ParseConfigPatch validates a PATCH /api/mihomo/configs JSON payload against known Mihomo config keys.
func ParseConfigPatch(raw []byte) (ParsedConfigPatch, error) {
	var rawMap map[string]any
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(&rawMap); err != nil {
		return ParsedConfigPatch{}, fmt.Errorf("无效的 JSON 请求体")
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		return ParsedConfigPatch{}, fmt.Errorf("无效的 JSON 请求体")
	}
	if len(rawMap) == 0 {
		return ParsedConfigPatch{}, fmt.Errorf("未提供任何需要更新的配置项")
	}

	parsed := ParsedConfigPatch{
		All:      make(map[string]any, len(rawMap)),
		HotPatch: make(map[string]any),
	}
	for key, val := range rawMap {
		normalized, err := validateTopLevelField(key, val)
		if err != nil {
			return ParsedConfigPatch{}, err
		}
		parsed.All[key] = normalized
		if _, ok := hotPatchSet[key]; ok {
			parsed.HotPatch[key] = cloneFieldValue(normalized)
			parsed.HotPatchKeys = append(parsed.HotPatchKeys, key)
		} else if _, ok := reloadRequiredSet[key]; ok {
			parsed.ReloadRequiredKeys = append(parsed.ReloadRequiredKeys, key)
		}
	}
	slices.Sort(parsed.HotPatchKeys)
	slices.Sort(parsed.ReloadRequiredKeys)
	return parsed, nil
}

func cloneFieldValue(v any) any {
	if m, ok := v.(map[string]any); ok {
		return maps.Clone(m)
	}
	return v
}

func validateTopLevelField(key string, val any) (any, error) {
	if _, ok := boolKeySet[key]; ok {
		b, ok := val.(bool)
		if !ok {
			return nil, fmt.Errorf("配置项 %s 必须为布尔值", key)
		}
		return b, nil
	}
	if _, ok := portKeySet[key]; ok {
		n, err := parseWholeInt(val, 0, 65535)
		if err != nil {
			return nil, fmt.Errorf("端口 %s 须为 0–65535 的整数", key)
		}
		return n, nil
	}
	if key == "geo-update-interval" {
		n, err := parseWholeInt(val, 0, 1<<31-1)
		if err != nil {
			return nil, fmt.Errorf("Geo 更新间隔须为非负整数")
		}
		return n, nil
	}
	if allowed, ok := enumRules[key]; ok {
		s, ok := val.(string)
		if !ok {
			return nil, fmt.Errorf("配置项 %s 必须为字符串", key)
		}
		lower := strings.ToLower(strings.TrimSpace(s))
		if _, valid := allowed[lower]; !valid {
			return nil, fmt.Errorf("配置项 %s 的值 %q 无效", key, s)
		}
		return lower, nil
	}
	if key == "bind-address" || key == "global-ua" {
		s, ok := val.(string)
		if !ok {
			return nil, fmt.Errorf("配置项 %s 必须为字符串", key)
		}
		return s, nil
	}
	if key == "tun" {
		obj, ok := val.(map[string]any)
		if !ok || len(obj) == 0 {
			return nil, fmt.Errorf("tun 配置必须为非空对象")
		}
		clean := make(map[string]any, len(obj))
		for subKey, subVal := range obj {
			norm, err := validateTunField(subKey, subVal)
			if err != nil {
				return nil, err
			}
			clean[subKey] = norm
		}
		return clean, nil
	}
	return nil, fmt.Errorf("不支持的配置项: %s", key)
}

func validateTunField(key string, val any) (any, error) {
	if _, ok := tunBoolKeySet[key]; ok {
		b, ok := val.(bool)
		if !ok {
			return nil, fmt.Errorf("tun.%s 必须为布尔值", key)
		}
		return b, nil
	}
	if allowed, ok := tunEnumRules[key]; ok {
		s, ok := val.(string)
		if !ok {
			return nil, fmt.Errorf("tun.%s 必须为字符串", key)
		}
		lower := strings.ToLower(strings.TrimSpace(s))
		if _, valid := allowed[lower]; !valid {
			return nil, fmt.Errorf("tun.%s 的值 %q 无效", key, s)
		}
		return lower, nil
	}
	return nil, fmt.Errorf("不支持的 tun 配置项: %s", key)
}

func parseWholeInt(val any, min, max int) (int, error) {
	num, ok := val.(json.Number)
	if !ok {
		return 0, errors.New("not integer")
	}
	s := num.String()
	n, err := strconv.Atoi(s)
	if err != nil || n < min || n > max {
		return 0, errors.New("out of range")
	}
	return n, nil
}

// InspectConfigFile checks whether path is configured and readable/writable by the current process.
func InspectConfigFile(path string) ConfigFileStatus {
	status := ConfigFileStatus{
		HotPatchKeys:       slices.Clone(HotPatchKeys),
		ReloadRequiredKeys: slices.Clone(ReloadRequiredKeys),
	}
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return status
	}
	status.Managed = true
	abs, err := filepath.Abs(trimmed)
	if err != nil {
		status.Path = trimmed
		status.Error = fmt.Sprintf("无效的配置文件路径: %v", err)
		return status
	}
	status.Path = abs

	resolved, info, errMsg := resolveConfigFile(abs)
	if errMsg != "" {
		status.Error = errMsg
		return status
	}
	_ = info
	if err := unix.Access(resolved, unix.R_OK|unix.W_OK); err != nil {
		if errors.Is(err, syscall.EACCES) || errors.Is(err, syscall.EPERM) || errors.Is(err, syscall.EROFS) {
			status.Error = fmt.Sprintf("配置文件不可写 (%s)，请确保宿主机目录/文件允许容器 UID 1000 读写", abs)
		} else {
			status.Error = fmt.Sprintf("检查配置文件权限失败: %v", err)
		}
		return status
	}
	status.Writable = true
	return status
}

func resolveConfigFile(abs string) (string, os.FileInfo, string) {
	info, err := os.Stat(abs)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", nil, fmt.Sprintf("找不到配置文件 %s，请检查宿主机目录挂载与 MIHOMO_CONFIG_PATH", abs)
		}
		return "", nil, fmt.Sprintf("无法访问配置文件 %s: %v", abs, err)
	}
	if info.IsDir() {
		return "", nil, fmt.Sprintf("MIHOMO_CONFIG_PATH (%s) 指向目录而非配置文件", abs)
	}
	if !info.Mode().IsRegular() {
		return "", nil, fmt.Sprintf("MIHOMO_CONFIG_PATH (%s) 不是常规文件", abs)
	}
	resolved, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return "", nil, fmt.Sprintf("无法解析配置文件路径 %s: %v", abs, err)
	}
	return resolved, info, ""
}

// ApplyConfigFilePatch updates target YAML fields in-place inside the AST, preserving comments and structure,
// creates a best-effort .bak file, and returns the original bytes for caller rollback if needed.
func ApplyConfigFilePatch(path string, patch map[string]any) ([]byte, error) {
	abs, err := filepath.Abs(strings.TrimSpace(path))
	if err != nil {
		return nil, err
	}
	resolved, info, errMsg := resolveConfigFile(abs)
	if errMsg != "" {
		return nil, errors.New(errMsg)
	}
	orig, err := os.ReadFile(resolved)
	if err != nil {
		return nil, err
	}

	var doc yaml.Node
	if len(bytes.TrimSpace(orig)) == 0 {
		doc = yaml.Node{
			Kind:    yaml.DocumentNode,
			Content: []*yaml.Node{{Kind: yaml.MappingNode, Tag: "!!map"}},
		}
	} else {
		if err := yaml.Unmarshal(orig, &doc); err != nil {
			return nil, fmt.Errorf("解析现有 YAML 配置失败: %w", err)
		}
		if doc.Kind != yaml.DocumentNode || len(doc.Content) == 0 || doc.Content[0].Kind != yaml.MappingNode {
			return nil, fmt.Errorf("现有配置文件根节点不是有效的 YAML 映射对象")
		}
	}

	root := doc.Content[0]
	keys := make([]string, 0, len(patch))
	for key := range patch {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		val := patch[key]
		if key == "tun" {
			tunPatch := val.(map[string]any)
			if err := setTunMapping(root, tunPatch); err != nil {
				return nil, err
			}
			continue
		}
		if err := setMappingScalar(root, key, val); err != nil {
			return nil, err
		}
	}

	var out bytes.Buffer
	enc := yaml.NewEncoder(&out)
	enc.SetIndent(2)
	if err := enc.Encode(&doc); err != nil {
		_ = enc.Close()
		return nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}

	var verify yaml.Node
	if err := yaml.Unmarshal(out.Bytes(), &verify); err != nil {
		return nil, fmt.Errorf("生成后的 YAML 校验失败: %w", err)
	}

	perm := writableFilePerm(info.Mode().Perm())
	// Best-effort backup in directory-mounted setups; single-file mounts may have read-only parent dirs.
	_ = writeBackup(resolved+".bak", orig, perm)

	if err := writeFileSafe(resolved, out.Bytes(), perm); err != nil {
		return nil, err
	}
	return orig, nil
}

// RestoreConfigFile reverts a previously patched config file back to orig bytes.
func RestoreConfigFile(path string, orig []byte) error {
	abs, err := filepath.Abs(strings.TrimSpace(path))
	if err != nil {
		return err
	}
	resolved, info, errMsg := resolveConfigFile(abs)
	if errMsg != "" {
		return errors.New(errMsg)
	}
	return writeFileSafe(resolved, orig, writableFilePerm(info.Mode().Perm()))
}

func writableFilePerm(perm os.FileMode) os.FileMode {
	// Filesystems accessed over SMB or managed with ACLs can report POSIX mode 0000; avoid chmod 000 locking out writes.
	if perm&0o600 != 0o600 {
		return 0o644
	}
	return perm
}

func setTunMapping(root *yaml.Node, tunPatch map[string]any) error {
	var tunNode *yaml.Node
	for i := 0; i+1 < len(root.Content); i += 2 {
		if root.Content[i].Kind == yaml.ScalarNode && root.Content[i].Value == "tun" {
			tunNode = root.Content[i+1]
			break
		}
	}
	if tunNode == nil {
		keyNode := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "tun"}
		tunNode = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		root.Content = append(root.Content, keyNode, tunNode)
	} else if tunNode.Kind == yaml.ScalarNode && tunNode.Tag == "!!null" {
		tunNode.Kind = yaml.MappingNode
		tunNode.Tag = "!!map"
		tunNode.Value = ""
		tunNode.Content = nil
	} else if tunNode.Kind != yaml.MappingNode {
		return fmt.Errorf("配置文件中的 tun 字段格式不是映射对象")
	}

	keys := make([]string, 0, len(tunPatch))
	for key := range tunPatch {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		if err := setMappingScalar(tunNode, key, tunPatch[key]); err != nil {
			return err
		}
	}
	return nil
}

func setMappingScalar(mapping *yaml.Node, key string, val any) error {
	tag, formatted, err := formatScalar(val)
	if err != nil {
		return err
	}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		if mapping.Content[i].Kind == yaml.ScalarNode && mapping.Content[i].Value == key {
			valNode := mapping.Content[i+1]
			if valNode.Kind == yaml.AliasNode && valNode.Alias != nil {
				valNode = valNode.Alias
			}
			valNode.Kind = yaml.ScalarNode
			valNode.Tag = tag
			valNode.Value = formatted
			valNode.Content = nil
			valNode.Style = 0
			return nil
		}
	}
	mapping.Content = append(
		mapping.Content,
		&yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key},
		&yaml.Node{Kind: yaml.ScalarNode, Tag: tag, Value: formatted},
	)
	return nil
}

func formatScalar(val any) (string, string, error) {
	switch v := val.(type) {
	case bool:
		return "!!bool", strconv.FormatBool(v), nil
	case int:
		return "!!int", strconv.Itoa(v), nil
	case string:
		return "!!str", v, nil
	default:
		return "", "", fmt.Errorf("不支持的值类型 %T", val)
	}
}

func writeBackup(path string, data []byte, perm os.FileMode) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}
	_, writeErr := f.Write(data)
	closeErr := f.Close()
	if writeErr != nil {
		return writeErr
	}
	return closeErr
}

func writeFileSafe(target string, data []byte, perm os.FileMode) error {
	dir := filepath.Dir(target)
	tmp, err := os.CreateTemp(dir, ".mihomo-config-*.tmp")
	if err == nil {
		tmpName := tmp.Name()
		_, writeErr := tmp.Write(data)
		chmodErr := tmp.Chmod(perm)
		syncErr := tmp.Sync()
		closeErr := tmp.Close()
		if writeErr == nil && chmodErr == nil && syncErr == nil && closeErr == nil {
			if renameErr := os.Rename(tmpName, target); renameErr == nil {
				return nil
			}
		}
		_ = os.Remove(tmpName)
	}

	// Single-file Docker bind mounts reject rename(tmp, target) with EBUSY or lack dir write permission;
	// fall back to in-place truncate+write after validating the encoded YAML buffer above.
	f, openErr := os.OpenFile(target, os.O_WRONLY|os.O_TRUNC, perm)
	if openErr != nil {
		if errors.Is(openErr, syscall.EACCES) || errors.Is(openErr, syscall.EPERM) || errors.Is(openErr, syscall.EROFS) {
			return fmt.Errorf("配置文件不可写 (%s)，请确认宿主机权限允许 UID 1000 写入", target)
		}
		return openErr
	}
	_, writeErr := f.Write(data)
	syncErr := f.Sync()
	closeErr := f.Close()
	if writeErr != nil {
		return writeErr
	}
	if syncErr != nil {
		return syncErr
	}
	return closeErr
}
