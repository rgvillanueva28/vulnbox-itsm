package main

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
)

func jsonOut(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func jsonErr(w http.ResponseWriter, code int, msg string) {
	jsonOut(w, code, map[string]string{"error": msg})
}

// decode ignores the Content-Type header entirely.
func decode(r *http.Request, v any) error {
	return json.NewDecoder(r.Body).Decode(v)
}

func corsMW(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o != "" {
			w.Header().Set("Access-Control-Allow-Origin", o)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Headers", "*")
			w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
		}
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func logMW(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/auth/login" && r.Body != nil {
			b, _ := io.ReadAll(r.Body)
			log.Printf("LOGIN BODY: %s", b)
			r.Body = io.NopCloser(bytesReader(b))
		}
		next.ServeHTTP(w, r)
	})
}

type br struct {
	b []byte
	i int
}

func (x *br) Read(p []byte) (int, error) {
	if x.i >= len(x.b) {
		return 0, io.EOF
	}
	n := copy(p, x.b[x.i:])
	x.i += n
	return n, nil
}

func bytesReader(b []byte) io.Reader { return &br{b: b} }
