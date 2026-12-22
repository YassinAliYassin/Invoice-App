# ZimInvoice

ZimInvoice is a billing app for a small business. It covers invoices, quotations, clients, expenses, inventory, statements, payroll estimates, reports, and a simple dashboard. On a phone it opens as a full-screen app with a bottom tab bar. Data stays in the browser by default, so the public site works with no database and no API keys. Optional Cloudflare D1 accounts or Firebase turn on multi-device sync. Optional EmailJS sends mail in one click; otherwise Send opens the user's own mail app.

## Run locally

Requirements: Node.js 20 or 22, and npm.

```bash
git clone https://github.com/YassinAliYassin/Invoice-App.git
cd Invoice-App
npm ci
npm run dev
```

Open http://localhost:3001 and create an account on the sign-in screen. On the published site, the account and its books are saved on the server, so signing in again restores them. A local `npm run dev` session still keeps a browser-only account when the account service is not running.

```bash
npm test          # unit tests
npm run lint      # TypeScript check
npm run build:client   # static site in dist/
```

`npm run build` also bundles the optional Express server (`dist/server.cjs`). The public site does not need that server. Reminder text and dashboard advice are generated in the browser.

## Publish on Cloudflare Pages (free)

This is a Vite single-page app. [Cloudflare Pages](https://pages.cloudflare.com/) hosts it on the free plan. No Workers, D1, or paid add-ons are required.

Config already in the repo:

- `wrangler.toml` — project name `invoicestack`, output directory `dist`
- `public/_redirects` — sends every path to `index.html` (copied into `dist/` by Vite)
- `public/_headers` — cache and basic security headers

### Dashboard (Git connection)

1. Sign in at https://dash.cloudflare.com and open **Workers & Pages → Create → Pages → Connect to Git**.
2. Choose this repository and the production branch.
3. Build settings:
   - Framework preset: **Vite**
   - Build command: `npm run build:client`
   - Build output directory: `dist`
   - Root directory: `/` (repository root)
4. Leave environment variables empty for a local-only public site. Add the names in the table below only if you want cloud sync or EmailJS. `VITE_*` values are baked in at build time, so change them and redeploy when they change.
5. Save and deploy. Pages will give you a `https://<project>.pages.dev` URL.

### Command line

```bash
npm ci
npm run build:client
npx wrangler login
npx wrangler pages deploy dist --project-name invoicestack
```

The first CLI deploy creates the Pages project if it does not exist. Do not commit the resulting `.wrangler` cache (it is gitignored by Wrangler locally; it is not part of this repo).

## Environment variables

None are required. Names only — put values in `.env` locally or in the Pages build environment, never in git.

| Name | Required | Purpose |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Only for cloud sync, with the three below | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | With the Firebase set | Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | With the Firebase set | Project id |
| `VITE_FIREBASE_APP_ID` | With the Firebase set | Web app id |
| `VITE_FIREBASE_STORAGE_BUCKET` | No | Storage bucket, if you use one |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | No | Messaging sender id |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | No | Defaults to `(default)` |
| `VITE_EMAILJS_SERVICE_ID` | No | EmailJS service id |
| `VITE_EMAILJS_TEMPLATE_ID` | No | EmailJS template id |
| `VITE_EMAILJS_PUBLIC_KEY` | No | EmailJS public key |

Copy `.env.example` to `.env` for local builds. For cloud sync, enable Email/Password (and Google, if you want it) in the Firebase console, deploy `firestore.rules`, and add the Pages domain under Authentication → Authorized domains. See [DEPLOY.md](./DEPLOY.md).

`GEMINI_API_KEY`, `APP_URL`, `HERMES_ENDPOINT`, and `SOLIDAI_API_KEY` are not read by the app.

## What you can do in the app

- Sign up and sign in with email and password. An email code is still available, including for accounts that have not set a password yet. Google sign-in appears when Google is configured on the host.
- Clients, products/services, quotations, and invoices, with tax and multiple currencies including USD, ZAR, and ZWL.
- Record a payment up to the remaining balance. A paid invoice stays paid if you delete one receipt and the others still cover the total.
- New invoices reduce stock for every product line in one step. Services are not stock-tracked.
- Statements, CSV export, PDF preview, and payment reminders.
- On a phone, Home, Invoices, Create, Customers, and More sit in a bottom tab bar. More opens quotations, expenses, statements, catalogue, payroll, reports, and settings.
- Add ZimInvoice to the home screen from the browser. On iPhone that is Share → Add to Home Screen. Shortcuts can open a new invoice, the invoice list, or customers.
- Press **C** (outside a text field) to open quick create.
- Line discounts, a VAT on/off switch per document, and a VAT split when lines use different rates. The suggested VAT rate for a new business is 15%, which matches the common South Africa and Zimbabwe standard rate. Change it in Settings.
- Client payment terms (due on issue, 7, 14, or 30 days) and an optional buyer VAT number.
- Invoice and quotation numbers from a prefix and a next number you control in Settings (`INV-0001`, `QT-0001`).
- Repeating invoices. Mark an invoice weekly or monthly. The next draft is created in this browser when you open the app on or after that date, up to three per day. A later day can draft the next batch without reloading. Month-end dates stay on the last valid day of the month. Nothing is sent until you send it.
- Copy a plain-text invoice summary or payment receipt to paste into email. PDF preview is still on the document itself.

How customers should pay (bank or mobile-money details) is a field in Settings and is printed on the document.

Any active ISO currency can be chosen from the searchable picker. Names, symbols, and decimal places come from the browser’s `Intl` data. Zimbabwe Gold is **ZWG** (ZiG), labelled as the current currency. **ZWL** stays available and is marked legacy so older invoices still open. USD stays at the top of the list because it is widely used in Zimbabwe.

Invoices keep the currency you pick. They do not rewrite line prices. Conversion uses a Frankfurter reference feed (no API key), cached in the browser for 12 hours. If that request fails, the last saved feed is used, then a small built-in snapshot dated 14 December 2026. A manual rate in Settings, entered as units per 1 USD, overrides the feed. That matters for ZiG, where the street rate often differs from the reference rate. The settings table shows which source and quote date are in use. ZWL has no current market rate unless you type one.

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4. Optional Express server for local `/api/health`, reminder text, and advice. Optional Firebase Auth + Firestore. Tests run with Vitest. CI is `.github/workflows/ci.yml` (typecheck, test, build on Node 20 and 22).

## Layout

```
src/components/     feature screens
src/context/        auth, data, navigation
src/utils/          billing math, local auth, email, export
server.ts           optional local API
firestore.rules     used only if you enable Firebase
wrangler.toml       Cloudflare Pages
```

## Still out of scope

These need a server, another company, or were left out on purpose:

- A public link that opens an invoice without an account
- Reminders that send themselves while the app is closed
- Repeating invoices that are created when nobody has the app open
- Card payments, a live exchange rate, and team logins
- The Hermes assistant described in `src/utils/ai-helpers.ts`

The app does not send WhatsApp messages.

## License

[MIT](./LICENSE) © 2026 YassinAliYassin
