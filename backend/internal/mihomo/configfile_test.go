package mihomo

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseConfigPatchPartitionsAndValidates(t *testing.T) {
	parsed, err := ParseConfigPatch([]byte(`{"mode":"Global","mixed-port":7891,"unified-delay":true,"global-ua":"clash.meta","tun":{"enable":true,"stack":"gvisor"}}`))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(parsed.HotPatchKeys) != 3 || parsed.HotPatch["mode"] != "global" {
		t.Fatalf("unexpected hot patch: %+v", parsed)
	}
	if len(parsed.ReloadRequiredKeys) != 2 || parsed.ReloadRequiredKeys[0] != "global-ua" || parsed.ReloadRequiredKeys[1] != "unified-delay" {
		t.Fatalf("unexpected reload required keys: %+v", parsed.ReloadRequiredKeys)
	}

	for _, bad := range []string{
		`{}`,
		`{"unknown-key":true}`,
		`{"mixed-port":70000}`,
		`{"ipv6":"true"}`,
		`{"tun":{"stack":"bad"}}`,
		`{"geo-update-interval":-1}`,
	} {
		if _, err := ParseConfigPatch([]byte(bad)); err == nil {
			t.Fatalf("expected error for %s", bad)
		}
	}
}

func TestApplyConfigFilePatchPreservesCommentsAndStructure(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.yaml")
	original := `# Main Mihomo configuration
mixed-port: 7890 # default mixed port
allow-lan: false
mode: rule
unified-delay: false

# Proxy nodes must stay untouched
proxies:
  - name: demo
    type: direct
`
	if err := os.WriteFile(path, []byte(original), 0o640); err != nil {
		t.Fatal(err)
	}

	backup, err := ApplyConfigFilePatch(path, map[string]any{
		"mixed-port":    7895,
		"unified-delay": true,
		"geodata-mode":  true,
		"tun": map[string]any{
			"enable": true,
			"stack":  "gvisor",
		},
	})
	if err != nil {
		t.Fatalf("apply patch: %v", err)
	}
	if string(backup) != original {
		t.Fatalf("unexpected backup mismatch")
	}

	updatedBytes, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	updated := string(updatedBytes)
	for _, want := range []string{
		"# Main Mihomo configuration",
		"# default mixed port",
		"# Proxy nodes must stay untouched",
		"mixed-port: 7895",
		"unified-delay: true",
		"geodata-mode: true",
		"tun:",
		"enable: true",
		"stack: gvisor",
		"name: demo",
	} {
		if !strings.Contains(updated, want) {
			t.Fatalf("updated YAML missing %q:\n%s", want, updated)
		}
	}
	if _, err := os.Stat(path + ".bak"); err != nil {
		t.Fatalf("expected backup file: %v", err)
	}

	if err := RestoreConfigFile(path, backup); err != nil {
		t.Fatalf("restore: %v", err)
	}
	restored, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(restored) != original {
		t.Fatalf("restored YAML did not match original")
	}
}

func TestInspectConfigFileStates(t *testing.T) {
	unmanaged := InspectConfigFile("")
	if unmanaged.Managed || unmanaged.Writable {
		t.Fatalf("expected unmanaged status: %+v", unmanaged)
	}

	dir := t.TempDir()
	missing := InspectConfigFile(filepath.Join(dir, "missing.yaml"))
	if !missing.Managed || missing.Writable || missing.Error == "" {
		t.Fatalf("expected missing file error: %+v", missing)
	}

	file := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(file, []byte("mode: rule\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	writable := InspectConfigFile(file)
	if !writable.Managed || !writable.Writable || writable.Error != "" {
		t.Fatalf("expected writable status: %+v", writable)
	}

	if got := writableFilePerm(0); got != 0o644 {
		t.Fatalf("expected zero mode fallback 0644, got %o", got)
	}
	if got := writableFilePerm(0o640); got != 0o640 {
		t.Fatalf("expected preserved mode 0640, got %o", got)
	}
}
