# API

Base path `/api`, JSON. Amounts are integer **centimes** (100 DH = `10000`). Full list with guards: `server/src/routes/index.ts`.

- Signed-in routes use the `nd_session` cookie. Guests get an anonymous `nd_guest` cookie.
- Every request that changes something needs the header `x-nextdrop: 1`.
- Errors: `{ "error": { "code": "PLAN_UPGRADE", "message": "…", "details": {} } }`. The client translates `code`.

## Public and guest

| Route | Purpose |
|---|---|
| `GET /health`, `/config`, `/plans` | Status, public settings, plans |
| `GET /public/search?q=` | Song search |
| `GET /public/events/:slug` | Event, queue and own requests. Also `/trending`, `/screen` |
| `POST /public/events/:slug/requests` | Free request |
| `POST /public/events/:slug/requests/:id/vote` | Vote |
| `POST /public/events/:slug/tips` | Start a tip; returns the checkout address |
| `GET /public/payments/:id` | Payment status |
| `POST /webhooks/:provider` | Payment notification, authenticated by signature |

## Accounts

`POST /auth/register`, `login`, `logout`, `verify`, `forgot`, `reset`, `resend`, `password`, `locale`. `GET /auth/session` returns the user or `null`; `GET /auth/me` returns 401 for visitors.

## DJ (`/dj`)

Routes marked * are for the account owner, not team members.

| Route | Purpose |
|---|---|
| `GET /live` | Current session |
| `GET, POST /events`, `GET, PATCH, DELETE /events/:id` | Events. Also `POST /events/:id/duplicate`, `start`, `end` |
| `PATCH /events/:id/settings` | Live controls: pause, free requests, minimum tip |
| `POST /events/:id/requests/:rid/action` | Accept, up next, play, played, decline. Also `pin`, `block`, `blacklist` |
| `GET /events/:id/qr.png`, `qr.svg`, `PUT /events/:id/qr` | QR code. Styling: Pro and above |
| `PUT /events/:id/theme` | Guest page theme. Elite |
| `GET /requests`, `/notifications`* | History, notifications |
| `GET /overview`*, `/analytics`*, `/earnings`*, `/transactions`* | Figures |
| `GET /reports.csv`*, `/reports.pdf`* | Exports. Elite |
| `GET, POST /withdrawals`*, `PUT /payout-account`* | Withdrawals |
| `GET, POST /subscription`*, `POST /subscription/quote`*, `/subscription/cancel`* | Plan |
| `GET, POST /team`*, `DELETE /team/:uid`* | Team. Elite |
| `PATCH /profile`*, `/defaults`*, `GET /export`*, `DELETE /account`* | Account |

## Administrator (`/admin`)

`GET /overview`, `/ledger`, `/events`, `/djs`, `/plans`, `/settings`, `/transactions`, `/refunds`, `/withdrawals`, `/promos`, `/logs`, `/reports.csv|pdf`. Changes: `POST /djs/:id/status`, `/djs/:id/trial`, `/transactions/:id/refund`, `/refunds/:id/retry`, `/withdrawals/:id/status`, `/promos`; `PATCH /plans/:code`, `/settings`, `/promos/:id`.

## Demo mode only

`POST /demo/login` with `{"as":"dj|starter|elite|admin"}`, `GET /demo/outbox`, `POST /demo/reset`, and `POST /demo/payments/:id` to finish a simulated payment.

## Sockets

Guests emit `event:join` with the event slug. The server sends `state` (public queue) to guests, `dj:state` and `presence` to the DJ, and personal messages such as `tip:refunded` to one guest.
