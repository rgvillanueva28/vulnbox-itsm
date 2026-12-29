# AGENTS.md

Guidance for AI coding agents (Claude Code, opencode, Codex, etc.) working in this repository.

## What this is

An **intentionally vulnerable** IT service-management portal (tickets, attachments, REST API) used as a local lab for practising web/API security testing. Listens on all interfaces (`0.0.0.0:8088`) by default so it can be deployed on a public **test environment**; never run it anywhere that holds real data or credentials. The flaws are deliberate and catalogued in `agents/VULNERABILITIES.md` (33 numbered items with location, exploit hint and fix). Don't "fix" them unless asked; when adding or changing behaviour, keep `agents/VULNERABILITIES.md` accurate. `agents/API_CONTRACT.md` is the UI↔backend contract (including the role-based scoping rules in "Revision 2"); update it when endpoints change.

## Commands

Go and Node are not required locally; the binary is built in Docker.

- `make build` — multi-stage Docker build (Node builds the UI, Go embeds it) and writes `./itsm-lab` to the repo root.
- `make db` — start Postgres 16 via docker compose (tmpfs, data is lost on restart; port 127.0.0.1:5432).
- `make run` — `db` + `./itsm-lab` on http://0.0.0.0:8088 (set `ADDR=127.0.0.1:8088` to restrict to localhost).
- `./itsm-lab --reset` — drop/recreate schema, reseed, wipe uploads, then exit.
- UI only (needs local Node): `cd web && npm install && npm run dev` (Vite), `npm run build` (runs `tsc --noEmit` then `vite build`). The Go binary embeds `web/dist`, so rebuild the binary to ship UI changes.

Env vars: `ADDR`, `DATABASE_URL`, `JWT_SECRET` (default `secret`), `UPLOAD_DIR`. There are no tests or linters configured.

`DATABASE_URL` defaults to PostgreSQL. A value starting with `sqlite:` or `sqlite://` selects the pure-Go SQLite backend instead (e.g. `DATABASE_URL=sqlite:./itsm.db` or `sqlite::memory:`), which needs no `db` container; `db.go` holds the SQLite schema and `tickets.go` uses `LIKE` instead of Postgres `ILIKE` there.

## Architecture

- **Backend**: flat `package main` in the repo root using chi + `database/sql` (pgx stdlib by default, modernc.org/sqlite when selected via `DATABASE_URL`), no ORM. `main.go` wires all routes under `/api/v1`; public routes (auth, `/redirect`) sit outside the `authMW` group. Files are split by domain: `auth.go` (login/register/reset, JWT, middleware), `tickets.go`, `users.go`, `files.go` (attachments, SSRF fetch, legacy `/files`), `db.go` (schema + seed; `seed()` drops and recreates all tables), `util.go` (JSON helpers, CORS/log middleware).
- **Role model**: user / agent / admin, with scoping enforced per handler (e.g. a `canAccess` check for tickets). The vulnerabilities are the gaps in that model, so a missing scope check is often intentional; consult `agents/VULNERABILITIES.md` before treating one as a bug.
- **Frontend**: `web/` is a Vite + React 19 + TypeScript + Tailwind 4 + shadcn/Radix SPA with react-router. `src/lib/api.ts` is the API client, `src/lib/session.ts` holds auth state, `src/pages/*` are routes (including `AdminPage` and `DebugPage` for admin-only features). It is compiled to `web/dist` and served by the Go binary via `//go:embed all:web/dist`; unknown non-`/api/` paths fall through to the static file server.
- The UI uses `BrowserRouter` (clean paths, no `/#/`); Go serves `index.html` for unknown non-`/api/` paths. Alerts go through `src/lib/toast.ts` + `components/Toaster.tsx`.
- `web/dist/.gitkeep` must exist so the embed compiles before the UI is built.
- Password-reset codes are not returned by the API; they are printed to the server log as `[mailer]` lines.
- Seed accounts are `admin`, `agent` and `alice`; their random passwords are printed to the server log by `seed()` (see `agents/VULNERABILITIES.md`).

## Cost-aware delegation

Use a low-cost model for work that does not need deep reasoning. Keep the expensive model for thinking.

**Delegate (cheap):** renames, boilerplate/scaffolding, formatting, simple unit tests, small mechanical refactors, doc/comment edits, repetitive edits across files, simple lookups.

**Keep for yourself:** architecture/design, debugging unclear failures, security analysis, ambiguous requirements, reviewing delegated output.

**How to delegate**
1. If your tool supports subagents, use the `cheap-coder` agent (defined in `.claude/agents/` and `.opencode/agent/`).
2. Otherwise run: `scripts/cheap-agent.sh "<precise task, with file paths and acceptance criteria>"`
3. **Workers must not touch the intentional vulnerabilities.** Do not fix, patch, or "clean up" the intentional vulnerabilities catalogued in `agents/VULNERABILITIES.md` (missing scope checks, weak JWT secret, SSRF fetch, etc.). If a task would touch one, stop and report it instead.
4. Give the worker a tightly scoped task. Always review its diff before finishing.
