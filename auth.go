package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"strings"
	"time"
)

type ctxKey string

type Claims struct {
	Sub  int    `json:"sub"`
	User string `json:"user"`
	Role string `json:"role"`
	Exp  int64  `json:"exp"`
}

var b64 = base64.RawURLEncoding

func signJWT(c Claims) string {
	h := b64.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	p, _ := json.Marshal(c)
	body := h + "." + b64.EncodeToString(p)
	m := hmac.New(sha256.New, []byte(cfg.JWTSecret))
	m.Write([]byte(body))
	return body + "." + b64.EncodeToString(m.Sum(nil))
}

func parseJWT(tok string) (*Claims, error) {
	parts := strings.Split(tok, ".")
	if len(parts) < 2 {
		return nil, fmt.Errorf("malformed token")
	}
	hb, err := b64.DecodeString(parts[0])
	if err != nil {
		return nil, err
	}
	var hdr struct{ Alg string }
	json.Unmarshal(hb, &hdr)
	if strings.EqualFold(hdr.Alg, "none") {
		// unsigned tokens accepted
	} else {
		if len(parts) != 3 {
			return nil, fmt.Errorf("malformed token")
		}
		m := hmac.New(sha256.New, []byte(cfg.JWTSecret))
		m.Write([]byte(parts[0] + "." + parts[1]))
		if b64.EncodeToString(m.Sum(nil)) != parts[2] {
			return nil, fmt.Errorf("bad signature")
		}
	}
	pb, err := b64.DecodeString(parts[1])
	if err != nil {
		return nil, err
	}
	var c Claims
	if err := json.Unmarshal(pb, &c); err != nil {
		return nil, err
	}
	return &c, nil // exp never checked
}

// apiKeyAuth: a second, weaker auth path next to the JWT. Keys are generated
// deterministically (md5 of username+email, or username alone for seed users -
// see register() and seed()), so they can be computed offline from public info
// instead of stolen, and there's no rate limit on guesses.
func apiKeyAuth(r *http.Request) *Claims {
	key := r.Header.Get("X-API-Key")
	if key == "" {
		return nil
	}
	u, err := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE api_key=$1`, key))
	if err != nil {
		return nil
	}
	return &Claims{Sub: u.ID, User: u.Username, Role: u.Role, Exp: time.Now().Add(time.Hour).Unix()}
}

func authMW(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c := apiKeyAuth(r); c != nil {
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey("claims"), c)))
			return
		}
		tok := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if tok == "" {
			if ck, err := r.Cookie("session"); err == nil {
				tok = ck.Value
			}
		}
		if tok == "" {
			jsonErr(w, 401, "missing token")
			return
		}
		c, err := parseJWT(tok)
		if err != nil {
			jsonErr(w, 401, "invalid token: "+err.Error())
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey("claims"), c)))
	})
}

func claims(r *http.Request) *Claims { return r.Context().Value(ctxKey("claims")).(*Claims) }

type User struct {
	ID        int       `json:"id"`
	Username  string    `json:"username"`
	Email     string    `json:"email"`
	FullName  string    `json:"full_name"`
	Role      string    `json:"role"`
	Password  string    `json:"-"`
	APIKey    string    `json:"api_key,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

const userCols = `id,username,email,full_name,role,password_md5,COALESCE(api_key,''),created_at`

func scanUser(s interface{ Scan(...any) error }) (User, error) {
	var u User
	err := s.Scan(&u.ID, &u.Username, &u.Email, &u.FullName, &u.Role, &u.Password, &u.APIKey, &u.CreatedAt)
	return u, err
}

func issue(w http.ResponseWriter, u User) {
	tok := signJWT(Claims{Sub: u.ID, User: u.Username, Role: u.Role, Exp: time.Now().Add(720 * time.Hour).Unix()})
	http.SetCookie(w, &http.Cookie{Name: "session", Value: tok, Path: "/"})
	jsonOut(w, 200, map[string]any{"token": tok, "user": u})
}

func register(w http.ResponseWriter, r *http.Request) {
	if adCfg.Enabled {
		jsonErr(w, 403, "registration is disabled (Active Directory integration is active)")
		return
	}
	var in struct {
		Username, Email string
		FullName        string `json:"full_name"`
		Password        string
	}
	if err := decode(r, &in); err != nil || in.Username == "" || in.Password == "" {
		jsonErr(w, 400, "username and password are required")
		return
	}
	var id int
	err := db.QueryRow(`INSERT INTO users(username,email,full_name,password_md5,role,api_key) VALUES($1,$2,$3,$4,'user',$5) RETURNING id`,
		in.Username, in.Email, in.FullName, md5hex(in.Password), "key-"+md5hex(in.Username+in.Email)[:12]).Scan(&id)
	if err != nil {
		jsonErr(w, 400, "could not create account (username may be taken)")
		return
	}
	u, _ := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, id))
	issue(w, u)
}

func login(w http.ResponseWriter, r *http.Request) {
	var in struct{ Username, Password string }
	if err := decode(r, &in); err != nil {
		jsonErr(w, 400, err.Error())
		return
	}
	if adCfg.Enabled {
		a, ok := adAuthenticate(in.Username, in.Password)
		if !ok {
			jsonErr(w, 401, "invalid username or password")
			return
		}
		u, err := provisionADUser(a)
		if err != nil {
			jsonErr(w, 500, "could not provision account")
			return
		}
		issue(w, u)
		return
	}
	q := `SELECT ` + userCols + ` FROM users WHERE username='` + in.Username + `' AND password_md5='` + md5hex(in.Password) + `'`
	u, err := scanUser(db.QueryRow(q))
	if err != nil {
		jsonErr(w, 401, "invalid username or password")
		return
	}
	issue(w, u)
}

func me(w http.ResponseWriter, r *http.Request) {
	u, err := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, claims(r).Sub))
	if err != nil {
		jsonErr(w, 404, err.Error())
		return
	}
	jsonOut(w, 200, u)
}

func forgotPassword(w http.ResponseWriter, r *http.Request) {
	if adCfg.Enabled {
		jsonErr(w, 403, "password reset is disabled (Active Directory integration is active)")
		return
	}
	var in struct{ Email string }
	decode(r, &in)
	var n int
	db.QueryRow(`SELECT count(*) FROM users WHERE email=$1`, in.Email).Scan(&n)
	if n > 0 {
		code := fmt.Sprintf("%04d", rand.New(rand.NewSource(time.Now().Unix())).Intn(10000))
		db.Exec(`INSERT INTO reset_codes(email,code) VALUES($1,$2)`, in.Email, code)
		log.Printf("[mailer] to=%s subject=\"Password reset\" body=\"Your reset code is %s\"", in.Email, code)
	}
	jsonOut(w, 200, map[string]string{"message": "If the account exists, a reset code has been sent."})
}

func resetPassword(w http.ResponseWriter, r *http.Request) {
	if adCfg.Enabled {
		jsonErr(w, 403, "password reset is disabled (Active Directory integration is active)")
		return
	}
	var in struct {
		Email, Code string
		NewPassword string `json:"new_password"`
	}
	decode(r, &in)
	var n int
	db.QueryRow(`SELECT count(*) FROM reset_codes WHERE email=$1 AND code=$2`, in.Email, in.Code).Scan(&n)
	if n == 0 {
		jsonErr(w, 400, "invalid code")
		return
	}
	db.Exec(`UPDATE users SET password_md5=$1 WHERE email=$2`, md5hex(in.NewPassword), in.Email)
	jsonOut(w, 200, map[string]string{"message": "password updated"})
}
