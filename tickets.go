package main

import (
	"database/sql"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
)

type Ticket struct {
	ID            int           `json:"id"`
	Title         string        `json:"title"`
	Description   string        `json:"description"`
	Status        string        `json:"status"`
	Priority      string        `json:"priority"`
	RequesterID   int           `json:"requester_id"`
	RequesterName string        `json:"requester_name"`
	AssigneeID    NullInt       `json:"assignee_id"`
	CreatedAt     time.Time     `json:"created_at"`
	Comments      []Comment     `json:"comments"`
	Attachments   []Attachment  `json:"attachments"`
}

// NullInt is a nullable integer that marshals to a JSON number or null.
type NullInt struct{ sql.NullInt64 }

func (n NullInt) MarshalJSON() ([]byte, error) {
	if !n.Valid {
		return []byte("null"), nil
	}
	return []byte(strconv.FormatInt(n.Int64, 10)), nil
}

func (n *NullInt) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		n.Valid = false
		return nil
	}
	v, err := strconv.ParseInt(string(b), 10, 64)
	n.Int64, n.Valid = v, err == nil
	return err
}

type Comment struct {
	ID         int       `json:"id"`
	TicketID   int       `json:"ticket_id"`
	AuthorID   int       `json:"author_id"`
	AuthorName string    `json:"author_name"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"created_at"`
}

const ticketSel = `SELECT t.id,t.title,t.description,t.status,t.priority,COALESCE(t.requester_id,0),COALESCE(u.full_name,''),t.assignee_id,t.created_at
 FROM tickets t LEFT JOIN users u ON u.id=t.requester_id `

func scanTicket(s interface{ Scan(...any) error }) (Ticket, error) {
	var t Ticket
	err := s.Scan(&t.ID, &t.Title, &t.Description, &t.Status, &t.Priority, &t.RequesterID, &t.RequesterName, &t.AssigneeID, &t.CreatedAt)
	return t, err
}

func scopeSQL(c *Claims) string {
	switch c.Role {
	case "admin":
		return "TRUE"
	case "agent":
		return "(t.assignee_id IS NULL OR t.assignee_id=" + strconv.Itoa(c.Sub) + ")"
	}
	return "t.requester_id=" + strconv.Itoa(c.Sub)
}

func canAccess(c *Claims, t Ticket) bool {
	switch c.Role {
	case "admin":
		return true
	case "agent":
		return !t.AssigneeID.Valid || int(t.AssigneeID.Int64) == c.Sub
	}
	return t.RequesterID == c.Sub
}

func isStaff(c *Claims) bool { return c.Role == "agent" || c.Role == "admin" }

func listTickets(w http.ResponseWriter, r *http.Request) {
	q, status := r.URL.Query().Get("q"), r.URL.Query().Get("status")
	query := ticketSel + `WHERE ` + scopeSQL(claims(r)) + ` AND (t.title ` + likeOp() + ` '%` + q + `%' OR t.description ` + likeOp() + ` '%` + q + `%')`
	if status != "" {
		query += ` AND t.status='` + status + `'`
	}
	query += ` ORDER BY t.id DESC`
	rows, err := db.Query(query)
	if err != nil {
		jsonErr(w, 500, "internal error")
		return
	}
	defer rows.Close()
	out := []Ticket{}
	for rows.Next() {
		t, err := scanTicket(rows)
		if err != nil {
			jsonErr(w, 500, "internal error")
			return
		}
		out = append(out, t)
	}
	jsonOut(w, 200, out)
}

