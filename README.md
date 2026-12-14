# ITSM Vuln Lab

An intentionally vulnerable IT service-management portal (tickets, file attachments, REST API) for practising web/API security testing against the OWASP Top 10 and more. It listens on all interfaces by default so it can be deployed on a public **test environment only**; never use real data or credentials, and set `ADDR=127.0.0.1:8088` to keep it local. Vulnerability list: `agents/VULNERABILITIES.md`.

Single Go binary (React/shadcn UI embedded via `go:embed`) + PostgreSQL.

```
make build   # builds ./itsm-lab inside Docker (no local Go/Node needed)
make run     # starts Postgres (docker compose) and the app on http://0.0.0.0:8088
```

Env vars: `ADDR` (default `0.0.0.0:8088`), `DATABASE_URL`, `JWT_SECRET`, `UPLOAD_DIR`.
Reset to seed data: `./itsm-lab --reset`.
Roles: user, agent, admin (see `agents/VULNERABILITIES.md`). Password-reset codes are printed to the server log as `[mailer]` lines. API contract: `agents/API_CONTRACT.md`.
