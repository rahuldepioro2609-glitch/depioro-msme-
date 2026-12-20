# Custom Domain, SSL & Edge WAF Protection

> Last updated: 2026-12-20 (Phase P193)

## DNS & Origin Routing

| Hostname | Record Type | Target | Proxy |
| :--- | :--- | :--- | :--- |
| `app.depioro.ai` | `CNAME` | `<RENDER_WEB_HOSTNAME>` | Proxied (orange cloud) |
| `api.depioro.ai` | `CNAME` | `<RENDER_WEB_HOSTNAME>` | Proxied (orange cloud) |
| `cdn.depioro.ai` | `CNAME` | `<R2_PUBLIC_DOMAIN>` | Proxied (orange cloud) |

Agency custom domains continue to resolve dynamically via P144 (`agencyCustomDomain.ts` + `GET /api/public/tenant-resolve`).

## TLS / SSL Policy
- **SSL Mode**: Cloudflare **Full (Strict)** (never Flexible).
- **Minimum TLS Version**: `TLS 1.2` (with `TLS 1.3` enabled).
- **HSTS**: aligned with P183 `buildHstsHeader(true)` (`max-age=31536000; includeSubDomains; preload`).
- **Always Use HTTPS**: enabled with Automatic HTTPS Rewrites.

## Edge WAF & Rate-Limit Rules
1. **Managed Rulesets**: enable Cloudflare Managed Ruleset + OWASP Core Ruleset (anomaly threshold: Medium).
2. **Auth Edge Limit**: `/api/auth/*` — `30` requests / `15` min per IP (mirrors server `authLimiter`).
3. **Public Edge Limit**: `/api/public/*` — `120` requests / min per IP (mirrors server `publicLimiter`).
4. **Webhook Bypass**: allow HMAC-verified webhook paths without bot challenges (`/api/billing/webhook`, `/api/billing/stripe/webhook`, `/api/webhooks/whatsapp`).
5. **Metrics Lock**: block public edge access to `/api/metrics` (internal scraper / token-only access).

## Deferred Live Edge Checks
- Confirm DNS propagation, SSL Labs grade `A+`, and verify `curl -I https://<PROD_DOMAIN>/api/health` returns `strict-transport-security` and `x-content-type-options: nosniff`.
