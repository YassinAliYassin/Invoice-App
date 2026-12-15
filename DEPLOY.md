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

No env vars are required for a working public site. Accounts and invoices stay in each visitor's browser.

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
