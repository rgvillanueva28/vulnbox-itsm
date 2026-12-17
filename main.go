package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
	_ "net/http/pprof"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

//go:embed all:web/dist
var webFS embed.FS

type Config struct {
	Addr      string
	DBURL     string
	JWTSecret string
	UploadDir string
}

var cfg Config

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func main() {
	cfg = Config{
		Addr:      env("ADDR", "0.0.0.0:8088"),
		DBURL:     env("DATABASE_URL", "postgres://postgres:postgres@127.0.0.1:5432/itsm?sslmode=disable"),
		JWTSecret: env("JWT_SECRET", "secret"),
		UploadDir: env("UPLOAD_DIR", "./uploads"),
	}
	loadADConfig()
	os.MkdirAll(cfg.UploadDir, 0777)
	initDB()
	for _, a := range os.Args[1:] {
		if a == "--reset" || a == "-reset" {
			seed()
			os.RemoveAll(cfg.UploadDir)
			log.Println("database reset to seed data")
			return
		}
	}

	r := chi.NewRouter()
	r.Use(corsMW, logMW)

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/auth/config", authConfig)
		api.Post("/auth/register", register)
		api.Post("/auth/login", login)
		api.Post("/auth/forgot-password", forgotPassword)
		api.Post("/auth/reset-password", resetPassword)
		api.Get("/redirect", redirect)

		api.Group(func(p chi.Router) {
			p.Use(authMW)
			p.Get("/me", me)
			p.Get("/files", legacyFile)
			p.Get("/debug/config", debugConfig)
			p.Get("/tickets", listTickets)
			p.Post("/tickets", createTicket)
			p.Get("/tickets/{id}", getTicket)
			p.Put("/tickets/{id}", updateTicket)
			p.Delete("/tickets/{id}", deleteTicket)
			p.Post("/tickets/{id}/comments", addComment)
			p.Post("/tickets/{id}/claim", claimTicket)
			p.Post("/tickets/{id}/attachments", uploadAttachment)
			p.Post("/tickets/{id}/attachments/from-url", attachFromURL)
			p.Get("/attachments/{id}/download", downloadAttachment)
			p.Get("/attachments/{id}/view", viewAttachment)
			p.Get("/users", listUsers)
			p.Get("/users/{id}", getUser)
			p.Put("/users/{id}", updateUser)
			p.Get("/admin/report", adminReport)
			p.Get("/admin/export", adminExport)
			p.Post("/admin/ping", adminPing)
			p.Post("/admin/import", adminImport)
			p.Get("/admin/import/sample", importSample)
		})
	})
	// root-level aliases of a few API handlers, so they can also be reached without the /api/v1 prefix
	r.Get("/redirect", redirect)
	r.Group(func(p chi.Router) {
		p.Use(authMW)
		p.Get("/admin/export", adminExport)
		p.Get("/debug/config", debugConfig)
		p.Get("/files", legacyFile)
	})
	r.Handle("/debug/pprof", http.DefaultServeMux)
	r.Handle("/debug/pprof/*", http.DefaultServeMux)

	sub, _ := fs.Sub(webFS, "web/dist")
	static := http.FileServer(http.FS(sub))
	r.NotFound(func(w http.ResponseWriter, req *http.Request) {
		if strings.HasPrefix(req.URL.Path, "/api/") {
			jsonErr(w, 404, "not found")
			return
		}
		// SPA fallback: unknown paths get index.html so client-side routes survive a reload
		if p := strings.TrimPrefix(req.URL.Path, "/"); p != "" {
			if f, err := sub.Open(p); err == nil {
				st, serr := f.Stat()
				f.Close()
				if serr == nil && !st.IsDir() {
					static.ServeHTTP(w, req)
					return
				}
			}
			req.URL.Path = "/"
		}
		static.ServeHTTP(w, req)
	})

	log.Printf("ITSM Vuln Lab listening on http://%s  (INTENTIONALLY VULNERABLE - lab use only)", cfg.Addr)
	srv := &http.Server{Addr: cfg.Addr, Handler: r, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
