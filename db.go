package main

import (
	"crypto/md5"
	"database/sql"
	"encoding/hex"
	"log"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

var db *sql.DB

func md5hex(s string) string {
	h := md5.Sum([]byte(s))
	return hex.EncodeToString(h[:])
}

const schema = `
DROP TABLE IF EXISTS attachments, comments, tickets, reset_codes, users CASCADE;
CREATE TABLE users(
 id SERIAL PRIMARY KEY, username TEXT UNIQUE, email TEXT, full_name TEXT,
 password_md5 TEXT, role TEXT DEFAULT 'user', api_key TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE tickets(
 id SERIAL PRIMARY KEY, title TEXT, description TEXT, status TEXT DEFAULT 'open',
 priority TEXT DEFAULT 'medium', requester_id INT, assignee_id INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE comments(
 id SERIAL PRIMARY KEY, ticket_id INT, author_id INT, body TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE attachments(
 id SERIAL PRIMARY KEY, ticket_id INT, filename TEXT, content_type TEXT, size BIGINT,
 path TEXT, uploaded_by INT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE reset_codes(email TEXT, code TEXT, created_at TIMESTAMPTZ DEFAULT now());
`

func initDB() {
	var err error
	db, err = sql.Open("pgx", cfg.DBURL)
	if err != nil {
		log.Fatal(err)
	}
	for i := 0; i < 30; i++ {
		if err = db.Ping(); err == nil {
			break
		}
		log.Printf("waiting for database: %v", err)
		time.Sleep(time.Second)
	}
	if err != nil {
		log.Fatal(err)
	}
	var n int
	if db.QueryRow("SELECT count(*) FROM users").Scan(&n) != nil {
		seed()
	}
}

// seedUsers: username, email, full name, plaintext password, role.
// Also used to build the YAML import sample (see importSample in users.go).
var seedUsers = [][]string{
	{"admin", "admin@itsm.local", "Administrator", "admin123", "admin"},
	{"agent", "agent@itsm.local", "Support Agent", "agent123", "agent"},
	{"alice", "alice@itsm.local", "Alice Johnson", "password1", "user"},
	{"bob", "bob@itsm.local", "Bob Smith", "password2", "user"},
	{"carol", "carol@itsm.local", "Carol Diaz", "welcome1", "user"},
	{"dave", "dave@itsm.local", "Dave Lee", "agent456", "agent"},
}

func seed() {
	if _, err := db.Exec(schema); err != nil {
		log.Fatal(err)
	}
	for i, u := range seedUsers {
		db.Exec(`INSERT INTO users(username,email,full_name,password_md5,role,api_key) VALUES($1,$2,$3,$4,$5,$6)`,
			u[0], u[1], u[2], md5hex(u[3]), u[4], "key-"+md5hex(u[0])[:12]+string(rune('a'+i)))
	}
	tickets := [][]any{
		{"VPN not connecting", "Cannot connect to corporate VPN since Monday.", "open", "high", 3, nil},
		{"Laptop replacement", "Screen cracked, need a new laptop.", "in_progress", "medium", 3, 2},
		{"Payroll system access", "Need access to payroll. CONFIDENTIAL: employee salary data attached.", "open", "critical", 4, nil},
		{"Printer jam 3rd floor", "Printer keeps jamming.", "resolved", "low", 4, 2},
		{"New hire onboarding", "Please set up accounts for two new starters on Monday.", "open", "medium", 5, nil},
		{"Shared drive permissions", "Finance share is read-only for me since the migration.", "in_progress", "medium", 5, 6},
		{"Admin: rotate DB credentials", "Internal: DB password is postgres/postgres, rotate ASAP.", "open", "high", 1, 1},
	}
	for _, t := range tickets {
		db.Exec(`INSERT INTO tickets(title,description,status,priority,requester_id,assignee_id) VALUES($1,$2,$3,$4,$5,$6)`, t...)
	}
	db.Exec(`INSERT INTO comments(ticket_id,author_id,body) VALUES(1,2,'Looking into it - try rebooting the client.')`)
}
