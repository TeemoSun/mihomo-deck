// Command fakeupstream is a local-only fake Mihomo external-controller used to
// drive the redesign demo environment. It is NOT part of the product build and
// is excluded from git via .git/info/exclude.
package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"math/rand"
	"net/url"
	"sync"

	"github.com/gorilla/websocket"
	"time"
)

type node struct {
	Name     string        `json:"name"`
	Type     string        `json:"type"`
	UDP      bool          `json:"udp"`
	History  []delayRecord `json:"history"`
	Now      string        `json:"now,omitempty"`
	All      []string      `json:"all,omitempty"`
	Fixed    bool          `json:"fixed,omitempty"`
	Alive    bool          `json:"alive,omitempty"`
	Provider string        `json:"provider-name,omitempty"`
}

type delayRecord struct {
	Time  time.Time `json:"time"`
	Delay int       `json:"delay"`
}

type provider struct {
	Name            string          `json:"name"`
	Type            string          `json:"type"`
	VehicleType     string          `json:"vehicleType"`
	Proxies         []node          `json:"proxies"`
	UpdatedAt       time.Time       `json:"updatedAt"`
	SubscriptionInfo *subInfo       `json:"subscriptionInfo,omitempty"`
	Behavior        string          `json:"behavior,omitempty"`
	RuleCount       int             `json:"ruleCount,omitempty"`
}

type subInfo struct {
	Upload   int64 `json:"Upload"`
	Download int64 `json:"Download"`
	Total    int64 `json:"Total"`
	Expire   int64 `json:"Expire"`
}

type rule struct {
	Type    string `json:"type"`
	Payload string `json:"payload"`
	Proxy   string `json:"proxy"`
	Size    int    `json:"size"`
	Extra   struct {
		HitCount  int    `json:"hitCount,omitempty"`
		MissCount int    `json:"missCount,omitempty"`
		Disabled  bool   `json:"disabled,omitempty"`
	} `json:"extra,omitempty"`
}

type store struct {
	mu         sync.Mutex
	groups     map[string]string // group -> selected node
	fixed      map[string]bool
	groupOrder []string
}

var demoRegions = []string{"🇭🇰 香港 01", "🇭🇰 香港 02", "🇭🇰 香港 03", "🇹🇼 台湾 01", "🇹🇼 台湾 02", "🇯🇵 东京 01", "🇯🇵 东京 02", "🇸🇬 狮城 01", "🇸🇬 狮城 02", "🇺🇸 洛杉矶 01", "🇺🇸 圣何塞 01", "🇰🇷 首尔 01", "🇬🇧 伦敦 01", "🇩🇪 法兰克福 01", "剩余流量：182.4 GB", "套餐到期：2026-12-31"}

var s = &store{groups: map[string]string{}, fixed: map[string]bool{}}

func names(prefix string, count int, base []string) []string {
	out := make([]string, 0, count)
	for i := 0; i < count; i++ {
		if i < len(base) {
			out = append(out, base[i])
		} else {
			out = append(out, fmt.Sprintf("%s-%02d", prefix, i+1))
		}
	}
	return out
}

