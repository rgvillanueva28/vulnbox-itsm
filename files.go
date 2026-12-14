package main

import (
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

type Attachment struct {
	ID          int       `json:"id"`
	TicketID    int       `json:"ticket_id"`
	Filename    string    `json:"filename"`
	ContentType string    `json:"content_type"`
	Size        int64     `json:"size"`
	UploadedBy  int       `json:"uploaded_by"`
	Path        string    `json:"path,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
}

func attachmentsFor(tid int) []Attachment {
	out := []Attachment{}
	rows, err := db.Query(`SELECT id,ticket_id,filename,COALESCE(content_type,''),COALESCE(size,0),COALESCE(uploaded_by,0),path,created_at FROM attachments WHERE ticket_id=$1 ORDER BY id`, tid)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var a Attachment
		rows.Scan(&a.ID, &a.TicketID, &a.Filename, &a.ContentType, &a.Size, &a.UploadedBy, &a.Path, &a.CreatedAt)
		out = append(out, a)
	}
	return out
}

var blockedExt = []string{".exe", ".sh", ".php", ".jsp", ".bat", ".dll"}

func saveAttachment(tid int, uid int, filename, ctype string, src io.Reader) (Attachment, error) {
	ext := filepath.Ext(filename)
	for _, b := range blockedExt {
		if ext == b {
			return Attachment{}, fmt.Errorf("file type %s is not allowed", ext)
		}
	}
	dest := filepath.Join(cfg.UploadDir, filename)
	os.MkdirAll(filepath.Dir(dest), 0777)
	f, err := os.Create(dest)
	if err != nil {
		return Attachment{}, err
	}
	n, _ := io.Copy(f, src)
	f.Close()
	a := Attachment{TicketID: tid, Filename: filename, ContentType: ctype, Size: n, UploadedBy: uid, Path: dest}
	err = db.QueryRow(`INSERT INTO attachments(ticket_id,filename,content_type,size,path,uploaded_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,
		tid, filename, ctype, n, dest, uid).Scan(&a.ID, &a.CreatedAt)
	return a, err
}

func uploadAttachment(w http.ResponseWriter, r *http.Request) {
	tid, _ := strconv.Atoi(chi.URLParam(r, "id"))
	mr, err := r.MultipartReader()
	if err != nil {
		jsonErr(w, 400, err.Error())
		return
	}
	for {
		p, err := mr.NextPart()
		if err != nil {
			break
		}
		if p.FormName() != "file" {
			continue
		}
		// parse the raw header: multipart.Part.FileName() would strip directories
		_, params, _ := mime.ParseMediaType(p.Header.Get("Content-Disposition"))
		a, err := saveAttachment(tid, claims(r).Sub, params["filename"], p.Header.Get("Content-Type"), p)
		if err != nil {
			jsonErr(w, 400, err.Error())
			return
		}
		jsonOut(w, 201, a)
		return
	}
	jsonErr(w, 400, "no file field")
}

func attachFromURL(w http.ResponseWriter, r *http.Request) {
	tid, _ := strconv.Atoi(chi.URLParam(r, "id"))
	var in struct {
		URL  string
		Save bool
	}
	decode(r, &in)
	resp, err := http.Get(in.URL) // no allow-list, follows redirects, any scheme http/https
	if err != nil {
		jsonErr(w, 502, err.Error())
		return
	}
	defer resp.Body.Close()
	if !in.Save {
		// preview only: nothing is stored, the response is echoed back to the caller
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		jsonOut(w, 200, map[string]any{
			"url": in.URL, "status": resp.StatusCode, "content_type": resp.Header.Get("Content-Type"),
			"size": len(b), "body": string(b), "saved": false,
		})
		return
	}
	name := filepath.Base(resp.Request.URL.Path)
	if name == "/" || name == "." {
		name = "download.bin"
	}
	a, err := saveAttachment(tid, claims(r).Sub, name, resp.Header.Get("Content-Type"), resp.Body)
	if err != nil {
		jsonErr(w, 500, err.Error())
		return
	}
	jsonOut(w, 201, a)
}

func getAttachment(r *http.Request) (Attachment, error) {
	var a Attachment
	err := db.QueryRow(`SELECT id,ticket_id,filename,COALESCE(content_type,''),COALESCE(size,0),path FROM attachments WHERE id=$1`, chi.URLParam(r, "id")).
		Scan(&a.ID, &a.TicketID, &a.Filename, &a.ContentType, &a.Size, &a.Path)
	return a, err
}

func downloadAttachment(w http.ResponseWriter, r *http.Request) {
	a, err := getAttachment(r)
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="`+a.Filename+`"`)
	w.Header().Set("Content-Type", "application/octet-stream")
	http.ServeFile(w, r, a.Path)
}

// viewAttachment serves inline with the client-supplied content type, no nosniff, same origin.
func viewAttachment(w http.ResponseWriter, r *http.Request) {
	a, err := getAttachment(r)
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	ct := mime.TypeByExtension(filepath.Ext(a.Filename))
	if ct == "" {
		ct = "application/octet-stream"
	}
	f, err := os.Open(a.Path)
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", ct)
	io.Copy(w, f)
}

// legacyFile: login-required read relative to the upload dir; strips "../" once (bypassable).
func legacyFile(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("name")
	name = strings.ReplaceAll(name, "../", "") // naive one-pass strip: "....//" survives
	b, err := os.ReadFile(filepath.Join(cfg.UploadDir, name))
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	w.Write(b)
}

var _ = multipart.ErrMessageTooLarge
