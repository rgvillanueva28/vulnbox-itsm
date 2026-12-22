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
	AgentGroup   string
	AdminGroup   string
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
		AgentGroup:   env("AD_AGENT_GROUP", "Account Operators"),
		AdminGroup:   env("AD_ADMIN_GROUP", "Domain Admins"),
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
	Role     string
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
		[]string{"sAMAccountName", "mail", "displayName", "memberOf"},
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
	out.Role = adRoleForGroups(entry.GetAttributeValues("memberOf"))
	return out, true
}

// adRoleForGroups maps AD group membership to an app role. Admin wins over
// agent; users with no mapped group get the least-privileged role.
func adRoleForGroups(memberOf []string) string {
	if adGroupMatches(memberOf, adCfg.AdminGroup) {
		return "admin"
	}
	if adGroupMatches(memberOf, adCfg.AgentGroup) {
		return "agent"
	}
	return "user"
}

// adGroupMatches accepts either a group CN ("Domain Admins") or a full DN.
func adGroupMatches(memberOf []string, want string) bool {
	want = strings.TrimSpace(want)
	if want == "" {
		return false
	}
	wantIsDN := strings.Contains(want, "=")
	var wantDN *ldap.DN
	if wantIsDN {
		wantDN, _ = ldap.ParseDN(want)
	}
	for _, group := range memberOf {
		dn, err := ldap.ParseDN(group)
		if err != nil {
			continue
		}
		if wantIsDN {
			if wantDN != nil && adDNEqual(dn, wantDN) {
				return true
			}
			continue
		}
		if len(dn.RDNs) > 0 {
			for _, attr := range dn.RDNs[0].Attributes {
				if strings.EqualFold(attr.Type, "CN") && strings.EqualFold(attr.Value, want) {
					return true
				}
			}
		}
	}
	return false
}

func adDNEqual(a, b *ldap.DN) bool {
	if a == nil || b == nil || len(a.RDNs) != len(b.RDNs) {
		return false
	}
	for i := range a.RDNs {
		if len(a.RDNs[i].Attributes) != len(b.RDNs[i].Attributes) {
			return false
		}
		for j := range a.RDNs[i].Attributes {
			aa, ba := a.RDNs[i].Attributes[j], b.RDNs[i].Attributes[j]
			if !strings.EqualFold(aa.Type, ba.Type) || !strings.EqualFold(aa.Value, ba.Value) {
				return false
			}
		}
	}
	return true
}

// provisionADUser returns the local user matching an AD identity, creating it
// with the mapped role if missing and refreshing email/full_name/role if it exists.
func provisionADUser(a adUser) (User, error) {
	role := a.Role
	if role == "" {
		role = "user"
	}
	u, err := scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE username=$1`, a.Username))
	if err == nil {
		if _, uerr := db.Exec(`UPDATE users SET email=$1, full_name=$2, role=$3 WHERE id=$4`, a.Email, a.FullName, role, u.ID); uerr != nil {
			return User{}, uerr
		}
		return scanUser(db.QueryRow(`SELECT `+userCols+` FROM users WHERE id=$1`, u.ID))
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return User{}, err
	}

	var id int
	insErr := db.QueryRow(`INSERT INTO users(username,email,full_name,password_md5,role,api_key) VALUES($1,$2,$3,'',$4,$5) RETURNING id`,
		a.Username, a.Email, a.FullName, role, "key-"+md5hex(a.Username + a.Email)[:12]).Scan(&id)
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
