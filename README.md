# ITSM Vuln Lab

An **intentionally vulnerable** IT service-management portal (tickets, file attachments, REST API) for practising web/API security testing (OWASP Top 10 and more). Runs on **Windows and Linux**.

> ⚠️ Test environments only. Never use real data or credentials. By default it listens on all interfaces (`0.0.0.0:8088`); set `ADDR=127.0.0.1:8088` to keep it local.

The vulnerability catalogue is in [`agents/VULNERABILITIES.md`](agents/VULNERABILITIES.md) (seed accounts are printed to the server log at seed time). Deployment guidance is in [`README.production.md`](README.production.md) — note the stock build is **not safe for real production** without remediation.

## What you need

- [Docker](https://docs.docker.com/get-docker/) (Docker Desktop on Windows) to build the binary and run the default PostgreSQL backend. Go and Node are **not** required, the app is built inside Docker.
- Linux: `make`. Windows: PowerShell (no `make` needed).
- No Postgres container is needed when using SQLite (see below).

## Quick start

### Linux

```bash
make build   # builds ./itsm-lab
make run     # starts Postgres in Docker, then the app
```

Keep it local only: `ADDR=127.0.0.1:8088 make run`

### Windows (PowerShell)

```powershell
.\scripts\lab.ps1 build   # builds .\itsm-lab.exe
.\scripts\lab.ps1 run     # starts Postgres in Docker, then the app
```

Keep it local only: `$env:ADDR = "127.0.0.1:8088"; .\scripts\lab.ps1 run`
If scripts are blocked: `powershell -ExecutionPolicy Bypass -File .\scripts\lab.ps1 build`
(With `make` installed, e.g. via WSL or Git Bash, `make build-windows` also works.)

Then open **http://localhost:8088**.

### SQLite backend (optional)

PostgreSQL remains the default. To use SQLite instead, set `DATABASE_URL` to a `sqlite:` path; the schema and seed data are created automatically on first start. Run the binary directly (no need for `make run` / `lab.ps1 run`, which start the Postgres container):

```bash
# Linux
DATABASE_URL=sqlite:./itsm.db ./itsm-lab

# Windows (PowerShell)
$env:DATABASE_URL = "sqlite:./itsm.db"; .\itsm-lab.exe
```

Also supported:

- `sqlite:./path/to/file.db` and `sqlite://./path/to/file.db` — SQLite database files
- `sqlite::memory:` — in-memory database (lost on exit)
- `sqlite3:` / `sqlite3://` — aliases for the `sqlite:` prefixes

`--reset` works the same way with either backend. Local database files (`*.db`, `*.sqlite`, `*.sqlite3`) are git-ignored.

## Common tasks

| Task | Linux | Windows |
|---|---|---|
| Start Postgres only | `make db` | `.\scripts\lab.ps1 db` |
| Reset to seed data | `./itsm-lab --reset` | `.\scripts\lab.ps1 reset` |
| Stop Postgres | `docker compose down` | `docker compose down` |

The default PostgreSQL database is in-memory (tmpfs), so data is also lost when the container restarts. SQLite data persists in the file you choose (unless you use `sqlite::memory:`).

## Configuration (environment variables)

| Variable | Default |
|---|---|
| `ADDR` | `0.0.0.0:8088` |
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5432/itsm?sslmode=disable` (use `sqlite:./itsm.db` or `sqlite::memory:` for SQLite) |
| `JWT_SECRET` | `secret` |
| `UPLOAD_DIR` | `./uploads` |
| `AD_ENABLED` | `false` |
| `AD_URL` | (empty; required when AD is enabled, e.g. `ldap://dc.example.com:389`) |
| `AD_BASE_DN` | (empty; required when AD is enabled, e.g. `DC=example,DC=com`) |
| `AD_BIND_DN` | (empty; required when AD is enabled; service-account DN) |
| `AD_BIND_PASSWORD` | (empty; required when AD is enabled; service-account password) |
| `AD_USER_FILTER` | `(sAMAccountName=%s)` (`%s` is replaced with the escaped username) |
| `AD_AGENT_GROUP` | `Account Operators` (AD group CN or full DN mapped to role `agent`) |
| `AD_ADMIN_GROUP` | `Domain Admins` (AD group CN or full DN mapped to role `admin`) |

Set them with `export ADDR=...` (Linux) or `$env:ADDR = "..."` (PowerShell).

## Active Directory integration

Optional, off by default. When `AD_ENABLED=true` (also accepts `1`/`yes`), the server validates `AD_URL`, `AD_BASE_DN`, `AD_BIND_DN` and `AD_BIND_PASSWORD` at startup and refuses to start if any are missing. Example:

```bash
export AD_ENABLED=true
export AD_URL="ldap://dc.example.com:389"
export AD_BASE_DN="DC=example,DC=com"
export AD_BIND_DN="CN=svc-itsm,OU=Service Accounts,DC=example,DC=com"
export AD_BIND_PASSWORD="..."
# optional
export AD_USER_FILTER="(sAMAccountName=%s)"
export AD_AGENT_GROUP="Account Operators"
export AD_ADMIN_GROUP="Domain Admins"
```

```powershell
$env:AD_ENABLED = "true"
$env:AD_URL = "ldap://dc.example.com:389"
$env:AD_BASE_DN = "DC=example,DC=com"
$env:AD_BIND_DN = "CN=svc-itsm,OU=Service Accounts,DC=example,DC=com"
$env:AD_BIND_PASSWORD = "..."
```

When enabled:

- `POST /api/v1/auth/login` binds to AD as the service account, searches for the user, then binds as the user's DN with the supplied password. No password is stored locally.
- A matching local user is auto-provisioned the first time; email and full name are refreshed from AD, and the role is synced from AD group membership on every login: members of `AD_ADMIN_GROUP` (default `Domain Admins`) become `admin`, members of `AD_AGENT_GROUP` (default `Account Operators`) become `agent`, everyone else becomes `user`. Admin takes precedence over agent. The API key is kept for existing users.
- Self-service registration and password reset are disabled (`403` from the API, hidden in the UI), since accounts and passwords are managed in Active Directory.

With `AD_ENABLED` unset/false, all local login, registration and password-reset behaviour is unchanged.

## Good to know

- Roles: user, agent, admin.
- Database backend: PostgreSQL is the default; SQLite is selected with `DATABASE_URL=sqlite:<path>`.
- Password-reset "emails" are printed to the server console as `[mailer]` lines.
- The admin ping tool uses the OS shell: `sh` on Linux, `cmd` on Windows, so command-injection payloads differ (`; id` vs `& whoami`).
- API contract: [`agents/API_CONTRACT.md`](agents/API_CONTRACT.md).
