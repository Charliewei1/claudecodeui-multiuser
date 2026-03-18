# Cloudflare Access UI-Only Multiuser

This document captures the current self-hosted multiuser behavior added for this fork. Keep it updated if auth, path visibility, or deployment assumptions change.

## Scope

- This is a UI-only multiuser layer.
- Cloudflare Access is the only real identity boundary in `AUTH_MODE=cloudflare-access`.
- Backend process isolation is intentionally out of scope for v1.
- Shell and agent execution can still be pointed at paths outside the normal UI flow if a user bypasses the frontend.

## Auth Modes

### `AUTH_MODE=local`

- Preserves the original single-user username/password flow.
- `/api/auth/login`, `/api/auth/register`, and JWT-based WebSocket/EventSource auth keep working.
- Existing onboarding remains unchanged.

### `AUTH_MODE=cloudflare-access`

- Local login and registration are disabled.
- Requests are authenticated from:
  - `CF-Access-Jwt-Assertion` header
  - or `CF_Authorization` cookie
- Token verification uses Cloudflare Access JWKS through `jose`.
- Required env vars:
  - `CLOUDFLARE_ACCESS_TEAM_DOMAIN`
  - `CLOUDFLARE_ACCESS_AUD`
- If the request is missing a valid Cloudflare identity, the UI shows an access-required screen instead of login/setup forms.

## Persistence Model

The application is still fundamentally single-user internally. The Cloudflare mode layers external identities on top of one shared internal service account.

### Internal service user

- Stored in the existing `users` table.
- Used for shared onboarding state, shared Git config, shared credentials, and existing server code paths.
- If a normal local user already exists when Cloudflare mode is enabled, that first user is adopted as the shared service account.
- If the database is empty, a synthetic `cloudflare-service` user is created automatically on first successful Cloudflare-authenticated request.

### External identities

Stored in `external_identities` with:

- `provider`
- `email`
- `slug`
- `is_admin`
- `first_seen_at`
- `last_seen_at`

Rules:

- The first successfully seen Cloudflare Access user becomes admin.
- No admin management UI exists in v1.
- Slugs are derived from the email local-part, normalized to lowercase path-safe text.
- If two users would collide on the same slug, the later one gets a numeric suffix.

## Path Visibility Rules