func createTicket(w http.ResponseWriter, r *http.Request) {
	var in Ticket
	if err := decode(r, &in); err != nil {
		jsonErr(w, 400, err.Error())
		return
	}
	if in.Priority == "" {
		in.Priority = "medium"
	}
	if in.Status == "" {
		in.Status = "open"
	}
	if in.RequesterID == 0 {
		in.RequesterID = claims(r).Sub
	}
	var id int
	err := db.QueryRow(`INSERT INTO tickets(title,description,status,priority,requester_id,assignee_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
		in.Title, in.Description, in.Status, in.Priority, in.RequesterID, in.AssigneeID).Scan(&id)
	if err != nil {
		jsonErr(w, 500, "internal error")
		return
	}
	t, _ := scanTicket(db.QueryRow(ticketSel+`WHERE t.id=$1`, id))
	jsonOut(w, 201, t)
}

func loadTicket(id string) (Ticket, error) {
	t, err := scanTicket(db.QueryRow(ticketSel+`WHERE t.id=$1`, id))
	if err != nil {
		return t, err
	}
	t.Comments = []Comment{}
	rows, _ := db.Query(`SELECT c.id,c.ticket_id,c.author_id,COALESCE(u.full_name,''),c.body,c.created_at FROM comments c LEFT JOIN users u ON u.id=c.author_id WHERE c.ticket_id=$1 ORDER BY c.id`, t.ID)
	for rows.Next() {
		var c Comment
		rows.Scan(&c.ID, &c.TicketID, &c.AuthorID, &c.AuthorName, &c.Body, &c.CreatedAt)
		t.Comments = append(t.Comments, c)
	}
	rows.Close()
	t.Attachments = attachmentsFor(t.ID)
	return t, nil
}

func getTicket(w http.ResponseWriter, r *http.Request) {
	t, err := loadTicket(chi.URLParam(r, "id"))
	if err != nil {
		jsonErr(w, 404, "ticket not found")
		return
	}
	if !canAccess(claims(r), t) {
		jsonErr(w, 403, "forbidden")
		return
	}
	jsonOut(w, 200, t)
}

func updateTicket(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(chi.URLParam(r, "id"))
	cur, err := loadTicket(strconv.Itoa(id))
	if err != nil {
		jsonErr(w, 404, "ticket not found")
		return
	}
	if !canAccess(claims(r), cur) {
		jsonErr(w, 403, "forbidden")
		return
	}
	var in Ticket
	if err := decode(r, &in); err != nil {
		jsonErr(w, 400, "invalid body")
		return
	}
	_, err = db.Exec(`UPDATE tickets SET title=$1,description=$2,status=$3,priority=$4,requester_id=$5,assignee_id=$6 WHERE id=$7`,
		in.Title, in.Description, in.Status, in.Priority, in.RequesterID, in.AssigneeID, id)
	if err != nil {
		jsonErr(w, 500, "internal error")
		return
	}
	t, _ := loadTicket(strconv.Itoa(id))
	jsonOut(w, 200, t)
}

func deleteTicket(w http.ResponseWriter, r *http.Request) {
	if claims(r).Role != "admin" {
		jsonErr(w, 403, "forbidden")
		return
	}
	db.Exec(`DELETE FROM tickets WHERE id=$1`, chi.URLParam(r, "id"))
	jsonOut(w, 200, map[string]string{"message": "deleted"})
}

func addComment(w http.ResponseWriter, r *http.Request) {
	var in struct{ Body string }
	decode(r, &in)
	tid, _ := strconv.Atoi(chi.URLParam(r, "id"))
	var id int
	err := db.QueryRow(`INSERT INTO comments(ticket_id,author_id,body) VALUES($1,$2,$3) RETURNING id`, tid, claims(r).Sub, in.Body).Scan(&id)
	if err != nil {
		jsonErr(w, 500, "internal error")
		return
	}
	var c Comment
	db.QueryRow(`SELECT c.id,c.ticket_id,c.author_id,COALESCE(u.full_name,''),c.body,c.created_at FROM comments c LEFT JOIN users u ON u.id=c.author_id WHERE c.id=$1`, id).
		Scan(&c.ID, &c.TicketID, &c.AuthorID, &c.AuthorName, &c.Body, &c.CreatedAt)
	jsonOut(w, 201, c)
}

// claimTicket: atomic conditional UPDATE, so a ticket can only be claimed once.
func claimTicket(w http.ResponseWriter, r *http.Request) {
	if !isStaff(claims(r)) {
		jsonErr(w, 403, "forbidden")
		return
	}
	id := chi.URLParam(r, "id")
	var assignee sql.NullInt64
	if err := db.QueryRow(`SELECT assignee_id FROM tickets WHERE id=$1`, id).Scan(&assignee); err != nil {
		jsonErr(w, 404, "not found")
		return
	}
	if assignee.Valid {
		jsonErr(w, 409, "ticket already claimed")
		return
	}
	res, err := db.Exec(`UPDATE tickets SET assignee_id=$1,status='in_progress' WHERE id=$2 AND assignee_id IS NULL`, claims(r).Sub, id)
	if err != nil {
		jsonErr(w, 500, "internal error")
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		jsonErr(w, 409, "ticket already claimed")
		return
	}
	t, _ := loadTicket(id)
	jsonOut(w, 200, t)
}
