# ITSM Vuln Lab

An **intentionally vulnerable** IT service-management portal (tickets, file attachments, REST API) for practising web/API security testing (OWASP Top 10 and more). Runs on **Windows and Linux**.

> ⚠️ Test environments only. Never use real data or credentials. By default it listens on all interfaces (`0.0.0.0:8088`); set `ADDR=127.0.0.1:8088` to keep it local.

The vulnerability catalogue is in [`agents/VULNERABILITIES.md`](agents/VULNERABILITIES.md) (it also lists the seed accounts).

## What you need

- [Docker](https://docs.docker.com/get-docker/) (Docker Desktop on Windows). Nothing else: Go and Node are **not** required, the app is built inside Docker.
- Linux: `make`. Windows: PowerShell (no `make` needed).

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

## Common tasks

| Task | Linux | Windows |
|---|---|---|
| Start database only | `make db` | `.\scripts\lab.ps1 db` |
| Reset to seed data | `./itsm-lab --reset` | `.\scripts\lab.ps1 reset` |
| Stop database | `docker compose down` | `docker compose down` |

The database is in-memory (tmpfs), so data is also lost when the container restarts.

## Configuration (environment variables)

| Variable | Default |
|---|---|
| `ADDR` | `0.0.0.0:8088` |
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5432/itsm?sslmode=disable` |
| `JWT_SECRET` | `secret` |
| `UPLOAD_DIR` | `./uploads` |

Set them with `export ADDR=...` (Linux) or `$env:ADDR = "..."` (PowerShell).

## Good to know

- Roles: user, agent, admin.
- Password-reset "emails" are printed to the server console as `[mailer]` lines.
- The admin ping tool uses the OS shell: `sh` on Linux, `cmd` on Windows, so command-injection payloads differ (`; id` vs `& whoami`).
- API contract: [`agents/API_CONTRACT.md`](agents/API_CONTRACT.md).