Visibility checks are only applied relative to `WORKSPACES_ROOT` (defaults to the current user's home directory).

Definitions:

- `~/slug/` is private to that user.
- `~/*/slug/` is private to that user.
- `~/slug-public/` is visible to everyone, but only the owner may create/write there.
- `~/*/slug-public/` is visible to everyone, but only the owner may create/write there.
- Paths without a known-user marker segment are treated as shared.

Current limitation:

- Known user markers come from `external_identities`.
- If a user has never authenticated yet, their slug is unknown, so a future `slug/` path is still treated as shared until that user logs in once.

## Filtered Surfaces

In Cloudflare mode, normal UI-backed APIs are filtered:

- project discovery and refresh
- session listing and message fetch
- file tree, file read/write, upload, rename, delete
- conversation search
- filesystem browse suggestions
- workspace creation and folder creation
- project update WebSocket payloads

Non-admin users also have shared settings tabs hidden in the UI. They only see:

- `appearance`
- `tasks`

Admin users still see all settings tabs.

The active Cloudflare identity is shown in the sidebar footer:

- email
- slug
- admin marker when applicable

## Explicit Non-Goals

The following are intentionally not hardened in v1:

- shell WebSocket `projectPath`
- agent API `projectPath`
- arbitrary backend path execution outside normal UI flows

This is accepted for this deployment because Cloudflare Access is the real perimeter and the goal is to hide unrelated projects in the normal team UI, not to build strict multi-tenant isolation.

## Manual Bring-Up

Use this path for first install, debugging, Mac mini, WSL, or direct Linux access before the system is moved behind a persistent tunnel/service setup.

### Prerequisites

- Node.js 22+
- npm
- build tools for `node-pty`
  - Debian/Ubuntu: `build-essential python3 make g++`
- the agent CLIs you actually want to use on that machine

### Clone and install

```bash
git clone <repo-url>
cd claudecodeui-multiuser
npm install
cp .env.example .env
```

### First manual run

For normal local bring-up:

```bash
AUTH_MODE=local npm run build
AUTH_MODE=local npm run server
```

For Cloudflare-only bring-up, only do this after the host is reachable through the protected Cloudflare hostname:

```bash
AUTH_MODE=cloudflare-access \
CLOUDFLARE_ACCESS_TEAM_DOMAIN=your-team \
CLOUDFLARE_ACCESS_AUD=your-audience \
npm run build

AUTH_MODE=cloudflare-access \
CLOUDFLARE_ACCESS_TEAM_DOMAIN=your-team \
CLOUDFLARE_ACCESS_AUD=your-audience \
npm run server
```

Validation:

- `AUTH_MODE=local` should preserve the old setup/login flow.
- `AUTH_MODE=cloudflare-access` should work only through the protected hostname.
- Accessing the app directly over an unprotected localhost/LAN URL should show the Cloudflare access-required screen.

## Production Linux Deployment

Target assumption: Debian/Ubuntu-style Linux with `systemd`, Cloudflare Tunnel, and a persistent `.env`.

### Recommended layout

- clone the repo into a stable path such as `/opt/claudecodeui-multiuser`
- keep `.env` in the repo root
- run the app bound to localhost only
- expose it exclusively through Cloudflare Tunnel
- protect the public hostname with Cloudflare Access

### Suggested `.env`

```bash
SERVER_PORT=3001
HOST=127.0.0.1
WORKSPACES_ROOT=/home/cloudcli
AUTH_MODE=cloudflare-access
CLOUDFLARE_ACCESS_TEAM_DOMAIN=your-team
CLOUDFLARE_ACCESS_AUD=your-audience
```

### Install steps

```bash
sudo apt update
sudo apt install -y git build-essential python3 make g++
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

git clone <repo-url> /opt/claudecodeui-multiuser
cd /opt/claudecodeui-multiuser
npm install
cp .env.example .env
npm run build
```

### Example `systemd` unit

`/etc/systemd/system/claudecodeui.service`

```ini
[Unit]
Description=CloudCLI UI
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/claudecodeui-multiuser
EnvironmentFile=/opt/claudecodeui-multiuser/.env
ExecStart=/usr/bin/npm run server
Restart=always
RestartSec=5
User=cloudcli
Group=cloudcli

[Install]
WantedBy=multi-user.target
```

Enable it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now claudecodeui.service
sudo systemctl status claudecodeui.service
```

### `cloudflared`

- Run `cloudflared` as a persistent service or package-managed daemon.
- Point the public hostname at `http://127.0.0.1:3001`.
- Enforce Cloudflare Access on that public hostname.

Example ingress:

```yaml
ingress:
  - hostname: cloudcli.example.com
    service: http://127.0.0.1:3001
  - service: http_status:404
```

After deployment, the first Cloudflare-authenticated user becomes the UI admin.

## Rollback

If Cloudflare mode needs to be disabled:

1. Set `AUTH_MODE=local` in `.env`.
2. Restart the application service.
3. The original local auth flow should become active again.

Note that a synthetic `cloudflare-service` user may still exist in the database. Local setup gating ignores that synthetic user, so rollback still works.

## Verification Checklist

Automated:

- `npm run typecheck`
- `npm run build`
- `npm run lint`

Manual:

- First Cloudflare user becomes admin.
- Second Cloudflare user is non-admin.
- Non-admin users only see `appearance` and `tasks` in settings.
- `taro` cannot see `hanako` private paths in normal project/file browse flows.
- `taro` can still see `hanako-public`.
- Project refresh over WebSocket does not leak hidden projects in the payload.

## Files Touched By The Feature

- `server/middleware/auth.js`
- `server/routes/auth.js`
- `server/database/init.sql`
- `server/database/db.js`
- `server/utils/cloudflare-auth.js`
- `server/utils/path-visibility.js`
- `server/utils/visibility-context.js`
- `server/index.js`
- `server/projects.js`
- `server/routes/projects.js`
- `src/components/auth/context/AuthContext.tsx`
- `src/components/auth/view/ProtectedRoute.tsx`
- `src/components/auth/view/CloudflareAccessRequiredScreen.tsx`
- `src/utils/api.js`
- `src/components/project-creation-wizard/data/workspaceApi.ts`
- `src/contexts/WebSocketContext.tsx`
- `src/components/shell/utils/socket.ts`
- `src/components/settings/view/Settings.tsx`
- `src/components/settings/view/SettingsSidebar.tsx`
- `src/components/sidebar/view/subcomponents/SidebarFooter.tsx`
