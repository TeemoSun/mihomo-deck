// Command seeddemo fills a mihomo-deck SQLite database with plausible demo
// telemetry so the redesign demo renders realistic screens. Local-only tool,
// excluded from git via .git/info/exclude.
package main

import (
	"database/sql"
	"flag"
	"log"
	"math/rand"
	"time"

	"github.com/TeemoSun/mihomo-deck/internal/database"
)

func main() {
	path := flag.String("db", "", "sqlite database path")
	flag.Parse()
	if *path == "" {
		log.Fatal("-db is required")
	}
	db, err := database.Open(*path)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	if err := database.Migrate(db); err != nil {
		log.Fatal(err)
	}
	if err := database.SyncAdmin(db, "admin", "demo-password-123"); err != nil {
		log.Fatal(err)
	}

	rng := rand.New(rand.NewSource(20261205))
	now := time.Now()

	// 30 days of hourly traffic with a daily curve.
	type sample struct {
		ts                    int64
		up, down, mem, active int64
	}
	var samples []database.TrafficSample
	var totals []database.TrafficTotal
	base := now.Add(-30 * 24 * time.Hour)
	for day := 0; day < 30; day++ {
		for hour := 0; hour < 24; hour++ {
			ts := base.Add(time.Duration(day*24+hour) * time.Hour)
			curve := 0.25 + 0.75*float64(int64(hour-6+24)%24)/23
			if hour < 7 || hour > 23 {
				curve = 0.08
			}
			up := int64(float64(180_000+rng.Int63n(900_000)) * curve)
			down := int64(float64(1_200_000+rng.Int63n(6_000_000)) * curve)
			mem := int64(280_000_000 + rng.Int63n(220_000_000) + int64(curve*80_000_000))
			active := int64(float64(30+rng.Int63n(260)) * curve)
			samples = append(samples, database.TrafficSample{
				TS: ts.Unix() - ts.Unix()%3600, UpBPS: up, DownBPS: down,
				MemInuse: mem, ActiveConns: active,
			})
			totals = append(totals, database.TrafficTotal{
				Up: up * 3600 / 4, Down: down * 3600 / 4, ObservedAt: ts.Unix(),
			})
		}
	}
	// A few recent minute-level samples so the 1h view looks alive.
	for m := 60; m > 0; m-- {
		ts := now.Add(-time.Duration(m) * time.Minute).Unix()
		samples = append(samples, database.TrafficSample{
			TS: ts, UpBPS: 300_000 + rng.Int63n(700_000), DownBPS: 2_000_000 + rng.Int63n(6_000_000),
			MemInuse: int64(320_000_000 + rng.Int63n(160_000_000)), ActiveConns: int64(60 + rng.Int63n(220)),
		})
	}
	// Cumulative lifetime counters.
	if err := database.RecordTrafficTotalsBatch(db, samples, totals, now); err != nil {
		log.Fatal(err)
	}

	hosts := []string{
		"www.youtube.com", "github.com", "api.openai.com", "www.apple.com", "cdn.jsdelivr.net",
		"www.netflix.com", "telegram.org", "chat.openai.com", "www.google.com", "registry.npmjs.org",
		"accounts.google.com", "updates.cdn-apple.com", "api.github.com", "www.zhihu.com", "hm.baidu.com",
	}
	proxies := []string{"🇭🇰 香港 01", "🇭🇰 香港 02", "🇯🇵 东京 01", "🇸🇬 狮城 01", "🇹🇼 台湾 01", "🇺🇸 洛杉矶 01", "🇰🇷 首尔 01", "DIRECT"}
	chains := []string{"🚀 节点选择", "🎬 国外媒体", "🎥 油管视频", "Ⓜ️ 微软服务", "🍎 苹果服务", "📢 谷歌中国"}
	rules := []struct{ rule, payload string }{
		{"DOMAIN-SUFFIX", "youtube.com"}, {"DOMAIN-SUFFIX", "openai.com"}, {"RULE-SET", "geosite-google"},
		{"DOMAIN-SUFFIX", "apple.com"}, {"GEOIP", "CN"}, {"DOMAIN-KEYWORD", "github"},
		{"RULE-SET", "geosite-netflix"}, {"IP-CIDR", "91.108.4.0/22"}, {"DOMAIN-SUFFIX", "jsdelivr.net"},
		{"RULE-SET", "apple-cdn"},
	}

	// Closed connection history over the last 7 days.
	var closed []database.ClosedConnection
	for i := 0; i < 240; i++ {
		start := now.Add(-time.Duration(rng.Intn(7*24*60)) * time.Minute)
		dur := time.Duration(30+rng.Intn(3600)) * time.Second
		h := hosts[rng.Intn(len(hosts))]
		r := rules[rng.Intn(len(rules))]
		ch := chains[rng.Intn(len(chains))]
		dstIP := func() string {
			if rng.Intn(4) == 0 {
				return ""
			}
			return "104.18." + itoa(rng.Intn(255)) + "." + itoa(rng.Intn(255))
		}()
		closed = append(closed, database.ClosedConnection{
			ID:            "demo-" + itoa(i),
			Host:          h,
			DstIP:         dstIP,
			DstPort:       itoa(443 + rng.Intn(3)),
			SrcIP:         "192.168.1." + itoa(20+rng.Intn(30)),
			SrcPort:       itoa(40000 + rng.Intn(20000)),
			Network:       "tcp",
			ConnType:      "Shadowsocks",
			InboundName:   "mixed-in",
			Rule:          r.rule,
			RulePayload:   r.payload,
			ChainJSON:     `["` + ch + `","` + proxies[rng.Intn(len(proxies))] + `"]`,
			PrimaryProxy:  ch,
			UploadBytes:   rng.Int63n(80_000_000),
			DownloadBytes: rng.Int63n(900_000_000),
			StartAt:       start.Unix(),
			ClosedAt:      start.Add(dur).Unix(),
			DurationMS:    dur.Milliseconds(),
		})
	}
	for i := 0; i < len(closed); i += 60 {
		end := i + 60
		if end > len(closed) {
			end = len(closed)
		}
		if err := database.InsertClosedConnections(db, closed[i:end]); err != nil {
			log.Fatal(err)
		}
	}

	// Log entries for the last 3 days.
	var logs []database.LogEntry
	payloads := []string{
		"[TCP] connect → www.youtube.com:443 via 🎥 油管视频",
		"[TCP] connect → github.com:443 via 🚀 节点选择",
		"[UDP] packet → 8.8.8.8:53 via 📢 谷歌中国",
		"[DNS] resolve www.apple.com → 104.18.32.7 ttl=300",
		"[TCP] connect → api.openai.com:443 via 🚀 节点选择",
		"[Rule] RULE-SET geosite-cn → DIRECT",
		"[TCP] connect → www.netflix.com:443 via 🎬 国外媒体",
		"[Sniffer] host rewrite api.twitter.com → x.com",
		"[TCP] connect → registry.npmjs.org:443 via 🚀 节点选择",
		"[Config] profile reloaded, 24 proxies, 312 rules",
	}
	levels := []string{"info", "info", "info", "debug", "warning", "info", "error", "info", "info", "info"}
	for i := 0; i < 900; i++ {
		ts := now.Add(-time.Duration(rng.Intn(3*24*60)) * time.Minute).Unix()
		idx := rng.Intn(len(payloads))
		logs = append(logs, database.LogEntry{TS: ts, Level: levels[idx], Payload: payloads[idx]})
	}
	for i := 0; i < len(logs); i += 100 {
		end := i + 100
		if end > len(logs) {
			end = len(logs)
		}
		if err := database.InsertLogs(db, logs[i:end]); err != nil {
			log.Fatal(err)
		}
	}

	// Delay history for each node.
	nodeNames := []string{"🇭🇰 香港 01", "🇭🇰 香港 02", "🇭🇰 香港 03", "🇹🇼 台湾 01", "🇹🇼 台湾 02", "🇯🇵 东京 01", "🇯🇵 东京 02", "🇸🇬 狮城 01", "🇸🇬 狮城 02", "🇺🇸 洛杉矶 01", "🇺🇸 圣何塞 01", "🇰🇷 首尔 01", "🇬🇧 伦敦 01", "🇩🇪 法兰克福 01"}
	for _, name := range nodeNames {
		var delays []database.DelayRecord
		baseDelay := 40 + rng.Intn(260)
		for k := 0; k < 24; k++ {
			ok := rng.Intn(12) > 1
			d := int64(baseDelay + rng.Intn(60))
			if !ok {
				d = 0
			}
			delays = append(delays, database.DelayRecord{
				ProxyName: name, GroupName: "🚀 节点选择", TestURL: "https://www.gstatic.com/generate_204",
				DelayMS: d, OK: ok, Source: "schedule", TestedAt: now.Add(-time.Duration(24-k) * time.Hour).Unix(),
			})
		}
		if err := database.InsertDelays(db, delays); err != nil {
			log.Fatal(err)
		}
	}

	// Provider snapshots (subscription usage trend, 30 days).
	for _, prov := range []string{"airport-a", "airport-b"} {
		var snaps []database.ProviderSnapshot
		total := int64(500 * 1e9)
		if prov == "airport-b" {
			total = 0
		}
		for day := 30; day >= 0; day-- {
			up := int64(36*1e9) + int64(float64(30-day)*1.1*1e9)
			down := int64(142*1e9) + int64(float64(30-day)*3.6*1e9)
			if prov == "airport-b" {
				up = 1 * 1e9
				down = 22 * 1e9
			}
			snaps = append(snaps, database.ProviderSnapshot{
				ProviderName: prov, UploadBytes: up, DownloadBytes: down, TotalBytes: total,
				ExpireTS: now.Add(45 * 24 * time.Hour).Unix(), NodeCount: int64(14), AliveCount: int64(11 + rng.Intn(4)),
				CapturedAt: now.Add(-time.Duration(day) * 24 * time.Hour).Unix(),
			})
		}
		if err := database.InsertProviderSnapshots(db, snaps); err != nil {
			log.Fatal(err)
		}
	}

	// Preferences for a nice default view.
	prefs := database.DefaultPreferences(365, 30, "info")
	prefs.Theme = "system"
	prefs.AutoRefreshOverview = true
	prefs.HideInfoNodes = true
	prefs.DefaultConnectionsTab = "active"
	prefs.ProxySort = "default"
	if err := database.UpdatePreferences(db, prefs); err != nil {
		log.Fatal(err)
	}

	var count int
	if err := db.QueryRow("SELECT count(*) FROM connection_history").Scan(&count); err != nil && err != sql.ErrNoRows {
		log.Fatal(err)
	}
	log.Printf("seeded %s: %d closed connections, %d logs, %d traffic samples", *path, len(closed), len(logs), len(samples))
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}
