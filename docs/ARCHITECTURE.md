# Architecture

```
Guest phone ─┐
DJ console  ─┼─ HTTPS + Socket.io ─ Express API ─ MongoDB (replica set)
Admin       ─┘                          │
                                        ├─ Payment provider (interface; demo, YouCan Pay for subscriptions)
                                        ├─ Music search (Deezer, offline catalogue as fallback)
                                        └─ Email, image storage (optional)
```

In production one Node process serves the API, the sockets and the built web app.

## Where things are

| Path | Role |
|---|---|
| `server/src/routes/index.ts` | Every route and its guard |
| `server/src/controllers/` | Validation (zod) and responses |
| `server/src/services/` | Business rules: `commission`, `queue`, `transactions`, `ledger`, `payouts`, `subscriptions` |
| `server/src/models/` | Mongoose schemas |
| `server/src/realtime/socket.ts` | Live updates |
| `client/src/pages/` | `public`, `guest`, `dj`, `admin` |
| `client/src/i18n/` | Each key holds `[French, English, Arabic, Darija]` |
| `client/scripts/prerender.mjs` | Static public pages, sitemap, `llms.txt`, share image |

## Money

- Amounts are integer centimes and commissions are basis points. No floating-point money.
- The browser sends only a tip amount, checked against the allowed range. Price, commission and balances come from the server.
- Each transaction stores its own copy of the plan, rate, commission, fee and net. Changing a plan later never changes past tips.
- A tip counts only after a signed payment notification with the expected amount. Repeated notifications are ignored.
- Every movement is a set of ledger lines that sum to zero, written in one database transaction with the balance. The admin overview compares balances with the ledger.
- Tips become withdrawable after 24 hours (configurable).
- `net = tip - commission - processing fee`. The processing fee is 0 until a provider contract sets it, and the DJ bears it.
- Refunds return the full tip and reverse both shares. If the DJ has already withdrawn the money, their balance can go negative until new tips cover it.

## Queue order

1. Songs marked "up next".
2. Songs with confirmed tips, highest total first, then oldest.
3. Free requests by votes, then oldest.
4. A song the DJ moved by hand keeps its place.

Requests for the same song are merged, even with different spelling.

## Security

- Sessions are signed JWTs in `httpOnly`, `SameSite=Lax` cookies (`Secure` in production). Changing a password ends every other session and its live connection. Removing a team member cuts their access at once. A suspended account can still read its data but cannot change anything.
- Administrators also need a 6-digit code sent by email: valid 10 minutes, 5 tries, used once. A password reset still relies on the mailbox alone, so the administrator's email account needs its own two-step sign-in.
- Changes need a custom request header, which other sites cannot send.
- Roles are checked on the server: guest, team member, DJ owner, administrator. Team members see what each song was tipped, which sets the queue order, but never earnings, withdrawals or notifications; their access stops if the plan no longer includes a team.
- Bank account numbers are encrypted (AES-256-GCM key from `ENCRYPTION_KEY`); screens show the last four digits. Card data is never received.
- Strict content security policy, rate limits, re-encoded image uploads, audit log. Replaced images are deleted once no event uses them.
- Deleting an account erases the person's name, email, phone, images, team and emails, also in the log. Amounts stay, without identity.
- Everything that matters is decided on the server, whatever the browser sends: prices, plans, commissions, balances, roles and tip limits. Amounts are whole centimes and must be positive.
- Repeating a payment, a withdrawal or a promo code does nothing more: tips, subscriptions and withdrawals carry a single-use key, the balance check and the debit are one database write, and each promo code gives each DJ one discount. Payment notifications count only with a valid signature and the amount the server expected.
- Sign-in: 15-minute lock after repeated wrong passwords, rate limits per address, long random reset links that expire, and the same answer whether or not an email has an account. Request bodies are checked field by field, so database operators cannot be smuggled in.
- No secret ever reaches the browser; `.env` files are ignored by Git. The app uses no AI model, so there is nothing to prompt-inject.
- The live connection treats everything a browser sends as hostile: a bad cookie or message is ignored, joins are limited, and in production other websites cannot open it.
- With demo mode off, the `@demo.nextdrop.dj` accounts (public password) cannot sign in, even if they are still in the database.
- In demo mode anyone can enter the demo accounts, including the demo administrator, and the demo inbox only shows the demo accounts' mail and the signed-in visitor's own. Never share a demo link with people you do not trust, and never use it for real accounts.
- The installed app's service worker never stores API answers or pages, only versioned files and the offline page.
- Production refuses to start with missing or short secrets, or with demo mode on unless `ALLOW_DEMO_IN_PRODUCTION=true`.
