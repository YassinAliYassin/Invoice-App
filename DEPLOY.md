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

## Email sign-in (Cloudflare D1)

This is optional until the database and secrets exist. The site keeps working offline without them. Do not commit real ids or keys.

1. Create a D1 database named `ziminvoice` in the Cloudflare dashboard (or `npx wrangler d1 create ziminvoice`). Copy its id into `database_id` in `wrangler.toml`, replacing the placeholder `00000000-0000-0000-0000-000000000000`.
2. Apply the migration:

```bash
npx wrangler d1 migrations apply ziminvoice --remote
```

3. Set these Pages secrets (Production and Preview). None of them belong in git:

| Secret | Purpose |
| --- | --- |
| `AUTH_CODE_PEPPER` | Long random string mixed into code and session hashes |
| `EMAIL_PROVIDER` | `log` (local only), `resend`, `postmark`, or `http` |
| `EMAIL_API_KEY` | Provider API key. Omit when `EMAIL_PROVIDER=log` |
| `EMAIL_FROM` | From address the provider allows, for example `ZimInvoice <codes@ziminvoice.com>` |
| `EMAIL_API_URL` | Only for `EMAIL_PROVIDER=http`. A POST endpoint that accepts `{ to, from, subject, text }` and a bearer token |

`log` prints the sign-in code to the function log so local `wrangler pages dev` works. Do not use `log` in production.

4. Bind the D1 database to the Pages project as `DB` (the name in `wrangler.toml`). Pages Functions in `functions/` then serve `/api/auth/request-code`, `/api/auth/verify`, `/api/auth/me`, `/api/auth/logout`, and `/api/sync`.
5. Redeploy the Pages project. The first successful email sign-in copies the books already in that browser into the empty account. Later edits sync back. If the account already has books, those replace the browser copy.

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
