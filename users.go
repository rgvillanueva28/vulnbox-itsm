package main

import (
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"text/template"
	"bytes"
	"io"
	"log"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"
)

func listUsers(w http.ResponseWriter, r *http.Request) {
	if !adminOnly(w, r) {
		return
	}
	rows, err := db.Query(`SELECT ` + userCols + ` FROM users ORDER BY id`)
	if err != nil {
		jsonErr(w, 500, err.Error())
		return
	}
	defer rows.Close()
	out := []User{}
	for rows.Next() {
		u, _ := scanUser(rows)
		out = append(out, u)
	}
	jsonOut(w, 200, out)
}

func getUser(w http.ResponseWriter, r *http.Request) {
	u, err := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, chi.URLParam(r, "id")))
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	jsonOut(w, 200, u)
}

var validRoles = map[string]bool{"user": true, "agent": true, "admin": true}

// updateUser: the role is validated (must be a known role) but never authorised, so a
// self-edit can still set any valid role; no ownership check; role/email/etc. taken straight from the body.
func updateUser(w http.ResponseWriter, r *http.Request) {
	var in struct {
		User
		PasswordPlain string `json:"password"`
	}
	if err := decode(r, &in); err != nil {
		jsonErr(w, 400, err.Error())
		return
	}
	if !validRoles[in.Role] {
		jsonErr(w, 400, "invalid role: must be one of user, agent, admin")
		return
	}
	id := chi.URLParam(r, "id")
	if c := claims(r); c.Role != "admin" && strconv.Itoa(c.Sub) != id {
		jsonErr(w, 403, "forbidden")
		return
	}
	_, err := db.Exec(`UPDATE users SET email=$1,full_name=$2,role=$3 WHERE id=$4`, in.Email, in.FullName, in.Role, id)
	if err != nil {
		jsonErr(w, 500, err.Error())
		return
	}
	if in.PasswordPlain != "" {
		db.Exec(`UPDATE users SET password_md5=$1 WHERE id=$2`, md5hex(in.PasswordPlain), id)
	}
	u, _ := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, id))
	jsonOut(w, 200, u)
}

// ---- admin ----

type ReportCtx struct {
	User   string
	Config Config
}

func (ReportCtx) Query(q string) []map[string]any {
	out := []map[string]any{}
	rows, err := db.Query(q)
	if err != nil {
		return []map[string]any{{"error": err.Error()}}
	}
	defer rows.Close()
	cols, _ := rows.Columns()
	for rows.Next() {
		vals := make([]any, len(cols))
		ptrs := make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		rows.Scan(ptrs...)
		m := map[string]any{}
		for i, c := range cols {
			m[c] = vals[i]
		}
		out = append(out, m)
	}
	return out
}

var builtinReports = map[string]string{
	"summary":  `<h1>Summary for {{.User}}</h1>{{range .Query "SELECT status, count(*) AS n FROM tickets GROUP BY status"}}<p>{{.status}}: {{.n}}</p>{{end}}`,
	"tickets":  `<h1>Tickets</h1>{{range .Query "SELECT id, title, status FROM tickets ORDER BY id"}}<p>#{{.id}} {{.title}} [{{.status}}]</p>{{end}}`,
	"users":    `<h1>Users</h1>{{range .Query "SELECT id, username, role FROM users ORDER BY id"}}<p>#{{.id}} {{.username}} ({{.role}})</p>{{end}}`,
	"priority": `<h1>By priority</h1>{{range .Query "SELECT priority, count(*) AS n FROM tickets GROUP BY priority"}}<p>{{.priority}}: {{.n}}</p>{{end}}`,
}

// adminReport: unknown names are parsed as templates.
func adminReport(w http.ResponseWriter, r *http.Request) {
	if !adminOnly(w, r) {
		return
	}
	name := r.URL.Query().Get("template")
	src, ok := builtinReports[name]
	if !ok {
		src = name
	}
	t, err := template.New("r").Parse(src)
	if err != nil {
		w.Header().Set("Content-Type", "text/html")
		w.Write([]byte("template error: " + err.Error() + " in " + name))
		return
	}
	var buf bytes.Buffer
	if err := t.Execute(&buf, ReportCtx{User: claims(r).User, Config: cfg}); err != nil {
		buf.WriteString(err.Error())
	}
	w.Header().Set("Content-Type", "text/html")
	w.Write(buf.Bytes())
}

