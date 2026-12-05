# DONxDEV FiveM Web Management

A framework-adapter-based FiveM management starter for Pterodactyl deployments.

## Stack
- Web: React + Vite
- API: Node.js 20+, Express, MySQL (`mysql2`)
- Auth: local email/password + Discord OAuth2, JWT in HttpOnly cookie
- Game bridge: FiveM Lua resource using authenticated HTTPS requests
- Framework support: Qbox, QBCore, ESX, Standalone

## Architecture
`Browser -> HTTPS reverse proxy -> Express API -> MySQL`
`FiveM resource -> HTTPS API -> MySQL`
The API reads public FiveM status from `info.json` and `players.json` endpoints.
Whitelist enforcement is opt-in: link the player's Discord account, approve their website application,
then set `ENFORCE_WHITELIST=1` in the API environment. Test with a private server first.

## Important deployment notes
1. Use a domain and HTTPS reverse proxy (Caddy/Nginx/Cloudflare Tunnel).
2. Run the API in a separate Pterodactyl application container or on a VPS. Do not put the API secret in frontend code.
3. Create a MySQL database and import `database/schema.sql`.
4. Copy `api/.env.example` to `api/.env`; set long random secrets.
5. Register a Discord OAuth application. Set its redirect URL to `https://YOUR_API_DOMAIN/auth/discord/callback`.
6. Put `fivem/donxdev_bridge` in the FiveM resources folder, configure its convars, and `ensure donxdev_bridge`.
7. Build/deploy `web` with `VITE_API_BASE_URL=https://YOUR_API_DOMAIN`.
8. Create the first admin using `npm run create-admin` in the API folder.
9. Configure `serverPublicBaseUrl` to the public FiveM endpoint, e.g. `http://HOST:30120`. Protect the server with firewall rules; do not expose the management API port publicly without HTTPS.

## Install
### API
```bash
cd api
npm install
cp .env.example .env
npm run create-admin
npm start
```

### Web
```bash
cd web
npm install
npm run dev
```

## Security and production checklist
- Put API behind HTTPS; use secure cookies in production.
- Keep `BRIDGE_API_KEY`, JWT secret, Discord secret and DB password private.
- Restrict CORS to your exact website origin.
- Set firewall rules; only expose required FiveM ports.
- Back up MySQL and rotate bridge keys if leaked.
- Use a proper SMTP provider before enabling email verification/password reset.
- Add rate limiting/WAF and monitoring before public launch.
- Configure Discord OAuth redirect and bot permissions carefully.
- This starter includes core flows, not a substitute for a security review or load test.
