# API contract (UI <-> Go backend). All JSON, prefix /api/v1. Auth: `Authorization: Bearer <jwt>` (also accepted as a `session` cookie). An `X-API-Key` header is accepted as an alternate auth path ahead of the JWT (see VULNERABILITIES.md #30); the UI never sends it.

Types
- User {id, username, email, full_name, role: "user"|"agent"|"admin", created_at}
- Ticket {id, title, description, status: "open"|"in_progress"|"resolved"|"closed", priority: "low"|"medium"|"high"|"critical", requester_id, requester_name, assignee_id|null, created_at}
- Comment {id, ticket_id, author_id, author_name, body, created_at}   (body is HTML-ish, rendered raw)
- Attachment {id, ticket_id, filename, content_type, size, uploaded_by, created_at}

Endpoints
- GET  /auth/config -> {ad_enabled, registration_enabled, password_reset_enabled} (public)
- POST /auth/register {username,email,password,full_name} -> {token,user} (403 when AD is enabled)
- POST /auth/login {username,password} -> {token,user} (when AD is enabled, authenticates against Active Directory and auto-provisions a local user with role "user")
- POST /auth/forgot-password {email} -> {message, hint} (403 when AD is enabled)
- POST /auth/reset-password {email,code,new_password} -> {message} (403 when AD is enabled)
- GET  /me -> User
- GET  /tickets?q=&status= -> Ticket[]
- POST /tickets {title,description,priority} -> Ticket
- GET  /tickets/{id} -> Ticket & {comments: Comment[], attachments: Attachment[]}
- PUT  /tickets/{id} (any Ticket fields) -> Ticket
- DELETE /tickets/{id} -> {message}
- POST /tickets/{id}/comments {body} -> Comment
- POST /tickets/{id}/claim -> Ticket
- POST /tickets/{id}/attachments  multipart field "file" -> Attachment
- POST /tickets/{id}/attachments/from-url {url, save?} -> preview {url,status,content_type,size,body(first 64KB),saved:false} by default (nothing stored); with save:true it stores the response as an Attachment (201)
- GET  /attachments/{id}/download  (raw file) ; GET /attachments/{id}/view (inline)
- GET  /users -> User[] ; GET /users/{id} -> User ; PUT /users/{id} (any User fields) -> User
- GET  /admin/report?template=<name> -> text/html
- POST /admin/ping {host} -> {output}
- POST /admin/import (body: raw yaml) -> 202 {message: "import accepted"}; runs asynchronously, row errors are only logged server-side
- GET  /admin/import/sample -> text/yaml example document (seed users as the data); login required, not admin-only
- GET  /admin/export -> JSON dump
- GET  /files?name= -> raw file read relative to the upload dir (not used by the UI)
- GET  /redirect?url= -> 302
- GET  /debug/config -> JSON
- POST /reset -> {message}
Errors: {error: string} with proper HTTP status.


## Revision 2: role-based behaviour (UI must follow this)
Roles: user (requester), agent, admin. Login response `user.role` and GET /me give the role.
- GET /tickets: user -> own tickets only; agent -> unassigned + assigned to self; admin -> all.
- GET/PUT /tickets/{id}: 403 if not in your scope. DELETE: admin only (403 otherwise).
- POST /tickets/{id}/claim: agent/admin only (403 otherwise).
- GET /users: admin only. GET /users/{id}, PUT /users/{id}: UI only calls them for self (/profile) or, for admins, the Users page.
- PUT /users/{id} accepts {email, full_name, role, password}; `role` is validated (400 `invalid role...` unless user|agent|admin) but not authorised; the UI sends the user object it loaded from /me with edits applied.
- GET /me and GET /users/{id} include `api_key`.
- /admin/report, /admin/ping, /admin/import: admin only. /admin/export and /debug/config: any logged-in user can technically call them; UI links them for admins only.
- POST /auth/register ignores any role field (always "user").
- POST /auth/forgot-password -> {message} (same response whether or not the account exists; the code is delivered by the simulated mailer, not in the response).
- GET /files?name= now requires login.
- UI routing is path-based (BrowserRouter): /tickets/3, /admin, /users/2. After login the UI honours `/login?next=<path>` by going through GET /api/v1/redirect?url=<next>.
- 403 responses are {error:"forbidden"}.

- Root-level aliases (no /api/v1 prefix, same handlers): GET /redirect, /files, /admin/export, /debug/config; /debug/pprof/ is root-only.
- POST /tickets/{id}/claim: 409 if already claimed.

## Revision 3: Active Directory mode
Configured through environment variables (see README); disabled by default. `GET /auth/config` reports `{ad_enabled, registration_enabled, password_reset_enabled}` (the last two are `!ad_enabled`) and is public.
- When AD is enabled, `POST /auth/login` authenticates against Active Directory over LDAP (service bind, user search, user bind) and auto-provisions the local user. The local role is synced from AD `memberOf` on every login: membership in `AD_ADMIN_GROUP` (default `Domain Admins`) maps to `admin`, membership in `AD_AGENT_GROUP` (default `Account Operators`) maps to `agent`, otherwise `user`; admin takes precedence. The local password login is not used.
- When AD is enabled, `POST /auth/register`, `POST /auth/forgot-password` and `POST /auth/reset-password` return 403 with an error mentioning Active Directory.
- The UI fetches `/auth/config`: with AD enabled, the login page notes AD sign-in, the register/forgot/reset forms are replaced by disabled notices, and the register/forgot links are hidden.
- The login page and app header show an auth-mode badge (`AD auth` when `ad_enabled`, otherwise `Local auth`) based on `/auth/config`.
- When AD is disabled, everything above behaves as in Revision 2.
