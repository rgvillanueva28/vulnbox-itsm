# ITSM Vuln Lab — Production Deployment Instructions

> **Security warning:** This binary is an **intentionally vulnerable** IT service-management lab application designed for security testing in isolated environments. Do not expose it to production networks, the public internet, or use real data or credentials with it. The deployment controls below reduce operational risk but do **not** fix the application's deliberate vulnerabilities. Only deploy a remediated version in real production.

## Requirements

- The `itsm-lab` executable (`itsm-lab.exe` on Windows).
- One of:
  - **PostgreSQL 16** (default and recommended), or
  - a local **SQLite** database file for a single-instance deployment.
- A reverse proxy with TLS (for example nginx) if the service is accessed over a network.
- A dedicated unprivileged user account to run the service.

The executable embeds its web interface and is statically linked; no runtime libraries or separate UI files are required.

## Quick start

The application reads its configuration from environment variables and listens on `0.0.0.0:8088` by default.

Linux/macOS:

```bash
export ADDR=127.0.0.1:8088
export DATABASE_URL="postgres://itsm_app:CHANGE_ME@127.0.0.1:5432/itsm?sslmode=require"
export JWT_SECRET="CHANGE_ME_TO_A_LONG_RANDOM_VALUE"
export UPLOAD_DIR="/var/lib/itsm-lab/uploads"
./itsm-lab
```

Windows PowerShell:

```powershell
$env:ADDR = "127.0.0.1:8088"
$env:DATABASE_URL = "postgres://itsm_app:CHANGE_ME@127.0.0.1:5432/itsm?sslmode=require"
$env:JWT_SECRET = "CHANGE_ME_TO_A_LONG_RANDOM_VALUE"
$env:UPLOAD_DIR = "C:\ProgramData\itsm-lab\uploads"
.\itsm-lab.exe
```

Open `http://127.0.0.1:8088` through a local tunnel or reverse proxy.

On first start the application creates the database schema and seed data automatically.

### Default seed accounts

A fresh or reset database contains these accounts:

| Username | Password | Role |
|---|---|---|
| `admin` | `admin123` | admin |
| `agent` | `agent123` | agent |
| `dave` | `agent456` | agent |
| `alice` | `password1` | user |
| `bob` | `password2` | user |
| `carol` | `welcome1` | user |

These are well-known lab credentials. Never expose an instance where they are still usable.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `ADDR` | `0.0.0.0:8088` | Listen address. Use `127.0.0.1:8088` behind a reverse proxy. |
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5432/itsm?sslmode=disable` | PostgreSQL connection URL, or a SQLite path/URL (see below). |
| `JWT_SECRET` | `secret` | Signing secret for session tokens. Set a long random value. |
| `UPLOAD_DIR` | `./uploads` | Directory for uploaded attachments. Must be writable and persistent. |
| `AD_ENABLED` | `false` | Enable Active Directory/LDAP authentication (`true`, `1`, or `yes`). |
| `AD_URL` | empty | LDAP URL when AD is enabled, e.g. `ldaps://dc.example.com:636`. |
| `AD_BASE_DN` | empty | Directory base DN, e.g. `DC=example,DC=com`. |
| `AD_BIND_DN` | empty | Service-account bind DN. |
| `AD_BIND_PASSWORD` | empty | Service-account password. |
| `AD_USER_FILTER` | `(sAMAccountName=%s)` | LDAP user search filter; `%s` is replaced with the escaped username. |
| `AD_AGENT_GROUP` | `Account Operators` | AD group CN or full DN mapped to role `agent`. |
| `AD_ADMIN_GROUP` | `Domain Admins` | AD group CN or full DN mapped to role `admin`. |

When `AD_ENABLED=true`, `AD_URL`, `AD_BASE_DN`, `AD_BIND_DN`, and `AD_BIND_PASSWORD` are required; the process refuses to start if any are missing. In AD mode, local login is replaced by LDAP authentication and self-service registration/password reset are disabled. On each AD login the local role is synced from group membership: `AD_ADMIN_GROUP` (default `Domain Admins`) → `admin`, `AD_AGENT_GROUP` (default `Account Operators`) → `agent`, otherwise `user` (admin takes precedence).

SQLite selection:

- `sqlite:/path/to/itsm.db` or `sqlite:///path/to/itsm.db`
- `sqlite3:/path/to/itsm.db` and `sqlite3://...` are aliases
- `sqlite::memory:` is for temporary testing only and loses all data on exit