func buildProxies() (map[string]node, []string) {
	regions := demoRegions
	delays := []int{42, 58, 75, 120, 134, 88, 96, 61, 72, 210, 188, 105, 260, 245, 0, 0}
	all := names("node", len(regions), regions)

	byName := map[string]node{}
	for i, n := range all {
		h := []delayRecord{}
		if delays[i] > 0 {
			for k := 1; k <= 3; k++ {
				h = append(h, delayRecord{Time: time.Now().Add(-time.Duration(k) * 10 * time.Minute), Delay: delays[i] + k*7})
			}
		}
		byName[n] = node{Name: n, Type: "Shadowsocks", UDP: true, History: h, Alive: delays[i] > 0}
	}

	groupNames := []string{"🚀 节点选择", "🎶 油管视频", "🎥 国外媒体", "📱 国际媒体", "📢 谷歌中国", "Ⓜ️ 微软服务", "🍎 苹果服务", "🎮 游戏平台", "🖥️ 直连服务", "🛑 广告拦截"}
	order := make([]string, 0, len(groupNames)+1)
	order = append(order, "GLOBAL")
	types := map[string]string{}
	for i, g := range groupNames {
		types[g] = "Selector"
		if i%3 == 2 {
			types[g] = "URLTest"
		}
		order = append(order, g)
	}

	// Distribute nodes across groups.
	s.mu.Lock()
	defer s.mu.Unlock()
	s.groupOrder = order
	for i, g := range groupNames {
		own := names("g", 8, nil)
		for j := range own {
			own[j] = all[(i*3+j)%len(all)]
		}
		if i == 0 {
			own = all
		}
		if _, ok := s.groups[g]; !ok {
			s.groups[g] = own[0]
		}
		now := s.groups[g]
		if types[g] == "URLTest" {
			now = own[0]
		}
		byName[g] = node{Name: g, Type: types[g], UDP: true, Now: now, All: own, Fixed: s.fixed[g]}
	}
	gvar := all
	byName["GLOBAL"] = node{Name: "GLOBAL", Type: "Selector", Now: s.groups["🚀 节点选择"], All: append([]string{"🚀 节点选择", "🎬 国外媒体", "📺 境外媒体", "♻️ 自动选择", "DIRECT"}, gvar...), Fixed: s.fixed["GLOBAL"]}
	byName["DIRECT"] = node{Name: "DIRECT", Type: "Direct"}
	byName["REJECT"] = node{Name: "REJECT", Type: "Reject"}
	return byName, order
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func main() {
	addr := "127.0.0.1:19090"
	mux := http.NewServeMux()

	mux.HandleFunc("/version", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]string{"version": "v1.19.8-demo (geo: 20260102)"})
	})

	mux.HandleFunc("/configs", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, map[string]any{
				"port": 0, "socks-port": 0, "mixed-port": 7890, "redir-port": 0, "tproxy-port": 0,
				"allow-lan": false, "bind-address": "*", "mode": "rule", "log-level": "info",
				"ipv6": true, "tcp-concurrent": true, "unified-delay": true, "sniffing": true,
				"geodata-mode": false, "geo-auto-update": true, "geo-update-interval": 24,
				"find-process-mode": "strict", "global-ua": "clash.meta",
			})
		case http.MethodPatch:
			_ = r.Body.Close()
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	mux.HandleFunc("/configs/geo", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/configs/reload", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/restart", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })

	mux.HandleFunc("/proxies", func(w http.ResponseWriter, r *http.Request) {
		byName, _ := buildProxies()
		switch r.Method {
		case http.MethodGet:
			writeJSON(w, map[string]any{"proxies": byName})
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	mux.HandleFunc("/proxies/", func(w http.ResponseWriter, r *http.Request) {
		rest := r.URL.Path[len("/proxies/"):]
		byName, _ := buildProxies()
		switch {
		case len(rest) > 6 && rest[len(rest)-6:] == "/delay":
			name := unescape(rest[:len(rest)-6])
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"delay":66}`))
			_ = name
		case r.Method == http.MethodPut:
			var b struct{ Name string `json:"name"` }
			_ = json.NewDecoder(r.Body).Decode(&b)
			s.mu.Lock()
			s.groups[unescape(rest)] = b.Name
			s.fixed[unescape(rest)] = true
			s.mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		case r.Method == http.MethodDelete:
			s.mu.Lock()
			delete(s.fixed, unescape(rest))
			s.mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		default:
			n, ok := byName[unescape(rest)]
			if !ok {
				http.Error(w, "proxy not found", http.StatusNotFound)
				return
			}
			writeJSON(w, n)
		}
	})

	mux.HandleFunc("/group/", func(w http.ResponseWriter, r *http.Request) {
		rest := r.URL.Path[len("/group/"):]
		name := unescape(rest[:len(rest)-6]) // strip "/delay"
		// Simulate per-group test latency so session progress is observable.
		time.Sleep(1500 * time.Millisecond)
		byName, _ := buildProxies()
		g, ok := byName[name]
		if !ok {
			http.Error(w, "group not found", http.StatusNotFound)
			return
		}
		out := map[string]int64{}
		for i, n := range g.All {
			d := int64(40 + (i*37)%300)
			if byName[n].Type == "Direct" || n == "REJECT" {
				continue
			}
			out[n] = d
		}
		writeJSON(w, out)
	})

	providers := []provider{
		{Name: "airport-a", Type: "Proxy", VehicleType: "HTTP", UpdatedAt: time.Now().Add(-2 * time.Hour),
			SubscriptionInfo: &subInfo{Upload: 37 * 1e9, Download: 145 * 1e9, Total: 500 * 1e9, Expire: time.Now().Add(45 * 24 * time.Hour).Unix()},
			Proxies:          providerNodes(demoRegions)},
		{Name: "airport-b", Type: "Proxy", VehicleType: "File", UpdatedAt: time.Now().Add(-30 * time.Minute),
			SubscriptionInfo: &subInfo{Upload: 1 * 1e9, Download: 22 * 1e9, Total: 0, Expire: 0},
			Proxies:          providerNodes(demoRegions[0:8])},
	}
	ruleProviders := []provider{
		{Name: "geosite-cn", Behavior: "Domain", VehicleType: "HTTP", RuleCount: 71234, UpdatedAt: time.Now().Add(-26 * time.Hour)},
		{Name: "geoip-private", Behavior: "IPCIDR", VehicleType: "HTTP", RuleCount: 18, UpdatedAt: time.Now().Add(-26 * time.Hour)},
		{Name: "apple-cdn", Behavior: "Domain", VehicleType: "File", RuleCount: 312, UpdatedAt: time.Now().Add(-5 * time.Hour)},
	}

	mux.HandleFunc("/providers/proxies", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/providers/proxies" {
			m := map[string]provider{}
			for _, p := range providers {
				m[p.Name] = p
			}
			writeJSON(w, map[string]any{"providers": m})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/providers/rules", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/providers/rules" {
			m := map[string]provider{}
			for _, p := range ruleProviders {
				m[p.Name] = p
			}
			writeJSON(w, map[string]any{"providers": m})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	mux.HandleFunc("/rules", func(w http.ResponseWriter, r *http.Request) {
		out := make([]rule, 0, 220)
		domains := []string{"apple.com", "google.com", "youtube.com", "github.com", "openai.com", "netflix.com", "spotify.com", "telegram.org", "wikipedia.org", "cloudflare.com", "microsoft.com", "apple-cdn.com", "bilibili.com", "zhihu.com", "jd.com", "taobao.com"}
		proxies := []string{"🚀 节点选择", "🎬 国外媒体", "📲 Telegram", "🎥 油管视频", "DIRECT", "REJECT", "🍎 苹果服务", "Ⓜ️ 微软服务"}
		for i := 0; i < 220; i++ {
			rl := rule{Type: []string{"DOMAIN-SUFFIX", "DOMAIN", "DOMAIN-KEYWORD", "IP-CIDR", "GEOIP", "RULE-SET"}[i%6],
				Payload: domains[i%len(domains)], Proxy: proxies[i%len(proxies)], Size: 1 + i%4}
			if i%7 == 0 {
				rl.Extra.HitCount = 120 + i*13
				rl.Extra.MissCount = i * 3
			}
			out = append(out, rl)
		}
		writeJSON(w, map[string]any{"rules": out})
	})

	mux.HandleFunc("/connections/", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })

	mux.HandleFunc("/dns/query", func(w http.ResponseWriter, r *http.Request) {
		name := r.URL.Query().Get("name")
		writeJSON(w, map[string]any{"Status": 0, "Answer": []map[string]any{
			{"name": name + ".", "type": 1, "TTL": 300, "data": "104.18.32.7"},
			{"name": name + ".", "type": 1, "TTL": 300, "data": "104.18.33.7"},
		}})
	})
	mux.HandleFunc("/cache/fakeip/flush", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/cache/dns/flush", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })

	mux.HandleFunc("/traffic", wsTraffic)
	mux.HandleFunc("/memory", wsMemory)
	mux.HandleFunc("/connections", wsConnections)
	mux.HandleFunc("/logs", wsLogs)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) })

	// Seed the demo connection pool.
	initConnections()

	log.Printf("fake mihomo upstream listening on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}

func providerNodes(regions []string) []node {
	out := make([]node, 0, len(regions))
	for i, n := range regions {
		out = append(out, node{Name: n, Type: "Shadowsocks", UDP: true, Alive: i%5 != 4, Provider: ""})
	}
	return out
}

var wsUpgrader = websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}

func upgradeOrBail(w http.ResponseWriter, r *http.Request) *websocket.Conn {
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("ws upgrade %s: %v", r.URL.Path, err)
		return nil
	}
	return conn
}

func wsTraffic(w http.ResponseWriter, r *http.Request) {
	conn := upgradeOrBail(w, r)
	if conn == nil {
		return
	}
	defer conn.Close()
	t := time.NewTicker(900 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-t.C:
			up := 380000 + int64(time.Now().Unix()%7)*45000
			down := 2400000 + int64(time.Now().Unix()%11)*380000
			if err := conn.WriteMessage(websocket.TextMessage, []byte(fmt.Sprintf(`{"up":%d,"down":%d}`, up, down))); err != nil {
				return
			}
		}
	}
}

func wsMemory(w http.ResponseWriter, r *http.Request) {
	conn := upgradeOrBail(w, r)
	if conn == nil {
		return
	}
	defer conn.Close()
	t := time.NewTicker(1500 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-t.C:
			inuse := int64(380*1024*1024) + int64(time.Now().Unix()%20)*1_048_576
			if err := conn.WriteMessage(websocket.TextMessage, []byte(fmt.Sprintf(`{"inuse":%d,"oslimit":%d}`, inuse, 0))); err != nil {
				return
			}
		}
	}
}

type liveConn struct {
	ID      string
	Host    string
	DstIP   string
	DstPort string
	SrcIP   string
	Chains  []string
	Rule    string
	Payload string
	Up      int64
	Down    int64
	Start   time.Time
}

var liveMu sync.Mutex
var livePool []liveConn
var liveCounter int

func initConnections() {
	hosts := []string{"www.youtube.com", "github.com", "api.openai.com", "www.apple.com", "cdn.jsdelivr.net", "www.netflix.com", "telegram.org", "www.google.com", "registry.npmjs.org", "chat.openai.com", "updates.cdn-apple.com", "www.zhihu.com"}
	chains := [][]string{{"🚀 节点选择", "🇭🇰 香港 01"}, {"🚀 节点选择", "🇭🇰 香港 02"}, {"🎬 国外媒体", "🇯🇵 东京 01"}, {"🎥 油管视频", "🇸🇬 狮城 01"}, {"Ⓜ️ 微软服务", "🇺🇸 洛杉矶 01"}, {"📢 谷歌中国", "🇹🇼 台湾 01"}, {"DIRECT"}}
	rules := [][2]string{{"DOMAIN-SUFFIX", "youtube.com"}, {"DOMAIN-SUFFIX", "openai.com"}, {"RULE-SET", "geosite-google"}, {"DOMAIN-SUFFIX", "apple.com"}, {"GEOIP", "CN"}, {"DOMAIN-KEYWORD", "github"}, {"MATCH", ""}}
	rng := rand.New(rand.NewSource(99))
	for i := 0; i < 26; i++ {
		h := hosts[rng.Intn(len(hosts))]
		c := chains[rng.Intn(len(chains))]
		ru := rules[rng.Intn(len(rules))]
		livePool = append(livePool, liveConn{
			ID: fmt.Sprintf("demo-live-%03d", i), Host: h,
			DstIP: fmt.Sprintf("104.18.%d.%d", rng.Intn(255), rng.Intn(255)),
			DstPort: []string{"443", "443", "80", "53"}[rng.Intn(4)],
			SrcIP: fmt.Sprintf("192.168.1.%d", 20+rng.Intn(30)), Chains: c,
			Rule: ru[0], Payload: ru[1],
			Up: rng.Int63n(40_000_000), Down: rng.Int63n(300_000_000),
			Start: time.Now().Add(-time.Duration(rng.Intn(3600)) * time.Second),
		})
	}
}

func wsConnections(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodDelete {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Header.Get("Upgrade") == "" || r.Header.Get("Connection") == "" {
		liveMu.Lock()
		total := len(livePool)
		liveMu.Unlock()
		writeJSON(w, map[string]any{"downloadTotal": 84_221_183_000, "uploadTotal": 12_884_002_000, "connections": total})
		return
	}
	conn := upgradeOrBail(w, r)
	if conn == nil {
		return
	}
	defer conn.Close()
	t := time.NewTicker(1000 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-t.C:
			liveMu.Lock()
			liveCounter++
			// Grow existing transfers.
			for i := range livePool {
				livePool[i].Up += int64(20_000 + liveCounter*137%400_000)
				livePool[i].Down += int64(150_000 + liveCounter*977%5_000_000)
			}
			// Rotate one connection out and a new one in every ~10 ticks.
			if liveCounter%10 == 0 {
				livePool = livePool[1:]
				hosts := []string{"www.youtube.com", "github.com", "api.openai.com", "www.apple.com", "cdn.jsdelivr.net", "telegram.org", "www.google.com"}
				chains := [][]string{{"🚀 节点选择", "🇭🇰 香港 01"}, {"🎬 国外媒体", "🇯🇵 东京 01"}, {"🍎 苹果服务", "🇺🇸 圣何塞 01"}, {"DIRECT"}}
				rng := rand.New(rand.NewSource(int64(liveCounter)))
				h := hosts[rng.Intn(len(hosts))]
				livePool = append(livePool, liveConn{
					ID: fmt.Sprintf("demo-live-%03d", liveCounter+100), Host: h,
					DstIP:   fmt.Sprintf("104.18.%d.%d", rng.Intn(255), rng.Intn(255)),
					DstPort: "443", SrcIP: fmt.Sprintf("192.168.1.%d", 20+rng.Intn(30)),
					Chains: chains[rng.Intn(len(chains))], Rule: "DOMAIN-SUFFIX", Payload: h,
					Up: 0, Down: 0, Start: time.Now(),
				})
			}
			type wsMeta struct {
				Host            string   `json:"host"`
				DestinationIP   string   `json:"destinationIP"`
				DestinationPort string   `json:"destinationPort"`
				SourceIP        string   `json:"sourceIP"`
				SourcePort      string   `json:"sourcePort"`
				Network         string   `json:"network"`
				Type            string   `json:"type"`
				InboundName     string   `json:"inboundName"`
			}
			type wsConn struct {
				ID          string   `json:"id"`
				Metadata    wsMeta   `json:"metadata"`
				Upload      int64    `json:"upload"`
				Download    int64    `json:"download"`
				Start       string   `json:"start"`
				Chains      []string `json:"chains"`
				Rule        string   `json:"rule"`
				RulePayload string   `json:"rulePayload"`
			}
			items := make([]wsConn, 0, len(livePool))
			for _, c := range livePool {
				items = append(items, wsConn{
					ID: c.ID,
					Metadata: wsMeta{Host: c.Host, DestinationIP: c.DstIP, DestinationPort: c.DstPort,
						SourceIP: c.SrcIP, SourcePort: "41234", Network: "tcp", Type: "Shadowsocks", InboundName: "mixed-in"},
					Upload: c.Up, Download: c.Down,
					Start: c.Start.UTC().Format("2006-01-02T15:04:05.000Z07:00"),
					Chains: c.Chains, Rule: c.Rule, RulePayload: c.Payload,
				})
			}
			liveMu.Unlock()
			frame, _ := json.Marshal(map[string]any{
				"downloadTotal": 84_221_183_000 + int64(liveCounter)*5_000_000,
				"uploadTotal":   12_884_002_000 + int64(liveCounter)*900_000,
				"connections":   items,
			})
			if err := conn.WriteMessage(websocket.TextMessage, frame); err != nil {
				return
			}
		}
	}
}

func wsLogs(w http.ResponseWriter, r *http.Request) {
	conn := upgradeOrBail(w, r)
	if conn == nil {
		return
	}
	defer conn.Close()
	msgs := []string{
		`[TCP] connect → youtube.com:443 via 🎥 油管视频`,
		`[TCP] connect → github.com:443 via 🚀 节点选择`,
		`[UDP] packet → 8.8.8.8:53 via 📢 谷歌中国`,
		`[TCP] connect → api.openai.com:443 via 🚀 节点选择`,
		`[DNS] resolve apple.com 104.18.32.7 ttl=300`,
		`[TCP] connect → cdn.jsdelivr.net:443 via 🚀 节点选择`,
		`[TCP] connect → netflix.com:443 via 🎬 国外媒体`,
		`[Rule] RULE-SET geosite-cn → DIRECT`,
	}
	levels := []string{"info", "info", "info", "info", "debug", "warning", "error"}
	i := 0
	t := time.NewTicker(1100 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-t.C:
			frame, _ := json.Marshal(map[string]any{"type": levels[i%len(levels)], "payload": msgs[i%len(msgs)]})
			i++
			if err := conn.WriteMessage(websocket.TextMessage, frame); err != nil {
				return
			}
		}
	}
}

func unescape(s string) string {
	if v, err := url.PathUnescape(s); err == nil {
		return v
	}
	return s
}
