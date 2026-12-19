# Changelog

All notable changes to **Invoicestack** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Phone layout is a mobile app: bottom tabs, a create button, a More sheet, and home-screen shortcuts.
- Account signup and login with a salted password, plus password reset by email code.
- Signed-in books are saved to the account database and restored on the next visit.
- `www.ziminvoice.com` redirects to `ziminvoice.com` so the session and records stay on one address.

- Optional https payment-link template, printed on unpaid invoices and included in share, email, and WhatsApp text.
- Send reminders lists overdue unpaid invoices and dispatches WhatsApp or Email, then records when each invoice was last reminded.
- Optional https AI endpoint that suggests invoice lines for review before they are added.
- Zimbabwe payment methods, debtors aging, output VAT, a planning-only payroll estimate, and text PDFs branded ziminvoice.com.
- Production-hardening pass: full project **AUDIT.md** with component scores,
  improvement backlog, and tech-debt estimate.
- Production-grade **README** (overview, features, architecture diagram, install,
  local dev, deployment, environment variables, folder structure, roadmap,
  license).
- Contributor hygiene: `LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`, `.editorconfig`, `.prettierrc`.
- Issue templates (bug report + feature request), pull-request template, and
  Dependabot config.
- Continuous Integration workflow that installs dependencies, type-checks,
  builds, and runs tests on every push and pull request.

> The versions below will be filled in as tagged releases are made.
