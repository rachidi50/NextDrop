# Deployment

Nothing has been deployed. Do not accept real users' money before working through [LEGAL.md](LEGAL.md) and [PAYMENTS.md](PAYMENTS.md).

## You need

- A host that runs a long-lived Node process with WebSockets (not static or serverless hosting).
- MongoDB as a replica set, because money movements use transactions. Atlas works.
- HTTPS and a domain. Cookies are `Secure` in production.
- An SMTP address for confirmation emails. Cloudinary, or a persistent disk for `server/uploads`.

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

## A public demo

With only the demo payment adapter, production starts only with `ALLOW_DEMO_IN_PRODUCTION=true`. Adding `DEMO_MODE=true` also opens one-click sign-in **including administrator**, and lets anyone reset the data. Use it only with fictional data in a separate database.

## Checklist

- [ ] `/api/health` answers `{"ok":true}`
- [ ] One proxy in front of the app (`trust proxy` is 1; change it in `server/src/app.ts` otherwise)
- [ ] WebSockets pass through the proxy
- [ ] Automatic database backups, and a restore you have tested
- [ ] A printed QR code scanned in the real venue
- [ ] Sitemap submitted to Google Search Console

## Scaling

Run **one** instance. Rate limits, guest presence and socket rooms live in memory; several instances need Redis (Socket.io adapter and rate-limit store) and background jobs running on one of them only.
