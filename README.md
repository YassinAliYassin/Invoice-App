# Invoicestack

> **Modern billing OS for SMEs** — a full-featured invoicing, quotations, inventory, client management, statements, and analytics suite.

![Invoicestack Dashboard](https://via.placeholder.com/800x400?text=Invoicestack+Dashboard+Preview)

Built for African businesses (Zimbabwe focus) with a **local-first** architecture and optional **Firebase cloud sync**. Agent-AI-ready (Hermes / SolidAI).

---

## Features

### Core modules

- **Invoices** — create, edit, send, mark paid/overdue, partial payments, PDF export, email.
- **Quotations** — proposals, convert to invoice, status tracking.
- **Clients** — full CRM directory with history.
- **Inventory** — products/services, stock tracking, auto-adjust.
- **Statements** — client ledgers & payment history.
- **Analytics** — dashboards, insights, revenue trends, open items.
- **Settings** — branding, tax rates, currency (ZWL/USD), EmailJS config.

### Auth & sync

- Email/password + Google signup/login.
- Local browser vault (no Firebase) **or** full Firestore cloud sync.
- Multi-user isolation.

### Email & documents

- EmailJS one-click send (or `mailto:` fallback).
- Professional PDF generation with company branding.
- Quick-create modal (press **C** anywhere).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, TypeScript |
| Styling | Tailwind CSS, Lucide icons, Motion |
| Backend | Express + `tsx` (dev) / esbuild (prod) |
| Data / auth | Firebase (Auth + Firestore) + localStorage |
| Documents | jsPDF + html2canvas |
| Email | EmailJS |
| Cloud functions | `functions/` (firebase-admin + firebase-functions) |

---

## Architecture

```mermaid
flowchart TB
    subgraph Client["React SPA"]
        A[AuthPage]
        B[Feature modules]
        C[Context & UI primitives]
    end

    subgraph Store["Persistence"]
        D[(localStorage)]
        E[(Firestore)]
    end

    F[Express server: routes / API] --> G[(Remote services)]
    H[Cloud Functions<br/>firebase-admin]

    A --> B
    B --> C
    B <--> D
    B <--> E
    B --> F
    H --> E
```

Invoicestack runs fully **local-first** (localStorage) and upgrades to real
multi-device sync when Firebase is configured. The Express server powers the
local API; Cloud Functions handle server-side behaviour in production.

---

## Getting started

### Prerequisites

- Node.js 18+ (20 recommended)
- npm
- (Optional) Firebase project for cloud sync

### Install & run locally

```bash
git clone https://github.com/YassinAliYassin/Invoice-App.git
cd Invoice-App
npm install
npm run dev
```

Open http://localhost:3001

### Build & deploy

```bash
npm run build          # client + server bundle
npm run build:client   # static SPA (Firebase/Vercel)
npm run deploy         # build + Firebase hosting + rules
npm run deploy:rules   # deploy Firestore rules
```

### Quality checks

```bash
npm run lint   # TypeScript check (tsc --noEmit)
```

---

## Environment variables

Copy `.env.example` to `.env` (gitignored) and fill in:

| Variable | Purpose |
| --- | --- |
| `VITE_EMAILJS_SERVICE_ID` | EmailJS service id (recommended for real email) |
| `VITE_EMAILJS_TEMPLATE_ID` | EmailJS template id |
| `VITE_EMAILJS_PUBLIC_KEY` | EmailJS public key (client-side by design) |
| `GEMINI_API_KEY` | Optional legacy AI (Gemini) |
| `APP_URL` | Public URL for links / auth (`http://localhost:3001`) |
| `HERMES_ENDPOINT` / `SOLIDAI_API_KEY` | (Future) Hermes / SolidAI agent integration |

> **Firebase config** lives in `src/firebase-applet-config.json`. The `apiKey`,
> `appId`, `authDomain`, and `projectId` are **client-side configuration and are
> public by design** — access control is enforced by Firestore security rules,
> never by the client config. The current `apiKey` is a truncated placeholder;
> substitute your own project values.

---

## Auth modes

| Mode | Use case | Data |
| --- | --- | --- |
| **Cloud** | Real multi-device sync | Firebase Firestore |
| **Local** | Private / offline testing | Browser localStorage |

Enable Email/Password in Firebase Console → Authentication when using cloud sync.

---

## Deployment

See [DEPLOY.md](./DEPLOY.md) for the full Firebase Hosting + production setup.

- **Firebase Hosting** — `npm run deploy`
- **Vercel** — SPA mode (see `vercel.json`)

---

## Folder structure

```
Invoice-App/
├── src/
│   ├── App.tsx / main.tsx / types.ts
│   ├── firebase.ts             # Firebase init + Firestore helpers
│   ├── context/                # BusinessContext, NavContext
│   ├── components/             # Invoice/Quotation/Client/Inventory/Statement/Analytics/Settings
│   │   └── ui/                 # StatCard, PageHeader ...
│   └── utils/                  # ai-helpers, email-service, localAuth, export
├── functions/                  # Firebase Cloud Functions (firebase-admin)
├── server.ts                   # Express dev/prod server
├── firestore.rules             # Firestore security rules
├── .env.example
├── DEPLOY.md
└── AUDIT.md
```

---

## Roadmap

- [x] Invoices, quotations, clients, inventory, statements, analytics
- [x] Local-first + Firebase cloud sync
- [x] PDF + EmailJS
- [ ] **Hermes AI invoice assistant** (generate line items from descriptions)
- [ ] Smart financial insights & risk scoring
- [ ] WhatsApp/Telegram dispatch via ESCC agents
- [ ] Voice-to-invoice / template generation
- [ ] Payment gateway (Paynow / Stripe for ZW)
- [ ] Multi-company / team workspaces
- [ ] PWA support

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md),
and [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © 2026 YassinAliYassin · Built by Solid Solutions (solidsolutions.africa).
