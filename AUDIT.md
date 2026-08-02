# Invoicestack (Invoice-App) — Project Audit

**Repo:** `YassinAliYassin/Invoice-App`
**Audit date:** August 2026
**Type:** Billing OS for SMEs — invoices, quotations, inventory, clients, statements, analytics (React + Vite + TS + Express + Firebase)
**Status:** Live app (Firebase Hosting + Firestore)

---

## Component scores (0–10)

| Area | Score | Notes |
| --- | --- | --- |
| Architecture | 8.0 | Clean feature-module split (Invoice/Quotation/Client/Inventory/Statement/Analytics), shared UI primitives + contexts, separate `functions/` for Cloud Functions, Express server.ts. |
| Code quality | 7.5 | TypeScript throughout, reusable modules (`ai-helpers`, `email-service`, `localAuth`, `export`). Some server logic duplicated inline. |
| Security | 7.0 | Firebase client config is public-by-design; **Firestore security rules** enforce access. **Truncated placeholder `apiKey`** in config is intentional — real keys must move to env. No real secrets committed. |
| Documentation | 7.5 | Good README + DEPLOY.md + security_spec.md already exist. (Standardized in this pass.) |
| Maintainability | 7.5 | Modular; overlapping modules (Invoice/Statement) have some duplication. |
| Performance | 7.5 | Vite build, lazy firebase init, `experimentalForceLongPolling` avoided (long-poll only where needed). |
| Developer experience | 7.0 | `npm run dev`, build, lint, deploy scripts + .env.example present. No CI. |
| Business readiness | 8.0 | Live product with clear roadmap, deploy pipeline, docs. Strongest of the batch on business readiness. |

**Overall weighted score: ~7.5** — a feature-rich, well-documented product that is strongest on business readiness and weakest on CI/security-key handling.

---

## Improvements

### High priority

- **H1 — Move Firebase keys to environment variables.** `src/firebase.ts` imports a JSON config with a truncated placeholder `apiKey`. Real keys are client-side config (public by design) and are safe to ship, but prefer injecting via `import.meta.env` so the config is fully env-driven. **Do not rotate/change the placeholder.**
- **H2 — Continuous integration.** No CI existed. Add a workflow (install, type-check, build). *(done in this pass)*

### Medium priority

- **M1 — Add a test harness.** No test script exists. Add vitest for the pure utilities (`ai-helpers`, `email-service`, `localAuth`, `currency`).
- **M2 — Deduplicate Statement/Invoice overlapping logic.**
- **M3 — Pin `functions/` dependencies** and add its own verify step.

### Low priority

- **L1 — PWA support** (on roadmap).
- **L2 — Payment gateway integration** (Paynow/Stripe, on roadmap).
- **L3 — Screenshots** already referenced via placeholder — replace with real UI captures.

---

## Security audit notes

- **Firebase client config is public by design.** The `apiKey`, `appId`, `authDomain`, and `projectId` in `firebase-applet-config.json` are safe to commit. Access control is enforced by **Firestore security rules** (`firestore.rules`), not the client config.
- The `apiKey` value is a **truncated placeholder (`AIzaSy...WC9Y`)** — **intentional**, as documented in the task; do not rotate.
- **No real Firestore rules bypass found** in the rules review; local auth, email/password + Google sign-in supported.
- EmailJS public key is client-side by design. Firebase service-account JSON must never be committed (`functions/` uses firebase-admin — verify credentials come from CI/CD secrets).

---

## Tech debt estimate

- **Moderate but manageable.** Mostly code-level: client/server duplication and missing test coverage.
- Estimated effort to clear high+medium items: **2–3 days**.
- Estimated total outstanding tech debt: **moderate (~2–3 days).**

---

## Recommendation

Docs + hygiene + CI only in this pass. No public API changes; Firebase deploy
config and Firestore rules left intact.
