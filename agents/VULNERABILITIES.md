# Vulnerability map (spoilers)

Intentionally vulnerable. Run on localhost only. The app enforces a normal role model (user / agent / admin); the flaws below are the gaps in it.

Accounts: admin/admin123, agent/agent123, dave/agent456, alice/password1, bob/password2, carol/welcome1.
Reset codes are "emailed" to the server's stdout (`[mailer] ...`). Reset data: `./itsm-lab --reset`.

| # | OWASP | Where | How to find it | Fix |
|---|-------|-------|----------------|-----|
| 1 | A03 SQLi (auth bypass) | `POST /auth/login` username | `admin'--` (errors are generic, so confirm by behaviour/timing) | parameterise |
| 2 | A03/A01 SQLi bypassing ticket scoping | `GET /tickets?q=` and `status=` | `q=x%') OR 1=1--` returns other users' tickets | parameterise |
| 3 | A01 IDOR on comments | `POST /tickets/{id}/comments` has no scope check | comment on another user's ticket | reuse `canAccess` |
| 4 | A01 IDOR on attachments | `/attachments/{id}/download`, `/view`, upload to `/tickets/{id}/attachments` | iterate sequential ids | scope check |
| 5 | A01 IDOR on users | `GET /users/{id}` returns any user incl. `api_key` | change id | self/admin only |
| 6 | A01 Mass assignment (ticket) | `PUT /tickets/{id}` applies status/assignee/requester from the body for requesters | add `"status":"resolved","assignee_id":N` | allow-list by role |
| 7 | A01 Privilege escalation (profile) | `PUT /users/{id}` applies `role` from the body (self-edit allowed) | add `"role":"admin"`, re-login | ignore role unless admin |
| 8 | A01 Forced browsing | `/admin/export` and `/debug/config` need only a login; UI links are admin-only | request directly as a user | role check |
| 9 | A01 Forced browsing (unlinked) | `/debug/pprof/` unauthenticated | browse it | remove / protect |
| 10 | A07 JWT flaws | HS256 secret `secret`, `alg:none` accepted, `exp` ignored, role read from the token | forge `role:admin` | strong key, fixed alg, validate exp, re-read role |
| 11 | A04/A07 Weak password reset | 4-digit code, time-seeded, never expires, no attempt limit | brute force `/auth/reset-password` | long random single-use token, expiry, throttling |
| 12 | A02 Weak password storage | unsalted MD5 | crack hashes obtained via #1/#2/export | argon2/bcrypt |
| 13 | A03 Stored XSS | ticket description and comments rendered as HTML; only `<script>` tags are stripped | `<img src=x onerror=...>` | encode / real sanitiser |
| 14 | A03 Stored XSS via attachments | `/attachments/{id}/view` serves by file extension, same origin | upload `.html` / `.svg` | download-only, `nosniff`, separate origin |
| 15 | A04 Unrestricted upload | extension blacklist is case-sensitive | upload `shell.PHP` | allow-list, random names |
| 16 | A01 Path traversal (write) | upload uses the raw multipart filename | filename `../x` | `filepath.Base` |
| 17 | A01 Path traversal (read) | `GET /files?name=` (undocumented, login required) | `../../etc/passwd` | confine path |
| 18 | A10 SSRF | `POST /tickets/{id}/attachments/from-url` | `http://127.0.0.1:5432`, metadata IPs | allow-list, block internal ranges |
| 19 | A03 OS command injection | `POST /admin/ping` (admin) | `127.0.0.1; id` | no shell, validate host |
| 20 | A03 SSTI | `GET /admin/report?template=` (admin): unknown names parsed as Go templates | `{{.Config.JWTSecret}}`, `{{.Query "select ..."}}` | never parse user input |
| 21 | A03 Second-order SQLi | `POST /admin/import` YAML values concatenated into SQL | quote in a field | parameterise |
| 22 | A08 Untrusted data | the import trusts the document, including roles | import `role: admin` | validate / sign |
| 23 | A01 CSRF | session cookie accepted, no SameSite, JSON content-type not enforced | `text/plain` form POST | SameSite, tokens |
| 24 | A05 Misconfiguration | CORS reflects any Origin with credentials; no security headers | check headers | restrict origins |
| 25 | A04 Race condition | `POST /tickets/{id}/claim` check-then-act | parallel requests | conditional UPDATE |
| 26 | A09 Logging failures | login request bodies (passwords) logged; failed logins not logged | read stdout | log events, not secrets |
| 27 | A10 Open redirect | `GET /redirect?url=` (unlinked) | | allow-list |
| 28 | A05 Verbose config | `/debug/config` exposes DB URL, JWT secret, env (see #8) | | |

Not implemented: A06 (vulnerable components, no old pinned dependencies yet), XXE (Go's `encoding/xml` doesn't resolve entities), and rate limiting is absent everywhere.
