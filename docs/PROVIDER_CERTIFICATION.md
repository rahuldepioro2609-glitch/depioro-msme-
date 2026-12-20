# Live Provider Certification Checklist

> Last updated: 2026-12-20 (Phase P194)

Evaluated programmatically via `server/src/lib/providerCertification.ts` (never logs or returns raw secret values).

## Required External Approvals
1. **Meta App Review**: submit screencasts for `pages_manage_posts`, `instagram_content_publish`, and `whatsapp_business_messaging`; verify Business Manager & webhook URL (`<PROD_API_URL>/api/webhooks/whatsapp`).
2. **Google Business Profile & OAuth**: verify OAuth consent screen, authorized redirect URIs, and submit GBP API quota request.
3. **Razorpay Live**: complete KYC, swap `rzp_test_*` → `rzp_live_*`, and register `<PROD_API_URL>/api/billing/webhook` for `payment.captured` + `subscription.*` events.
4. **Resend Email**: verify domain SPF, DKIM, and DMARC DNS records and confirm live delivery of password-reset & invite templates.
5. **AI Provider**: attach production `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`) with spend alerts configured in the provider console.
