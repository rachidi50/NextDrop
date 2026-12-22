# NextDrop

**Scan it. Request it. Hear it.** Guests scan a QR code, request songs and tip the DJ from their phone. The DJ controls the queue live; NextDrop earns a subscription and a commission on tips.

> **All payments are simulated.** No money moves. See [docs/PAYMENTS.md](docs/PAYMENTS.md) for what real payments need.

## Run it

Requires Node 20.12 or newer. No database, account or API key is needed.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. The first start downloads a local MongoDB and fills it with fictional data, so give it a minute. If the first page loads before the API is ready, reload it.

| Where | What |
|---|---|
| `/demo` | One-click entry as guest, DJ (Starter, Pro, Elite) or administrator |
| `/event/demo-live` | Guest page. Scan the QR code on `/demo` with a phone on the same Wi-Fi |
| `/app/live` | DJ live session. Shortcuts: arrows to move, `A` accept, `P` play, `Space` played |
| `/screen/demo-live` | Full-screen QR code for the venue |
| `/admin` | Platform administration |
| `/start` | First screen of the installed app: guests scan a QR code or type an event code, DJs sign in |
| `/demo/outbox` | Emails the app would have sent to the demo accounts or to you |

Demo accounts: `pro@`, `starter@`, `elite@` and `admin@demo.nextdrop.dj`, password `demo-nextdrop`. Signing in as administrator with a password also asks for a 6-digit code, found in `/demo/outbox`; the one-click entry on `/demo` does not. Promo codes: `DROP50`, `ELITE40`.

## The app

NextDrop is one installable web app for DJs and guests. On Android the browser offers **Install the app**; on iPhone, Safari's Share menu has **Add to Home Screen**. The installed app opens on `/start`, has shortcuts to scan a QR code and to the live session, and shows a clear page when there is no network. Only the app's own files are kept on the phone: songs, queues, money and accounts always come from the server. Guests can still use the event page in any browser without installing anything.

## Plans

| | Starter | Pro (recommended) | Elite |
|---|---|---|---|
| Per month | 49 DH | 99 DH | 199 DH |
| Commission on tips | 15 % | 8 % | 3 % |
| DJ keeps from a 100 DH tip | 85 DH | 92 DH | 97 DH |

Trial: 30 days, Pro features, 8 %, no card. After it ends, the DJ needs a plan to create or start events, but earnings and withdrawals stay open.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Database, API (4000) and web app (5173). Uses `MONGODB_URI` from `.env` when it is set |
| `npm run dev:local` | The same with the local database, whatever `.env` says. Works offline |
| `zsh scripts/save-db-password.sh` | Puts a new database password in `.env` and tests the connection |
| `npm test` | Server and client tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build, including static public pages |
| `npm start` | Serve the production build (needs the settings in `.env.example`) |
| `npm run seed` | **Erases** the configured database, then loads the demo data |

## Layout

`client/` React app, `server/` API and realtime, `docs/`:

- [ARCHITECTURE.md](docs/ARCHITECTURE.md): how it fits together, money rules, security
- [API.md](docs/API.md): HTTP routes and socket events
- [PAYMENTS.md](docs/PAYMENTS.md): connecting a real provider
- [LEGAL.md](docs/LEGAL.md): points a professional must verify before launch
- [DEPLOYMENT.md](docs/DEPLOYMENT.md): going online
- [PROGRESS.md](PROGRESS.md): done, remaining, limits