Generate a strong `JWT_SECRET`:

```bash
openssl rand -base64 48
```

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object 'System.Byte[]' 48
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

Store configuration in a root/service-owned environment file (`chmod 600`), a service manager, or a secret store. Do not put secrets in shell history or process arguments.

## Database setup

### PostgreSQL (recommended)

Create a dedicated database and least-privilege user:

```sql
CREATE ROLE itsm_app LOGIN PASSWORD 'use-a-strong-unique-password';
CREATE DATABASE itsm OWNER itsm_app;
```

Use a strong unique password, require TLS (`sslmode=require` or `verify-full`), and keep the database port reachable only from the application host.

Back up regularly and test restores:

```bash
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="itsm-$(date +%F).dump"
```

### SQLite

```bash
export DATABASE_URL="sqlite:/var/lib/itsm-lab/itsm.db"
```

- Run only **one** application process against a given database file.
- Store the database on a local persistent disk owned by the service user (`0700` for the directory, `0600` for the file).
- Back up while writes are paused or with:

```bash
sqlite3 /var/lib/itsm-lab/itsm.db ".backup '/backups/itsm-$(date +%F).db'"
```

### Initialization and reset

- The schema and seed data are created automatically when the database has no `users` table.
- `itsm-lab --reset` (or `itsm-lab.exe --reset`) **destroys all database data and the upload directory**, then recreates the seed data. Never run it against data you want to keep.

## Run as a service (Linux/systemd)

Create a dedicated user and directories:

```bash
sudo useradd --system --home /opt/itsm-lab --shell /usr/sbin/nologin itsmlab
sudo mkdir -p /opt/itsm-lab /var/lib/itsm-lab/uploads /etc/itsm-lab
sudo cp itsm-lab /opt/itsm-lab/
sudo chown -R itsmlab:itsmlab /opt/itsm-lab /var/lib/itsm-lab
sudo chmod 750 /opt/itsm-lab /var/lib/itsm-lab /var/lib/itsm-lab/uploads
```

Create `/etc/itsm-lab/itsm.env` (owned by `root`, mode `0600`):

```dotenv
ADDR=127.0.0.1:8088
DATABASE_URL=postgres://itsm_app:CHANGE_ME@db.internal:5432/itsm?sslmode=verify-full
JWT_SECRET=CHANGE_ME_TO_A_LONG_RANDOM_VALUE
UPLOAD_DIR=/var/lib/itsm-lab/uploads
```

Create `/etc/systemd/system/itsm-lab.service`:

```ini
[Unit]
Description=ITSM Vuln Lab
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=itsmlab
Group=itsmlab
WorkingDirectory=/opt/itsm-lab
EnvironmentFile=/etc/itsm-lab/itsm.env
ExecStart=/opt/itsm-lab/itsm-lab
Restart=on-failure
RestartSec=5

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
ReadWritePaths=/var/lib/itsm-lab
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo chmod 600 /etc/itsm-lab/itsm.env
sudo systemctl daemon-reload
sudo systemctl enable --now itsm-lab
sudo systemctl status itsm-lab
```

### Windows

Run `itsm-lab.exe` under a dedicated low-privilege account using a service wrapper, with the environment variables from the Configuration section set for that service. Restrict inbound firewall rules so only the reverse proxy can reach the application port, and store uploads under a persistent directory such as `C:\ProgramData\itsm-lab\uploads`.

## Reverse proxy and TLS

Bind the application to loopback (`ADDR=127.0.0.1:8088`) and terminate TLS at a reverse proxy.

### nginx

Example nginx configuration:

```nginx
server {
    listen 443 ssl http2;
    server_name itsm.example.com;

    ssl_certificate     /etc/ssl/certs/itsm.example.com.crt;
    ssl_certificate_key /etc/ssl/private/itsm.example.com.key;

    client_max_body_size 25m;

    # Do not expose diagnostics through the public proxy.
    location ^~ /debug/ {
        return 404;
    }

    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }
}

server {
    listen 80;
    server_name itsm.example.com;
    return 301 https://$host$request_uri;
}
```

Restrict access further with a VPN, IP allow-list, or authenticated proxy when running the lab on an internal test network.

### IIS (Windows)

IIS can publish the application over HTTPS using **Application Request Routing (ARR)** and **URL Rewrite**. Both modules are optional IIS extensions and must be installed on the server:

- IIS role with **Web Server (IIS)**
- **URL Rewrite Module 2**
- **Application Request Routing (ARR) 3**

