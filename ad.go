package main

import (
	"database/sql"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-ldap/ldap/v3"
)

// ADConfig holds the Active Directory (LDAP) settings. It is deliberately kept
// outside Config so the bind password is not rendered by adminReport/debugConfig.
type ADConfig struct {
	Enabled      bool
	URL          string
	BaseDN       string
	BindDN       string
	BindPassword string
	UserFilter   string
}

var adCfg ADConfig

func truthyEnv(k string) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(k))) {
	case "true", "1", "yes":
		return true
	}
	return false
}

func loadADConfig() {
	adCfg = ADConfig{
		Enabled:      truthyEnv("AD_ENABLED"),
		URL:          env("AD_URL", ""),
		BaseDN:       env("AD_BASE_DN", ""),
		BindDN:       env("AD_BIND_DN", ""),
		BindPassword: env("AD_BIND_PASSWORD", ""),
		UserFilter:   env("AD_USER_FILTER", "(sAMAccountName=%s)"),
	}
	if !adCfg.Enabled {
		return
	}
	var missing []string
	if adCfg.URL == "" {
		missing = append(missing, "AD_URL")
	}
	if adCfg.BaseDN == "" {
		missing = append(missing, "AD_BASE_DN")
	}
	if adCfg.BindDN == "" {
		missing = append(missing, "AD_BIND_DN")
	}
	if adCfg.BindPassword == "" {
		missing = append(missing, "AD_BIND_PASSWORD")
	}
	if len(missing) > 0 {
		log.Fatalf("AD_ENABLED is set but required Active Directory variables are missing: %s", strings.Join(missing, ", "))
	}
}

type adUser struct {
	Username string
	Email    string
	FullName string
}

func dialAD() (*ldap.Conn, error) {
	conn, err := ldap.DialURL(adCfg.URL, ldap.DialWithDialer(&net.Dialer{Timeout: 10 * time.Second}))
	if err != nil {
		return nil, err
	}
	conn.SetTimeout(10 * time.Second)
	return conn, nil
}

// adAuthenticate verifies a username/password against Active Directory:
// service-account bind -> search for the user -> bind as the user DN.
func adAuthenticate(username, password string) (adUser, bool) {
	var out adUser
	if username == "" || password == "" {
		return out, false
	}

	conn, err := dialAD()
	if err != nil {
		log.Printf("[ad] dial failed: %v", err)
		return out, false
	}
	if err := conn.Bind(adCfg.BindDN, adCfg.BindPassword); err != nil {
		conn.Close()
		log.Printf("[ad] service bind failed: %v", err)
		return out, false
	}

	filter := strings.ReplaceAll(adCfg.UserFilter, "%s", ldap.EscapeFilter(username))
	req := ldap.NewSearchRequest(
		adCfg.BaseDN,
		ldap.ScopeWholeSubtree,
		ldap.NeverDerefAliases,
		2,
		10,
		false,
		filter,
		[]string{"sAMAccountName", "mail", "displayName"},
		nil,
	)
	res, err := conn.Search(req)
	conn.Close()
	if err != nil {
		log.Printf("[ad] user search failed: %v", err)
		return out, false
	}
	if len(res.Entries) != 1 {
		return out, false
	}
	entry := res.Entries[0]

	userConn, err := dialAD()
	if err != nil {
		log.Printf("[ad] dial failed: %v", err)
		return out, false
	}
	defer userConn.Close()
	if err := userConn.Bind(entry.DN, password); err != nil {
		return out, false
	}

	out.Email = entry.GetAttributeValue("mail")
	out.FullName = entry.GetAttributeValue("displayName")
	out.Username = entry.GetAttributeValue("sAMAccountName")
	if out.Username == "" {
		out.Username = username
	}
	if out.FullName == "" {
		out.FullName = out.Username
	}
	return out, true
}

// provisionADUser returns the local user matching an AD identity, creating it
// with role "user" if missing and refreshing email/full_name if it exists.
func provisionADUser(a adUser) (User, error) {
	u, err := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE username=$1`, a.Username))
	if err == nil {
		if _, uerr := db.Exec(`UPDATE users SET email=$1, full_name=$2 WHERE id=$3`, a.Email, a.FullName, u.ID); uerr != nil {
			return User{}, uerr
		}
		return scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, u.ID))
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return User{}, err
	}

	var id int
	insErr := db.QueryRow(`INSERT INTO users(username,email,full_name,password_md5,role,api_key) VALUES($1,$2,$3,'','user',$4) RETURNING id`,
		a.Username, a.Email, a.FullName, "key-"+md5hex(a.Username+a.Email)[:12]).Scan(&id)
	if insErr != nil {
		// Another request may have provisioned the same user concurrently.
		if existing, serr := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE username=$1`, a.Username)); serr == nil {
			return existing, nil
		}
		return User{}, insErr
	}
	return scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, id))
}

func authConfig(w http.ResponseWriter, r *http.Request) {
	enabled := adCfg.Enabled
	jsonOut(w, 200, map[string]bool{
		"ad_enabled":             enabled,
		"registration_enabled":   !enabled,
		"password_reset_enabled": !enabled,
	})
}
