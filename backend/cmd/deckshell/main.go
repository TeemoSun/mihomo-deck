// Command deckshell boots the real mihomo-deck server against a fake Mihomo
// upstream with a seeded demo database. Local-only tool, excluded from git via
// .git/info/exclude.
package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"os"

	"github.com/TeemoSun/mihomo-deck/internal/api"
	"github.com/TeemoSun/mihomo-deck/internal/collector"
	"github.com/TeemoSun/mihomo-deck/internal/config"
	"github.com/TeemoSun/mihomo-deck/internal/database"
	"github.com/TeemoSun/mihomo-deck/internal/mihomo"
)

func main() {
	addr := env("DEMO_ADDR", "127.0.0.1:8080")
	dbPath := env("DEMO_DB", ".tmp/demo.db")
	upstream := env("DEMO_UPSTREAM", "http://127.0.0.1:19090")
	staticDir := env("DEMO_STATIC", "")

	db, err := database.Open(dbPath)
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
	cfg := config.Config{
		Port: addr, DBPath: dbPath, StaticDir: staticDir, MihomoURL: upstream, MihomoSecret: "",
		AuthUsername: "admin", AuthPassword: "demo-password-123", JWTSecret: "demo-only-secret-0123456789",
		CookieSecure: "false", LogPersistLevel: "info", TZ: "Asia/Shanghai",
	}
	if err := cfg.ValidateSecrets(); err != nil {
		log.Fatal(err)
	}
	client := mihomo.NewClient(upstream, "")
	c := collector.New(db, client, database.DefaultPreferences(365, 30, "info"))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	c.Start(ctx)
	defer c.Stop()
	h := api.NewRouter(db, cfg, client, c)
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("demo deck listening on http://%s (login admin / demo-password-123)", addr)
	log.Fatal(http.Serve(listener, h))
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