1. Keep the application bound to loopback and run it under a dedicated low-privilege account:

   ```dotenv
   ADDR=127.0.0.1:8088
   DATABASE_URL=postgres://itsm_app:CHANGE_ME@db.internal:5432/itsm?sslmode=verify-full
   JWT_SECRET=CHANGE_ME_TO_A_LONG_RANDOM_VALUE
   UPLOAD_DIR=C:\ProgramData\itsm-lab\uploads
   ```

2. Enable ARR as a reverse proxy on the server. From an elevated Command Prompt:

   ```bat
   %windir%\system32\inetsrv\appcmd.exe set config -section:system.webServer/proxy /enabled:"True" /commit:apphost
   ```

   Alternatively, in IIS Manager open the server node, select **Application Request Routing Cache → Server Proxy Settings**, check **Enable proxy**, and click **Apply**.

3. Create a dedicated IIS site (for example `itsm.example.com`) with a physical path such as `C:\inetpub\itsm-proxy`. Add an HTTPS binding on port 443 using a certificate installed in the Local Computer personal certificate store. Add an HTTP binding on port 80 only if you want IIS to redirect HTTP to HTTPS.

4. Place this `web.config` in the site's physical path (`C:\inetpub\itsm-proxy\web.config`):

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <configuration>
     <system.webServer>
       <rewrite>
         <rules>
           <rule name="RedirectToHTTPS" stopProcessing="true">
             <match url="(.*)" />
             <conditions>
               <add input="{HTTPS}" pattern="off" ignoreCase="true" />
             </conditions>
             <action type="Redirect" url="https://{HTTP_HOST}/{R:1}" redirectType="Permanent" />
           </rule>
           <rule name="BlockDiagnostics" stopProcessing="true">
             <match url="^(debug|api/v1/debug)/.*" />
             <action type="CustomResponse" statusCode="404" statusReason="Not Found" statusDescription="Not Found" />
           </rule>
           <rule name="ReverseProxyToITSM" stopProcessing="true">
             <match url="(.*)" />
             <action type="Rewrite" url="http://127.0.0.1:8088/{R:1}" />
           </rule>
         </rules>
       </rewrite>
       <security>
         <requestFiltering>
           <!-- 25 MB upload limit -->
           <requestLimits maxAllowedContentLength="26214400" />
         </requestFiltering>
       </security>
     </system.webServer>
   </configuration>
   ```

   The `BlockDiagnostics` rule prevents public access to `/debug/pprof/*`, `/debug/config`, and `/api/v1/debug/config`. Keep the application's upload limits aligned with the IIS request limit.

5. Ensure Windows Firewall allows inbound HTTPS (443) to IIS, but does not allow inbound access to port `8088` from untrusted networks; the application should be reachable only through IIS on loopback.

6. Verify from the server:

   ```powershell
   curl.exe -fsS http://127.0.0.1:8088/api/v1/auth/config
   curl.exe -fsS https://itsm.example.com/api/v1/auth/config
   ```

Both requests should return HTTP 200 with the authentication feature flags. If the proxy returns 502, check that the application service is running, listening on `127.0.0.1:8088`, and that ARR proxy is enabled.

Restrict access further with a VPN, IP allow-list, or authenticated proxy when running the lab on an internal test network.

## Operations and security checklist

- [ ] Keep the service on a private network; never expose it directly to the internet.
- [ ] Replace all default seed credentials; remember that `--reset` restores them.
- [ ] Set a strong, unique `JWT_SECRET` stored in a protected environment file or secret store.
- [ ] Use a dedicated least-privilege database user, strong password, TLS, and private network access.
- [ ] Set `ADDR=127.0.0.1:8088` and publish the service only through an HTTPS reverse proxy.
- [ ] Block `/debug/pprof/*`, `/debug/config`, and unused diagnostic endpoints at the proxy.
- [ ] Store `UPLOAD_DIR` on persistent storage owned by the service user; back it up and monitor disk usage.
- [ ] Back up the database regularly and verify restores.
- [ ] Restrict outbound network access from the host/container to the database and required LDAP servers.
- [ ] Control access to logs: the application logs login request bodies and `[mailer]` password-reset codes.
- [ ] Apply CPU, memory, disk, request-size, and timeout limits at the platform/proxy layer.
- [ ] Verify health after startup:

```bash
curl -fsS http://127.0.0.1:8088/api/v1/auth/config
```

The endpoint should return HTTP 200 with JSON describing authentication feature flags.
