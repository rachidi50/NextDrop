# Progress

Updated 15 December 2026.

## Done and checked

- Landing page (3D turntable, live simulator, earnings calculator), guide, draft legal pages, in static HTML for search engines
- Registration, email confirmation, password reset, 30-day trial limited to one per person
- Events, QR studio (PNG, SVG), venue screen, live session with drag and drop and shortcuts
- Guest page: search, free requests, votes, tips, live status
- Server-side commission at 15 %, 8 % and 3 %, ledger, earnings, withdrawals, refunds
- Subscriptions: upgrade with credit, scheduled downgrade, promo codes
- DJ analytics, CSV and PDF export, team, account export and deletion
- Admin: overview, DJs, plans, transactions, refunds, withdrawals, promo codes, settings, log
- French, English, Arabic and Darija, with right-to-left layout

**Automated:** 39 server tests and 7 client tests.

**By hand, in the browser:** register → confirm email → create event → start → free request → declined card → 35 DH tip → play → end the night (32.20 DH net at 8 %) → subscribe with a promo code; then a withdrawal processed by the administrator and a refund. The ledger stayed balanced. Also password change, cover upload (including a rejected file), team invitation and account deletion. Every main screen was measured at phone width with no sideways scrolling, and the DJ screens at tablet widths (768, 820, 1024) in French and Arabic.

## Not checked

- Real phones and Safari. Testing used one Chromium browser with emulated sizes
- Real SMTP delivery and Cloudinary uploads
- Load: how many guests one server handles

## Remaining before launch

1. Answers to [docs/LEGAL.md](docs/LEGAL.md), above all on holding tips for DJs
2. A provider contract and its adapter ([docs/PAYMENTS.md](docs/PAYMENTS.md))
3. Deezer agreement, or another licensed catalogue
4. Native review of the Arabic and Darija texts
5. Hosting, domain, email, backups, error monitoring

## Technical limits

- Payments are simulated. Bank transfers are made by hand outside the app
- Subscriptions are renewed manually; nothing is charged automatically
- One server instance only (see Scaling in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md))
- Prices are also written in the FAQ, guide, search data and `llms.txt`. If an administrator changes a plan, edit those texts and rebuild
- The insult filter is a starter list
- The guide and legal pages exist in French and English only
