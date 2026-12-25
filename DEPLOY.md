# Deploy Invoicestack

The recommended free host is **Cloudflare Pages**. The production app is the Vite build in `dist/`. It does not need the Express server, Cloud Functions, or a database.

## Cloudflare Pages

Build command: `npm run build:client`  
Output directory: `dist`  
Config: `wrangler.toml`, `public/_redirects`, `public/_headers`

### From the Cloudflare dashboard

1. https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select this repository.
3. Set:
   - Framework preset: Vite
   - Build command: `npm run build:client`
   - Build output directory: `dist`
4. Add build environment variables only if you want Firebase or EmailJS. Names are listed in the README. Values are public in the browser bundle (`VITE_*`).
5. Deploy. The site is served at `https://<project>.pages.dev`.

### From your machine

```bash
npm ci
npm run build:client
npx wrangler login
npx wrangler pages deploy dist --project-name invoicestack
```

`wrangler.toml` sets `pages_build_output_dir = "dist"`, so the output path matches the dashboard setting.

### Direct Upload through the API (important)

When uploading `dist` with the Cloudflare Pages Direct Upload API instead of `wrangler pages deploy`, send `dist/_headers` and `dist/_redirects` as their own multipart form fields named `_headers` and `_redirects` on the `POST /accounts/{account_id}/pages/projects/{project}/deployments` request. Leave both files out of the uploaded assets and out of the manifest.

If they are listed in the manifest like ordinary files, Pages stores them as plain downloadable files and never reads the rules. The site still works, but none of the custom headers apply, and `/_headers` and `/_redirects` can be downloaded. `wrangler pages deploy` and Git builds do this correctly on their own.

After deploying, check that `curl -sI https://SITE/` shows `x-frame-options: DENY`, and that `https://SITE/_headers` does not return the file contents.

No env vars are required for a working public site. Without the account service below, invoices stay in each visitor's browser.

## Email & Google sign-in (Cloudflare D1)

This is optional until the database and secrets exist. The site keeps working offline without them. Do not commit real ids or keys.

1. Create a D1 database named `ziminvoice` in the Cloudflare dashboard (or `npx wrangler d1 create ziminvoice`). Copy its id into `database_id` in `wrangler.toml`, replacing the placeholder `00000000-0000-0000-0000-000000000000`.
2. Apply the migrations (`migrations/0001_accounts.sql`, `migrations/0002_oauth_identities.sql`, `migrations/0003_password_accounts.sql`, and `migrations/0004_services.sql`):

```bash
npx wrangler d1 migrations apply ziminvoice --remote
```

`0002_oauth_identities.sql` adds the `oauth_identities` table mapping `(provider, provider_user_id)` to `users.id` so Google accounts stay linked even if a Google email changes. If a deploy goes live before `0002_oauth_identities.sql` is applied, the Google callback still falls back cleanly to linking by verified lowercase email in `users`.

`0004_services.sql` adds the Services board tables (`service_listings`, `service_requests`, `service_offers`, and `service_reports`). Apply it to production D1 before using Services live. Until those tables exist, `/api/services/*` returns `503` and the rest of ZimInvoice keeps working.

3. Set these Pages secrets (Production and Preview). None of them belong in git:

| Secret | Purpose |
| --- | --- |
| `AUTH_CODE_PEPPER` | Long random string mixed into code and session hashes |
| `EMAIL_PROVIDER` | `log` (local only), `resend`, `postmark`, or `http` |
| `EMAIL_API_KEY` | Provider API key. Omit when `EMAIL_PROVIDER=log` |
| `EMAIL_FROM` | From address the provider allows, for example `ZimInvoice <codes@ziminvoice.com>` |
| `EMAIL_API_URL` | Only for `EMAIL_PROVIDER=http`. A POST endpoint that accepts `{ to, from, subject, text }` and a bearer token |
| `GOOGLE_CLIENT_ID` | Optional. Google OAuth 2.0 Web application client ID for "Continue with Google" |
| `GOOGLE_CLIENT_SECRET` | Optional. Google OAuth 2.0 Web application client secret |

`log` prints the sign-in code to the function log so local `wrangler pages dev` works. Do not use `log` in production.

### Google OAuth setup (optional)

1. In Google Cloud Console → **APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** (Application type: **Web application**).
2. Add these **Authorized redirect URIs**:
   - `https://ziminvoice.com/api/auth/google/callback`
   - `https://www.ziminvoice.com/api/auth/google/callback`
   - (Optional for local Wrangler dev) `http://localhost:8788/api/auth/google/callback`
3. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as Cloudflare Pages secrets (Production and Preview).
4. When both secrets are set, `GET /api/auth/me` reports `providers.google: true` and "Continue with Google" signs users in through `/api/auth/google/start` and `/api/auth/google/callback`. Existing email-code accounts with the same verified lowercase email are linked automatically. When the secrets are omitted, `GET /api/auth/me` reports `providers.google: false` and the Google button hides automatically.

4. Bind the D1 database to the Pages project as `DB` (the name in `wrangler.toml`). Pages Functions in `functions/` then serve `/api/auth/signup`, `/api/auth/login`, `/api/auth/reset-password`, `/api/auth/password`, `/api/auth/request-code`, `/api/auth/verify`, `/api/auth/google/start`, `/api/auth/google/callback`, `/api/auth/me`, `/api/auth/logout`, and `/api/sync`. Apply `0003_password_accounts.sql` before relying on password sign-in. Existing email-code accounts can sign in with a code and then set a password in Settings.
5. Redeploy the Pages project. The first successful sign-in copies the books already in that browser into the empty account. Later edits sync back. If the account already has books, those replace the browser copy.

Direct Upload of `dist/` does not upload the `functions/` directory. Email sign-in needs a Git or Wrangler deploy so the Functions are published with the site. Keep sending `_headers` and `_redirects` as their own form fields when using Direct Upload for the static files.

## Optional: Firebase cloud sync

Use this only if you want accounts and data shared across devices. The Firebase Spark plan is separate from Cloudflare.

Set these build variables (Pages environment, or `.env` before `npm run build:client`):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

Optional: `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_FIRESTORE_DATABASE_ID`.

Then:

1. Firebase console → Authentication → enable **Email/Password**. Enable **Google** if you want that button to work.
2. Authentication → Settings → Authorized domains → add your `pages.dev` domain (and any custom domain).
3. Deploy rules (does not deploy the website):

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules
```

The checked-in `src/firebase-applet-config.json` is a placeholder. Cloud sync stays off until the env vars above are present at build time.

## Optional: EmailJS

Set `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, and `VITE_EMAILJS_PUBLIC_KEY`, then rebuild. Template variables used by the app: `to_email`, `to_name`, `from_name`, `subject`, `message`. Without EmailJS, Send opens a `mailto:` link.

## Local production server

Only needed if you want the Express routes on port 3001:

```bash
npm run build
npm start
```

That process is not part of the Cloudflare Pages deploy.
