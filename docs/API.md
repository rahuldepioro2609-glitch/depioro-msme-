# DEPIORO AI — API Surface & Contract Reference

> Source of truth: `server/src/app.ts` (Baseline commit `62f26c4`)
> Base URL (Staging): `https://depioro-msme.onrender.com`
> Content-Type: `application/json` (max body `6mb`)

## 1. Middleware & Rate-Limiting Layers

| Limiter / Guard | Scope | Current Limit / Behavior |
| :--- | :--- | :--- |
| `authLimiter` | `/api/auth` | 30 requests / 15 min per IP |
| `publicLimiter` | `/api/public` | 120 requests / 1 min per IP |
| `aiLimiter` | `/api/ai` (`aiRouter`) | `max(10, config.ai.maxCallsPerHour)` / 1 hr per `businessId` |
| `requireAuth` | Account & tenant routes | Validates Bearer JWT (`Authorization: Bearer <token>`) and checks `!user.suspended` |
| `requireBusiness` | Tenant routes | Resolves active `Business` owned by `req.userId` (`activeBusinessId` or first owned) |
| `requireAdmin` | `/api/admin` | Requires `User.role` in `ADMIN | SUPER_ADMIN` |

## 2. Mounted Route Inventory

### Public & Webhook Endpoints (No Auth Header)
| Mount Path | Router Module | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | `app.ts` | Liveness + PostgreSQL `SELECT 1` readiness check |
| `GET /api/meta` | `app.ts` | Indian GST states (`STATES`) and tax slabs (`GST_RATES`) |
| `/api/auth` | `routes/auth.ts` | Register, login, OTP request/verify, email verify, password reset, `/me` |
| `/api/public` | `routes/public.ts` | Public storefront catalog, public invoice/pay-now pages, public order placement |
| `/api/google` | `routes/googleConnect.ts` (`googlePublicRouter`) | Google Business Profile OAuth callback |
| `/api/billing` | `routes/billing.ts` (`billingWebhookRouter`) | Razorpay webhook receiver (`x-razorpay-signature`) |
| `/api/webhooks/whatsapp` | `routes/whatsappWebhook.ts` | Meta WhatsApp webhook verification (`GET`) & delivery statuses (`POST`) |
| `/uploads/*` | `app.ts` + `services/images.ts` | Public media serving (local disk + `StoredImage` DB fallback) |

### Authenticated User-Scoped Endpoints (`requireAuth`)
| Mount Path | Router Module | Purpose |
| :--- | :--- | :--- |
| `/api/business` | `routes/business.ts` | List owned businesses, create business, switch `activeBusinessId`, update profile |
| `/api/support` | `routes/support.ts` | Create/list user support tickets & reply threads |
| `/api/admin` | `routes/admin.ts` (`+ requireAdmin`) | Super Admin tenant/user management, plans, credit adjustments, tickets, audit logs |

### Authenticated Business-Scoped Endpoints (`requireAuth` + `requireBusiness`)
| Mount Path | Router Module | Purpose |
| :--- | :--- | :--- |
| `/api/billing` | `routes/billing.ts` | Plans catalog, active subscription, credit ledger, Razorpay order create/verify |
| `/api/ai` | `routes/ai.ts` (`+ aiLimiter`) | AI chat, poster/post copy generation, review reply drafting, social post CRUD |
| `/api/ai` | `routes/growth.ts` | Google Audit, Keywords, Competitors, Google Reviews sync, Google Posts/Media |
| `/api/ai` | `routes/agent.ts` | Daily content agent queue, approvals, autonomous action recommendations |
| `/api/google` | `routes/googleConnect.ts` (`googleRouter`) | GBP OAuth init, location selection, connection status, disconnect |
| `/api/campaigns` | `routes/marketing.ts` | WhatsApp/SMS/Call broadcast campaigns |
| `/api/automations` | `routes/marketing.ts` | Automation rules CRUD & daily WhatsApp report preview/test |
| `/api/messages` | `routes/marketing.ts` | Outbound `MessageLog` history |
| `/api/store` | `routes/marketing.ts` | Storefront settings & daily `StoreStat` views |
| `/api/customers` | `routes/customers.ts` | Customers & Khata/Ledger entries |
| `/api/products` | `routes/products.ts` | Product catalog & inventory |
| `/api/invoices` | `routes/invoices.ts` | GST/Non-GST invoicing & payment recording |
| `/api/orders` | `routes/orders.ts` | Online storefront orders |
| `/api/reports` | `routes/reports.ts` | Sales, GST, and khata business reports |

## 3. Standard Error Contract

Errors thrown via `HttpError(status, message, details?)` or Zod validation failures are serialized by `errorHandler` (`server/src/lib/http.ts`):

```json
{
  "error": "Human-readable error message"
}
```

## 4. API Evolution Plan (Phase 9)

- Introduce `/api/v1/*` versioned prefix while keeping `/api/*` as a backward-compatible alias during transition.
- Auto-generate OpenAPI 3.1 specification from shared Zod schemas in `packages/shared`.
- Standardize structured error codes (`{ error, code, requestId, details }`) and cursor-based pagination on list endpoints.