func adminExport(w http.ResponseWriter, r *http.Request) {
	ctx := ReportCtx{}
	jsonOut(w, 200, map[string]any{
		"users":       ctx.Query(`SELECT * FROM users`),
		"tickets":     ctx.Query(`SELECT * FROM tickets`),
		"comments":    ctx.Query(`SELECT * FROM comments`),
		"attachments": ctx.Query(`SELECT * FROM attachments`),
	})
}

func adminOnly(w http.ResponseWriter, r *http.Request) bool {
	if claims(r).Role != "admin" {
		jsonErr(w, 403, "admin only")
		return false
	}
	return true
}

func adminPing(w http.ResponseWriter, r *http.Request) {
	if !adminOnly(w, r) {
		return
	}
	var in struct{ Host string }
	decode(r, &in)
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.Command("cmd", "/C", "ping -n 1 -w 2000 "+in.Host)
	} else {
		cmd = exec.Command("sh", "-c", "ping -c 1 -W 2 "+in.Host)
	}
	out, err := cmd.CombinedOutput()
	res := string(out)
	if err != nil {
		res += "\n" + err.Error()
	}
	jsonOut(w, 200, map[string]string{"output": res})
}

type importDoc struct {
	Users []struct {
		Username string `yaml:"username"`
		Email    string `yaml:"email"`
		FullName string `yaml:"full_name"`
		Role     string `yaml:"role"`
		Password string `yaml:"password"`
	} `yaml:"users"`
	Tickets []struct {
		Title       string `yaml:"title"`
		Description string `yaml:"description"`
		Priority    string `yaml:"priority"`
		RequesterID string `yaml:"requester_id"`
	} `yaml:"tickets"`
}

// importSample returns an example import document. Its users mirror the seed accounts
// (the real seed passwords are random and never returned by the API).
// Only a login is required, not the admin role.
func importSample(w http.ResponseWriter, r *http.Request) {
	var b strings.Builder
	b.WriteString("# Example import document (users + tickets)\nusers:\n")
	for _, u := range seedUsers {
		fmt.Fprintf(&b, "  - username: %s\n    email: %s\n    full_name: %s\n    role: %s\n    password: REPLACE_ME\n", u[0], u[1], u[2], u[3])
	}
	b.WriteString("tickets:\n  - title: VPN not connecting\n    description: Cannot connect to corporate VPN since Monday.\n    priority: high\n    requester_id: \"3\"\n")
	w.Header().Set("Content-Type", "application/x-yaml")
	w.Write([]byte(b.String()))
}

// adminImport trusts the uploaded document completely and builds SQL from its fields.
// The import runs in the background and always answers "accepted": no errors, output or
// timing reach the caller, so injected SQL can only be exploited blind / out-of-band.
func adminImport(w http.ResponseWriter, r *http.Request) {
	if !adminOnly(w, r) {
		return
	}
	b, _ := io.ReadAll(r.Body)
	var doc importDoc
	if err := yaml.Unmarshal(b, &doc); err != nil {
		jsonErr(w, 400, "invalid document")
		return
	}
	go runImport(doc)
	jsonOut(w, 202, map[string]string{"message": "import accepted"})
}

func runImport(doc importDoc) {
	for _, u := range doc.Users {
		if _, err := db.Exec(`INSERT INTO users(username,email,full_name,role,password_md5) VALUES('` + u.Username + `','` + u.Email + `','` + u.FullName + `','` + u.Role + `','` + md5hex(u.Password) + `')`); err != nil {
			log.Printf("[import] user %q skipped", u.Username)
		}
	}
	for _, t := range doc.Tickets {
		if _, err := db.Exec(`INSERT INTO tickets(title,description,priority,requester_id) VALUES('` + t.Title + `','` + t.Description + `','` + t.Priority + `',` + t.RequesterID + `)`); err != nil {
			log.Printf("[import] ticket %q skipped", t.Title)
		}
	}
}

// ---- misc ----

func redirect(w http.ResponseWriter, r *http.Request) {
	http.Redirect(w, r, r.URL.Query().Get("url"), http.StatusFound)
}

func debugConfig(w http.ResponseWriter, r *http.Request) {
	jsonOut(w, 200, map[string]any{
		"config": cfg,
		"env":    os.Environ(),
		"go_tip": strings.Repeat("-", 3),
	})
}
