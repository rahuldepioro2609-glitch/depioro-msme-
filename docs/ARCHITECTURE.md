# DEPIORO AI — System Architecture

> Last audited: 2026-12-12 (Baseline commit `62f26c4`)
> Status: **Active MVP / Beta Monolith** → Evolving toward Enterprise Local Business Growth OS

## 1. Repository & Monorepo Topology

`/Users/rahuldhakad/Desktop/depioro-msme-` is a 3-package TypeScript repository:

| Package | Path | Runtime & Core Stack | Role |
| :--- | :--- | :--- | :--- |
| **Backend API** | `server/` | Node 22 ESM, Express 5, TypeScript 5.9, Prisma 6.19, PostgreSQL, Zod 3.25 | REST API, webhooks, cron scheduler, AI orchestration, static SPA host |
| **Web App** | `web/` | React 19, Vite 6, Tailwind CSS 4, React Router 7, TanStack Query 5 | Primary desktop/mobile-web SaaS dashboard & public storefront/microsite |
| **Mobile App** | `mobile/` | Expo 58, React Native 0.88, React 19, `expo-secure-store` | Native iOS/Android companion app for business owners |

*Planned in Phase 3:* Introduce npm/pnpm workspaces and `packages/shared` for shared TypeScript DTOs, Zod schemas, and error codes so `server/`, `web/`, and `mobile/` never drift.

## 2. Production Runtime Topology

```
Browser / Mobile App
        │
        ▼
Render Web Service (Express 5 + Node 22)
 ├── /api/*                 → REST API (17 route modules, Zod validation, JWT auth)
 ├── /uploads/*             → Local disk cache with PostgreSQL StoredImage fallback
 ├── /assets/* & /*         → Built Vite SPA (web/dist) served single-origin
 └── In-Process node-cron   → Scheduled posts, review sync, daily WhatsApp report
        │
        ├── PostgreSQL (Prisma ORM, 33 models, 5 migrations)
        ├── Gemini REST API / Anthropic SDK (AI generation & agents)
        ├── Google Business Profile & Places APIs (OAuth 2.0 + Audit/Rank/Reviews)
        ├── Meta Graph & WhatsApp Cloud API (Social posting + Outbound WA)
        └── Razorpay API (Orders + Payment Webhooks)
```

### Known Scaling Bottlenecks (Targeted in Stage 01 & Stage 18)
1. **In-Process Cron (`node-cron`)**: Duplicate job execution if scaled beyond 1 replica → migrate to **Redis + BullMQ** workers (Phase 7).
2. **In-Memory Rate Limiter (`server/src/lib/rateLimit.ts`)**: State resets on deploy and is per-instance → migrate to **Redis** store (Phase 6).
3. **Binary Storage in PostgreSQL (`StoredImage`)**: Raw image `Bytes` stored inside Postgres bloat backups and RAM → migrate to **S3 / Cloudflare R2** with signed URLs (Phase 8).

## 3. Backend Layered Structure (`server/src/`)

- **Entry & App Wiring:** `index.ts` (startup, env checks, cron boot), `app.ts` (Helmet, CORS, JSON + `rawBody`, rate limiters, route mounts, static SPA fallback, error handler), `config.ts`, `db.ts`.
- **Core Libraries (`lib/`):** `auth.ts` (JWT + `requireAuth`, `requireBusiness`, `requireAdmin`), `rateLimit.ts`, `http.ts` (`HttpError`, `errorHandler`), `logger.ts`, `gst.ts`, `serialize.ts` (`publicBusiness` secret stripping).
- **Route Modules (17 files in `routes/`):**
  - Public/Auth/Webhooks: `auth.ts`, `public.ts`, `googleConnect.ts` (`googlePublicRouter`), `billing.ts` (`billingWebhookRouter`), `whatsappWebhook.ts`
  - Account-Scoped (`requireAuth`): `business.ts`, `support.ts`, `admin.ts` (`+ requireAdmin`)
  - Tenant-Scoped (`requireAuth` + `requireBusiness`): `billing.ts`, `customers.ts`, `products.ts`, `invoices.ts`, `orders.ts`, `marketing.ts` (`store`, `campaigns`, `automations`, `messages`), `reports.ts`, `ai.ts`, `growth.ts`, `agent.ts`, `googleConnect.ts` (`googleRouter`)
- **Service Modules (16 files in `services/`):**
  - AI & Growth: `ai.ts`, `contentAgent.ts`, `credits.ts`, `googleScore.ts`, `growthActions.ts`, `insights.ts`, `reviews.ts`, `posts.ts`, `googleQueue.ts`, `sampleGoogle.ts`, `templates.ts`
  - Operations & Comms: `automation.ts`, `dailyReport.ts`, `notify.ts`, `ledger.ts`, `images.ts`

## 4. Database Architecture (`server/prisma/schema.prisma`)

All monetary values are stored in integer **paise** (`₹1 = 100`) to prevent floating-point drift.

### Current 33 Models by Domain
- **Identity & Tenancy (4):** `User`, `AuthToken`, `Otp`, `Business`
- **MSME Operations (8):** `Customer`, `LedgerEntry`, `Product`, `Invoice`, `InvoiceItem`, `Order`, `OrderItem`, `StoreStat`
- **Marketing & Messaging (4):** `Campaign`, `MessageLog`, `AutomationRule`, `SocialPost`
- **Local SEO, GBP & AI (8):** `GoogleAudit`, `AiChatMessage`, `GoogleReview`, `KeywordRank`, `CompetitorSnapshot`, `GooglePost`, `GoogleMedia`, `StoredImage`
- **SaaS Billing, Support & Ops (9):** `Plan`, `Subscription`, `Payment`, `AiCreditLedger`, `Notification`, `SupportTicket`, `SupportMessage`, `PaymentWebhookEvent`, `SystemSetting`, `AuditLog`

### Target Schema Additions (Phases 21–150)
- **Sessions & RBAC:** `RefreshSession`, `Organization`, `WorkspaceMember`, `WorkspaceInvite`, `BrandKit`
- **Local SEO Geo-Grid:** `GeoGridScan`, `GeoGridPoint`
- **CRM & Automation:** `Lead`, `Pipeline`, `PipelineStage`, `LeadActivity`, `Workflow`, `WorkflowRun`, `WorkflowStepLog`
- **WhatsApp 2-Way Inbox:** `Conversation`, `ConversationMessage`, `WhatsAppTemplate`

## 5. Target Enterprise Architecture Principles

1. **Zero Silent Failures:** Every external integration (AI, GBP, Meta, Razorpay, Email) uses structured error codes, retries/DLQ where async, and atomic credit rollback (`withAiCredits`).
2. **Strict Tenant Isolation:** Every business-scoped query filters by verified `businessId` from authenticated membership context, never trusting client-supplied tenant IDs.
3. **Contract-First APIs:** Zod schemas define both runtime validation and OpenAPI 3.1 documentation under `/api/v1`.
4. **Honest Release Gates:** Features progress strictly through `Implemented → Tested → Verified → Production-Ready`.
