# Deployment

Nothing has been deployed. Do not accept real users' money before working through [LEGAL.md](LEGAL.md) and [PAYMENTS.md](PAYMENTS.md).

## You need

- A host that runs a long-lived Node process with WebSockets (not static or serverless hosting).
- MongoDB as a replica set, because money movements use transactions. Atlas works.
- HTTPS and a domain. Cookies are `Secure` in production.
- An SMTP address (`SMTP_URL`). The server refuses to start without it outside demo mode: confirmations, reset links and the administrator's sign-in code are sent by email. Cloudinary, or a persistent disk for `server/uploads`.

## Settings

Copy `.env.example`. Required in production: `NODE_ENV=production`, `MONGODB_URI`, `PUBLIC_APP_URL`, and three different secrets, each made with:

```bash
openssl rand -hex 32
```

Back up `ENCRYPTION_KEY` safely: without it, saved bank details cannot be read. Never commit `.env`.

`PUBLIC_APP_URL` must be set **when building** as well, because it goes into the sitemap and canonical links.

## Build and start

```bash
npm ci
```

```bash
npm run build
```

```bash
npm start
```

Create the first administrator once, with `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters) set in the environment:

```bash
npm run create-admin -w server
```

Never run `npm run seed` against a production database: it erases it.

## A temporary public demo from your computer

No account, card or server needed. It uses a free Cloudflare quick tunnel and a separate local database with fictional data, never the database in `.env`.

```bash
brew install cloudflared
npm run share
```

The command prints a public address. Keep the window open and the computer awake and online: Ctrl+C, sleep or a closed lid takes the demo offline. The address and the data change at every start. Cloudflare limits quick tunnels to 200 requests at the same time and offers no uptime guarantee, so use this for tests, not for a real event.

Anyone with the address can open the demo admin area, so share it only with people you choose.

## A public demo on Render

`render.yaml` describes the whole setup: free plan, Frankfurt, demo mode, generated secrets. Prices and limits were checked on render.com on 16 December 2026.

1. In Atlas, change the database password if it was ever shared. Copy the connection address and end it with `/nextdrop_demo`, so the demo has its own database.
2. Create a Render account and open `https://render.com/deploy?repo=https://github.com/rachidi50/NextDrop`.
3. Paste the address when Render asks for `MONGODB_URI`, then create the service. The first start loads the demo data.
4. Open `/api/health` on the new address. `ip` must be your own public address. If it is not, raise `TRUST_PROXY` by one in Render and deploy again, otherwise all visitors share one rate limit.
5. Set `PUBLIC_APP_URL` to the new address and deploy again, so shared links show the right picture and address.

Pushing code does not change the public site: use **Manual Deploy** in Render.

Render asked for a bank card before creating the service, even on the free plan (seen on 16 December 2026, both with `render.yaml` and with the normal form). It says it places a temporary $1 authorization, not a charge.

Limits of the free plan: it sleeps after 15 minutes without visitors and takes about a minute to wake, uploaded images are lost at every restart (use Cloudinary), and it cannot send email through ports 25, 465 and 587 (use a provider that offers port 2525). Before a real event, switch `plan` to `0.5c-512mb` ($7 a month), which stays awake. The server used about 210 MB of memory with the demo data.

## Demo mode in production

With only the demo payment adapter, production starts only with `ALLOW_DEMO_IN_PRODUCTION=true`. Adding `DEMO_MODE=true` also opens one-click sign-in **including administrator**, and lets anyone reset the data. Use it only with fictional data in a separate database.

## Checklist

- [ ] `/api/health` answers `"ok":true`
- [ ] One proxy in front of the app (`TRUST_PROXY` is 1 by default; `/api/health` must show your own IP address)
- [ ] WebSockets pass through the proxy
- [ ] Automatic database backups, and a restore you have tested
- [ ] A printed QR code scanned in the real venue
- [ ] Sitemap submitted to Google Search Console

## Scaling

Run **one** instance. Rate limits, guest presence and socket rooms live in memory; several instances need Redis (Socket.io adapter and rate-limit store) and background jobs running on one of them only.
