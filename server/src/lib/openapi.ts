import { ERROR_CODES, PLAN_CODES, ROLES, TICKET_PRIORITIES, TICKET_STATUSES } from "@depioro/shared";

export function buildOpenApiSpec(serverUrl: string) {
  const base = serverUrl.replace(/\/$/, "");
  return {
    openapi: "3.1.0",
    info: {
      title: "DEPIORO AI API",
      version: "1.0.0",
      description:
        "AI-Powered Local Business Growth Operating System REST API. Available under both /api/v1 (recommended) and /api (legacy alias).",
    },
    servers: [
      { url: `${base}/api/v1`, description: "Version 1 API (Recommended)" },
      { url: `${base}/api`, description: "Default API alias" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        ErrorEnvelope: {
          type: "object",
          required: ["error"],
          properties: {
            error: { type: "string" },
            code: { type: "string", enum: Object.values(ERROR_CODES) },
            requestId: { type: "string" },
            details: {},
          },
        },
        HealthResponse: {
          type: "object",
          required: ["ok", "name", "db"],
          properties: {
            ok: { type: "boolean" },
            name: { type: "string" },
            db: { type: "string", enum: ["ok", "error"] },
            apiVersion: { type: "string" },
            cacheBackend: { type: "string", enum: ["memory", "redis-rest"] },
            storageBackend: { type: "string", enum: ["s3", "db"] },
            workerEnabled: { type: "boolean" },
            uptimeSeconds: { type: "integer" },
            timestamp: { type: "string", format: "date-time" },
          },
        },
        Plan: {
          type: "object",
          properties: {
            id: { type: "string" },
            code: { type: "string", enum: [...PLAN_CODES] },
            name: { type: "string" },
            tagline: { type: "string" },
            monthlyPrice: { type: "integer", description: "Price in paise" },
            annualPrice: { type: "integer", description: "Price in paise" },
            monthlyCredits: { type: "integer" },
            maxBusinesses: { type: "integer" },
          },
        },
        UserRole: {
          type: "string",
          enum: [...ROLES],
        },
        SupportTicket: {
          type: "object",
          properties: {
            id: { type: "string" },
            ticketNumber: { type: "string" },
            subject: { type: "string" },
            category: { type: "string" },
            priority: { type: "string", enum: [...TICKET_PRIORITIES] },
            status: { type: "string", enum: [...TICKET_STATUSES] },
          },
        },
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["System"],
          summary: "Liveness and database readiness probe",
          responses: {
            "200": {
              description: "Healthy",
              content: { "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } } },
            },
            "503": { description: "Database unavailable" },
          },
        },
      },
      "/ready": {
        get: {
          tags: ["System"],
          summary: "Deep readiness probe (DB, plans seeded, AI provider, cache, storage, worker stats)",
          responses: {
            "200": { description: "Ready" },
            "503": { description: "Not ready" },
          },
        },
      },
      "/meta": {
        get: {
          tags: ["System"],
          summary: "Indian GST state codes and tax rate slabs",
          responses: { "200": { description: "GST metadata" } },
        },
      },
      "/openapi.json": {
        get: {
          tags: ["System"],
          summary: "OpenAPI 3.1 specification document",
          responses: { "200": { description: "OpenAPI JSON" } },
        },
      },
      "/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Email/password login",
          responses: { "200": { description: "JWT token and user profile" }, "401": { description: "Invalid credentials" } },
        },
      },
      "/auth/register": {
        post: {
          tags: ["Auth"],
          summary: "Register a new account",
          responses: { "201": { description: "Account created" }, "409": { description: "Already registered" } },
        },
      },
      "/auth/otp/request": {
        post: {
          tags: ["Auth"],
          summary: "Request phone OTP with 60s distributed cooldown, per-IP/phone flood guard, and SMS/WhatsApp failover",
          responses: { "200": { description: "OTP dispatched with channelUsed and cooldownSeconds" }, "429": { description: "Cooldown active or rate limited" } },
        },
      },
      "/auth/otp/verify": {
        post: {
          tags: ["Auth"],
          summary: "Verify phone OTP with brute-force lockout protection and issue short-lived access JWT + rotating refresh session",
          responses: { "200": { description: "Authenticated" }, "400": { description: "Invalid or expired OTP" }, "429": { description: "Temporarily locked after failed attempts" } },
        },
      },
      "/auth/csrf": {
        get: {
          tags: ["Auth"],
          summary: "Issue or read the double-submit CSRF token cookie for web cookie-authenticated mutations",
          responses: { "200": { description: "CSRF token issued" } },
        },
      },
      "/auth/resend-verification": {
        post: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Send a fresh email verification link to the authenticated user's email address",
          responses: { "200": { description: "Verification email dispatched" }, "400": { description: "No email configured" } },
        },
      },
      "/auth/refresh": {
        post: {
          tags: ["Auth"],
          summary: "Rotate refresh token (via HttpOnly cookie or JSON body) and issue a fresh 15m access JWT",
          responses: { "200": { description: "Rotated token pair" }, "401": { description: "Invalid, expired, or reused token" } },
        },
      },
      "/auth/logout": {
        post: {
          tags: ["Auth"],
          summary: "Revoke the active refresh session",
          responses: { "200": { description: "Session revoked" } },
        },
      },
      "/auth/sessions": {
        get: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "List active devices and sessions for the signed-in user",
          responses: { "200": { description: "Active sessions list" } },
        },
      },
      "/auth/sessions/{id}": {
        delete: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke a specific device session by ID",
          responses: { "200": { description: "Session revoked" }, "404": { description: "Session not found" } },
        },
      },
      "/auth/sessions/revoke-others": {
        post: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke all other active sessions (or all sessions including current)",
          responses: { "200": { description: "Sessions revoked" } },
        },
      },
      "/auth/security-events": {
        get: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "List recent account security audit events (logins, lockouts, password resets, session revocations)",
          responses: { "200": { description: "Security audit events" } },
        },
      },
      "/auth/providers": {
        get: {
          tags: ["Auth"],
          summary: "List enabled third-party identity providers (Google OAuth) and public client configuration",
          responses: { "200": { description: "Auth providers configuration" } },
        },
      },
      "/auth/google/start": {
        get: {
          tags: ["Auth"],
          summary: "Start Google OAuth 2.0 sign-in / sign-up redirect flow with HMAC-signed CSRF state",
          responses: { "302": { description: "Redirect to Google OAuth consent screen" } },
        },
      },
      "/auth/google": {
        post: {
          tags: ["Auth"],
          summary: "Verify a Google ID token (Web GIS or Mobile) and sign in or link account by verified email",
          responses: { "200": { description: "Authenticated with access JWT and rotating refresh session" }, "401": { description: "Invalid Google ID token" } },
        },
      },
      "/auth/2fa/setup": {
        post: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a fresh RFC 6238 TOTP secret and otpauth:// URI for authenticator app enrollment",
          responses: { "200": { description: "Secret and otpauth URI" }, "409": { description: "2FA already enabled" } },
        },
      },
      "/auth/2fa/enable": {
        post: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Verify initial 6-digit TOTP code to activate 2FA and return 8 one-time backup recovery codes",
          responses: { "200": { description: "2FA enabled with recovery codes" }, "400": { description: "Invalid TOTP code" } },
        },
      },
      "/auth/2fa/disable": {
        post: {
          tags: ["Auth"],
          security: [{ bearerAuth: [] }],
          summary: "Disable 2FA after verifying current password and an active TOTP or recovery code",
          responses: { "200": { description: "2FA disabled" }, "400": { description: "Invalid verification" } },
        },
      },
      "/auth/2fa/verify": {
        post: {
          tags: ["Auth"],
          summary: "Complete login challenge using a 6-digit TOTP code or one-time backup recovery code",
          responses: { "200": { description: "Authenticated with access JWT and rotating refresh session" }, "401": { description: "Invalid code or expired challenge" } },
        },
      },
      "/business": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List owned businesses and active workspace",
          responses: { "200": { description: "Businesses list" } },
        },
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Create a new business workspace",
          responses: { "201": { description: "Business created" } },
        },
      },
      "/business/activation": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Compute weighted 0-100 Launch Readiness activation score and next milestone",
          responses: { "200": { description: "Activation snapshot" } },
        },
      },
      "/business/activity": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Unified chronological workspace activity feed (orders, customers, posts, campaigns, reviews, credits)",
          responses: { "200": { description: "Activity events list" } },
        },
      },
      "/business/permissions": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Get the authenticated user's effective workspace role and granular RBAC permissions",
          responses: { "200": { description: "Role and permissions list" } },
        },
      },
      "/business/members": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace team members and their RBAC roles (requires workspace.team.view)",
          responses: { "200": { description: "Workspace members list" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/members/{memberId}": {
        patch: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Update a workspace member's role with privilege-escalation protection (requires workspace.team.manage)",
          responses: { "200": { description: "Role updated" }, "403": { description: "Insufficient role" } },
        },
        delete: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a workspace member (requires workspace.team.manage)",
          responses: { "200": { description: "Member removed" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/invites": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List pending and recent team invitations for the active workspace (requires workspace.team.view)",
          responses: { "200": { description: "Invitations list" } },
        },
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Create a 7-day email + shareable-link team invitation with RBAC anti-escalation checks (requires workspace.team.manage)",
          responses: { "201": { description: "Invitation created and emailed" }, "403": { description: "Insufficient role" }, "409": { description: "Already a member" } },
        },
      },
      "/business/invites/{inviteId}": {
        delete: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke a pending workspace invitation (requires workspace.team.manage)",
          responses: { "200": { description: "Invitation revoked" }, "404": { description: "Invitation not found" } },
        },
      },
      "/business/invites/accept": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Accept a workspace invitation token and join the workspace with the assigned RBAC role",
          responses: { "200": { description: "Joined workspace" }, "400": { description: "Expired or already used" }, "403": { description: "Email mismatch" } },
        },
      },
      "/business/brand-asset": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Upload a workspace logo or cover banner (PNG/JPEG/WebP up to 2 MB, requires workspace.edit)",
          responses: { "200": { description: "Updated business with asset URL" }, "400": { description: "Invalid image" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/brand-asset/{kind}": {
        delete: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Remove the workspace logo or cover banner (requires workspace.edit)",
          responses: { "200": { description: "Asset removed" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/transfer-ownership": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Transfer workspace ownership to an existing team member (OWNER only, demotes previous owner to ADMIN)",
          responses: { "200": { description: "Ownership transferred" }, "400": { description: "Confirmation mismatch" }, "403": { description: "Owner required" } },
        },
      },
      "/business/leave": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Leave the active shared workspace (non-owner members only)",
          responses: { "200": { description: "Left workspace" }, "400": { description: "Owner cannot leave directly" } },
        },
      },
      "/business/archive": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Soft-delete / archive the active workspace with a 30-day recovery window (OWNER only)",
          responses: { "200": { description: "Workspace archived" }, "400": { description: "Confirmation mismatch" }, "403": { description: "Owner required" } },
        },
      },
      "/business/archived": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List archived workspaces owned by the signed-in user along with 30-day recovery deadlines",
          responses: { "200": { description: "Archived workspaces list" } },
        },
      },
      "/business/{id}/restore": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Restore an archived workspace within its 30-day recovery window (OWNER only)",
          responses: { "200": { description: "Workspace restored" }, "402": { description: "Plan workspace limit reached" }, "410": { description: "Recovery window expired" } },
        },
      },
      "/business/audit-logs": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Query tenant-scoped workspace governance audit logs with category/actor/date filters and cursor pagination (requires workspace.team.view)",
          responses: { "200": { description: "Audit log page" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/audit-logs/export": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Export up to 1,000 workspace governance audit events as formula-safe CSV or JSON (requires workspace.team.manage)",
          responses: { "200": { description: "CSV or JSON download" }, "403": { description: "Insufficient role" } },
        },
      },
      "/business/api-keys": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List scoped Workspace API keys and available permission scopes (requires workspace.team.view)",
          responses: { "200": { description: "API keys list" } },
        },
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Create a scoped dp_live_* Workspace API key with optional expiry and one-time secret reveal (requires workspace.team.manage)",
          responses: { "201": { description: "API key created" }, "400": { description: "Invalid scopes or key limit reached" } },
        },
      },
      "/business/api-keys/{keyId}/rotate": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically revoke an existing API key and issue a replacement secret with identical scopes (requires workspace.team.manage)",
          responses: { "201": { description: "API key rotated" } },
        },
      },
      "/business/api-keys/{keyId}": {
        delete: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke a Workspace API key immediately (requires workspace.team.manage)",
          responses: { "200": { description: "API key revoked" } },
        },
      },
      "/business/webhooks": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List configured outbound workspace webhooks and supported event types (requires workspace.team.view)",
          responses: { "200": { description: "Webhooks list" } },
        },
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Create an SSRF-validated HTTPS outbound webhook with AES-256-GCM encrypted HMAC signing secret (requires workspace.team.manage)",
          responses: { "201": { description: "Webhook created with one-time signing secret" }, "400": { description: "Invalid URL or events" } },
        },
      },
      "/business/webhooks/{webhookId}": {
        patch: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Update webhook URL, subscribed events, or active/paused state (requires workspace.team.manage)",
          responses: { "200": { description: "Webhook updated" } },
        },
        delete: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a workspace webhook and its delivery history (requires workspace.team.manage)",
          responses: { "200": { description: "Webhook deleted" } },
        },
      },
      "/business/webhooks/{webhookId}/test": {
        post: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Send a signed webhook.test event and record the delivery outcome (requires workspace.team.manage)",
          responses: { "200": { description: "Delivery result" } },
        },
      },
      "/business/webhooks/{webhookId}/deliveries": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "List the 20 most recent delivery attempts for a workspace webhook (requires workspace.team.view)",
          responses: { "200": { description: "Webhook delivery logs" } },
        },
      },
      "/business/entitlements": {
        get: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Get the active workspace's effective plan entitlements, feature flags, and live quota usage",
          responses: { "200": { description: "Workspace entitlements and quota snapshot" } },
        },
      },
      "/business/feature-overrides": {
        patch: {
          tags: ["Business"],
          security: [{ bearerAuth: [] }],
          summary: "Set or clear per-workspace feature flag overrides (platform Admin / Super Admin only)",
          responses: { "200": { description: "Updated entitlements snapshot" }, "403": { description: "Admin access required" } },
        },
      },
      "/google/status": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Get GBP OAuth configuration, connection state, and linked location metadata",
          responses: { "200": { description: "GBP connection status" } },
        },
      },
      "/google/connect": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Start hardened GBP OAuth 2.0 flow with single-use signed state nonce (requires workspace.marketing.manage)",
          responses: { "200": { description: "Google OAuth consent URL" }, "403": { description: "Insufficient role" } },
        },
      },
      "/google/health/check": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Force-refresh stored GBP token and verify live Google account access (requires workspace.marketing.manage)",
          responses: { "200": { description: "Token health result and reconnect guidance" } },
        },
      },
      "/google/locations": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "List and optionally filter (?q=) Google Business Profile locations accessible by the linked account",
          responses: { "200": { description: "GBP locations list" } },
        },
      },
      "/google/location": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Link a verified GBP account and location to the active workspace (requires workspace.marketing.manage)",
          responses: { "200": { description: "Location linked" }, "403": { description: "Location not in account or insufficient role" } },
        },
      },
      "/google/disconnect": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke stored GBP refresh token and clear linked location metadata (requires workspace.marketing.manage)",
          responses: { "200": { description: "Disconnected" } },
        },
      },
      "/google/profile-sync": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Audit GBP listing completeness (0-100) and detect NAP/SEO drift between Depioro and Google Maps",
          responses: { "200": { description: "Completeness score and NAP drift report" } },
        },
      },
      "/google/profile-sync/import": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Import selected whitelisted profile fields from Google Business Profile into Depioro (requires workspace.edit)",
          responses: { "200": { description: "Imported fields and updated business" } },
        },
      },
      "/google/optimization": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Get GBP category recommendations, weekly business hours, holiday/special hours, and upcoming Indian holiday presets",
          responses: { "200": { description: "GBP optimization payload" } },
        },
      },
      "/google/hours": {
        put: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Save regular weekly hours and holiday/special hours, and optionally push them to Google Business Profile (requires workspace.edit)",
          responses: { "200": { description: "Hours saved and sync status returned" } },
        },
      },
      "/google/questions": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "List GBP customer questions, Q&A answer rate health, and business-grounded starter FAQs",
          responses: { "200": { description: "GBP Q&A library and starter FAQs" } },
        },
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Add a customer question or owner-seeded FAQ to the GBP Q&A library (requires workspace.marketing.manage)",
          responses: { "201": { description: "Question saved" } },
        },
      },
      "/google/questions/sync": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Pull live customer questions and answers from Google Business Profile Q&A API (requires workspace.marketing.manage)",
          responses: { "200": { description: "Synced question count" } },
        },
      },
      "/google/questions/{id}/draft": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Auto-draft a profile-grounded answer for a GBP question (requires workspace.marketing.manage)",
          responses: { "200": { description: "Drafted question" } },
        },
      },
      "/google/questions/{id}/answer": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Publish an answer to a GBP question locally and on Google Maps (requires workspace.marketing.manage)",
          responses: { "200": { description: "Published answer and sync result" } },
        },
      },
      "/google/catalog": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Audit active store products for GBP Services/Catalog readiness",
          responses: { "200": { description: "Catalog readiness summary" } },
        },
      },
      "/google/catalog/sync": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Push up to 40 active Depioro products/services to Google Business Profile serviceItems (requires workspace.marketing.manage)",
          responses: { "200": { description: "Sync result" } },
        },
      },
      "/google/catalog/export": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Export active catalog items as a formula-safe CSV for Google Business Profile",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/google/monitor": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Get multi-location GBP health scores, verification/operational alerts, and Indian local citation checklist",
          responses: { "200": { description: "Portfolio health, location diagnostics, and citation checklist" } },
        },
      },
      "/ai/google-posts": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "List scheduled, posted, and failed Google Business Profile updates (Standard, Offer, and Event posts)",
          responses: { "200": { description: "GBP posts list" } },
        },
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Create a structured GBP Standard, Offer, or Event post with CTA button and schedule (requires workspace.marketing.manage)",
          responses: { "201": { description: "GBP post created" } },
        },
      },
      "/ai/google-posts/{id}/retry": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Retry a failed GBP post immediately or re-queue it into the exponential-backoff scheduler (requires workspace.marketing.manage)",
          responses: { "200": { description: "Retry outcome" } },
        },
      },
      "/ai/google-media": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "List GBP photos and category coverage readiness score",
          responses: { "200": { description: "GBP media library and coverage summary" } },
        },
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Upload a magic-byte and resolution-validated photo to the GBP scheduled upload queue (requires workspace.marketing.manage)",
          responses: { "201": { description: "Photo queued with dimensions and optional quality warning" } },
        },
      },
      "/ai/google-media/{id}/now": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Upload a scheduled GBP photo immediately (requires workspace.marketing.manage)",
          responses: { "200": { description: "Upload result" } },
        },
      },
      "/ai/google-media/{id}/retry": {
        post: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Retry a failed GBP photo upload immediately or re-queue it (requires workspace.marketing.manage)",
          responses: { "200": { description: "Retry outcome" } },
        },
      },
      "/ai/google-insights": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Get GBP daily views, calls, directions, website clicks, action rate, peak day, and period-over-period deltas",
          responses: { "200": { description: "GBP performance insights" } },
        },
      },
      "/ai/google-insights/export": {
        get: {
          tags: ["Google Business Profile"],
          security: [{ bearerAuth: [] }],
          summary: "Download daily GBP performance insights (views, calls, directions, website clicks) as CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/invites/{token}": {
        get: {
          tags: ["Public"],
          summary: "Preview workspace invitation metadata (business name, role, masked email, status) before sign-in",
          responses: { "200": { description: "Invite preview" }, "404": { description: "Invalid invite token" } },
        },
      },
      "/billing/plans": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "List active SaaS subscription plans",
          responses: { "200": { description: "Plans catalog" } },
        },
      },
      "/billing/overview": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get active subscription, AI credit balance, payment history, and credit ledger",
          responses: { "200": { description: "Billing overview" } },
        },
      },
      "/billing/subscribe": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Initiate a Razorpay subscription order or atomically switch to the Free plan (requires workspace.billing)",
          responses: { "200": { description: "Razorpay order or free plan activation result" } },
        },
      },
      "/billing/verify": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Verify Razorpay payment signature and atomically settle payment, subscription, and AI credit grant in a single $transaction (requires workspace.billing)",
          responses: { "200": { description: "Atomic settlement result" }, "400": { description: "Invalid signature" } },
        },
      },
      "/billing/reconcile": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Audit PAID payments against AiCreditLedger entries and business credit balance to detect uncredited payments or ledger drift",
          responses: { "200": { description: "Billing integrity report" } },
        },
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically repair any uncredited PAID payments by granting missing plan credits inside a single $transaction (requires workspace.billing)",
          responses: { "200": { description: "Reconciliation repair counts and refreshed integrity report" } },
        },
      },
      "/billing/reconcile/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export payment-to-credit atomic reconciliation audit rows as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/entitlements/matrix": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get canonical 4-tier × 14-feature + 7-quota plan comparison matrix alongside the workspace's effective plan status",
          responses: { "200": { description: "Plan comparison matrix and effective plan metadata" } },
        },
      },
      "/billing/entitlements/check": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Non-throwing dry-run evaluation of one or more workspace feature flags against effective plan entitlements and overrides",
          responses: { "200": { description: "Feature gate evaluation results with requiredPlan and upgradeUrl" } },
        },
      },
      "/billing/entitlements/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export workspace plan feature entitlements and live quota utilization as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/subscriptions/webhooks": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get Razorpay recurring subscription linkage, webhook readiness, health summary, and recent subscription.* lifecycle events",
          responses: { "200": { description: "Subscription webhook telemetry and recent events" } },
        },
      },
      "/billing/subscriptions/link": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Link a Razorpay recurring subscription ID (sub_*) or generate a sandbox ID for lifecycle testing (requires workspace.billing)",
          responses: { "200": { description: "Linked subscription metadata" }, "400": { description: "Invalid subscription ID" } },
        },
      },
      "/billing/subscriptions/simulate-webhook": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Simulate any Razorpay subscription.* lifecycle webhook event through the atomic settlement pipeline in sandbox mode (requires workspace.billing)",
          responses: { "201": { description: "Simulated webhook outcome and atomic transition summary" }, "403": { description: "Disabled when live Razorpay is active in production" } },
        },
      },
      "/billing/subscriptions/webhooks/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export workspace Razorpay recurring subscription lifecycle webhook logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/international/catalog": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get USD/EUR/INR multi-currency SaaS plan quotes, Stripe gateway readiness, and recent international payments (?currency=USD|EUR|INR)",
          responses: { "200": { description: "Multi-currency catalog and Stripe status" } },
        },
      },
      "/billing/stripe/checkout": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Create a USD or EUR Stripe Checkout Session (or sandbox checkout session) for a paid plan (requires workspace.billing)",
          responses: { "201": { description: "Stripe checkout session URL and payment record" } },
        },
      },
      "/billing/stripe/sandbox-complete": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Complete a sandbox USD/EUR Stripe Checkout Session through the atomic webhook settlement pipeline (requires workspace.billing)",
          responses: { "201": { description: "Atomic settlement outcome" }, "403": { description: "Disabled when live Stripe is active in production" } },
        },
      },
      "/billing/international/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export workspace multi-currency Stripe/international payments as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/stripe/webhook": {
        post: {
          tags: ["Billing"],
          summary: "Stripe international billing webhook receiver (constant-time Stripe-Signature HMAC-SHA256 verified with 300s replay window)",
          responses: { "200": { description: "Event processed atomically" }, "400": { description: "Invalid Stripe signature" } },
        },
      },
      "/billing/credits/forecast": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get 30-day AI credit usage forecast, blended burn rate, exhaustion runway, top feature consumers, low-credit alert policy, and priced top-up packs (?currency=INR|USD|EUR)",
          responses: { "200": { description: "Credit forecast, alert policy, and priced top-up packs" } },
        },
      },
      "/billing/credits/alert-policy": {
        put: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Update workspace low-credit and critical-credit alert thresholds, runway warning days, and cooldown hours (requires workspace.billing)",
          responses: { "200": { description: "Updated alert policy and live evaluation" } },
        },
      },
      "/billing/credits/check-alerts": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate live AI credit balance against alert policy and dispatch in-app WARNING/ERROR notification if triggered (requires workspace.billing)",
          responses: { "200": { description: "Alert check outcome and evaluation" } },
        },
      },
      "/billing/credits/topup/order": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Create a Razorpay (INR), Stripe (USD/EUR), or Sandbox order for an AI Credit Top-Up Pack (requires workspace.billing)",
          responses: { "201": { description: "Created top-up order and pack details" } },
        },
      },
      "/billing/credits/topup/verify": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Verify top-up payment and atomically credit base + bonus AI credits inside a single $transaction (requires workspace.billing)",
          responses: { "200": { description: "Atomic top-up settlement result" } },
        },
      },
      "/billing/credits/forecast/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export AI credit usage forecast, top feature consumers, and 14-day IST daily burn series as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/payments/{id}/invoice/pdf-html": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Render XSS-escaped, print/PDF-ready A4 GST-compliant Tax Invoice HTML (SAC 998314, CGST/SGST/IGST/Export LUT, Amount in Words) with strict CSP headers",
          responses: { "200": { description: "A4 printable HTML tax invoice" }, "404": { description: "Payment not found" } },
        },
      },
      "/billing/invoices/register": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get GSTR-1-ready GST Tax Invoice register summarizing B2B, B2C, and zero-rated export invoices",
          responses: { "200": { description: "GST invoice register summary and rows" } },
        },
      },
      "/billing/invoices/register/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export GSTR-1-ready GST Tax Invoice register as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/lifecycle/status": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get workspace 14-day free trial eligibility, scheduled downgrade, 4-stage dunning state, and lifecycle event history",
          responses: { "200": { description: "Subscription lifecycle status" } },
        },
      },
      "/billing/lifecycle/proration-preview": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Calculate exact integer minor-unit proration quote for upgrading, downgrading, or switching billing cycle",
          responses: { "200": { description: "Proration quote" } },
        },
      },
      "/billing/lifecycle/trial/start": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Start a 14-day free trial on a paid plan with trial AI credits, notification, and audit trail (requires workspace.billing)",
          responses: { "201": { description: "Trial activated" }, "409": { description: "Not eligible for trial" } },
        },
      },
      "/billing/lifecycle/change-plan": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Apply an immediate prorated upgrade/cycle switch or schedule an end-of-period downgrade (requires workspace.billing)",
          responses: { "200": { description: "Plan change applied or scheduled" } },
        },
      },
      "/billing/lifecycle/dunning/simulate": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Simulate or advance the 4-stage dunning recovery workflow (TRIGGER_FAILURE, ADVANCE_STAGE, RECOVER; requires workspace.billing)",
          responses: { "200": { description: "Updated dunning stage and evaluation" } },
        },
      },
      "/billing/lifecycle/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export subscription lifecycle history (trials, proration, downgrades, dunning) as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/promos": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get workspace referral code, referral credits earned, available coupons, and redemption history",
          responses: { "200": { description: "Coupons and referral state" } },
        },
      },
      "/billing/promos/validate": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Validate a coupon/promo code against a target plan and billing cycle using exact integer minor-unit math",
          responses: { "200": { description: "Validation result and discount quote" } },
        },
      },
      "/billing/promos/redeem": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Redeem a valid promo code atomically (grants bonus AI credits or records discount redemption; requires workspace.billing)",
          responses: { "201": { description: "Promo redeemed" }, "400": { description: "Invalid or ineligible promo" } },
        },
      },
      "/billing/promos/create": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Create a custom workspace promo code (requires workspace.billing)",
          responses: { "201": { description: "Promo created" }, "409": { description: "Duplicate code" } },
        },
      },
      "/billing/referrals/apply": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Apply a partner referral code and atomically grant welcome AI credits (blocks self-referral and duplicates; requires workspace.billing)",
          responses: { "201": { description: "Referral applied and credits awarded" }, "400": { description: "Invalid or self referral" } },
        },
      },
      "/billing/promos/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export coupon redemptions and referral rewards as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/portal": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Unified self-serve billing portal snapshot (health score, parity flags, credits, invoices, referral code) for Web & Mobile",
          responses: { "200": { description: "Billing portal snapshot" } },
        },
      },
      "/billing/portal/checkout-preview": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Server-verified Web & Mobile checkout parity calculator (plan, cycle, INR/USD/EUR, optional promo discount, INR GST breakdown)",
          responses: { "200": { description: "Checkout parity preview" } },
        },
      },
      "/billing/portal/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export self-serve billing portal payment summary as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/posture": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get Stage 14 Billing Posture score (100/100 across 10 controls), refundable payments with eligibility evaluations, and refunded payment summary",
          responses: { "200": { description: "Billing posture and refund reconciliation snapshot" } },
        },
      },
      "/billing/payments/{id}/refund": {
        post: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Process an idempotent atomic full or partial refund with safe non-negative AI credit clawback, notification, and audit log (requires workspace.billing)",
          responses: { "200": { description: "Atomic refund result or idempotent confirmation" }, "400": { description: "Payment ineligible for refund" } },
        },
      },
      "/billing/refunds/export": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Export refunded payments reconciliation log as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/overview": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get Agency & Multi-Branch portfolio snapshot, KPIs, group rollups, and accessible client workspaces",
          responses: { "200": { description: "Agency profile state and portfolio snapshot" } },
        },
      },
      "/agency/profile": {
        put: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Update agency mode (AGENCY, MULTI_BRANCH, FRANCHISE), capacity, groups, and contact metadata (requires workspace.edit)",
          responses: { "200": { description: "Updated agency profile and portfolio snapshot" } },
        },
      },
      "/agency/clients": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Enroll or update an accessible client/branch workspace in the agency directory with cross-tenant isolation guard (requires workspace.edit)",
          responses: { "200": { description: "Updated client binding" }, "201": { description: "Enrolled client binding" }, "403": { description: "Workspace not accessible" } },
        },
      },
      "/agency/clients/{businessId}": {
        delete: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a client/branch binding from the agency directory without deleting the workspace (requires workspace.edit)",
          responses: { "200": { description: "Client binding removed" } },
        },
      },
      "/agency/clients/create-workspace": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Provision a new client/branch Business workspace atomically and enroll it into the agency directory (requires workspace.edit)",
          responses: { "201": { description: "Created workspace and client binding" } },
        },
      },
      "/agency/clients/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export agency client & branch workspace directory as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/command-dashboard": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get cross-workspace Agency Master Command Dashboard (7/30/90d revenue, leads, reviews, weighted health scores, group scorecards, and Priority Attention Queue)",
          responses: { "200": { description: "Agency master command dashboard report" } },
        },
      },
      "/agency/command-dashboard/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export Agency Master Command Dashboard health & performance matrix as an OWASP formula-safe CSV (?days=7|30|90)",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/white-label": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get agency white-label branding config, WCAG contrast readiness score, and CSS custom property tokens",
          responses: { "200": { description: "White-label branding configuration and readiness report" } },
        },
        put: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Update agency white-label logo, colors, email sender identity, and PDF branding settings (requires workspace.edit)",
          responses: { "200": { description: "Saved white-label branding config and readiness report" } },
        },
      },
      "/agency/white-label/preview-pdf": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Render XSS-escaped, print/PDF-ready A4 white-label agency executive report HTML with strict CSP headers",
          responses: { "200": { description: "Branded A4 HTML report" } },
        },
      },
      "/agency/white-label/preview-email": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Render live white-label email sender header, reply-to, subject, and branded HTML preview",
          responses: { "200": { description: "Branded email preview payload" } },
        },
      },
      "/agency/white-label/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export white-label branding configuration and readiness audit as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/domain": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get agency custom domain configuration, required CNAME/TXT DNS records, SSL certificate status, and history",
          responses: { "200": { description: "Custom domain and SSL state" } },
        },
        put: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Bind an RFC-1035 custom agency hostname and SSL/HTTPS/HSTS policy, generating deterministic DNS verification records (requires workspace.edit)",
          responses: { "200": { description: "Saved custom domain state and required DNS records" }, "400": { description: "Invalid or reserved hostname" } },
        },
        delete: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Remove the custom agency domain binding (requires workspace.edit)",
          responses: { "200": { description: "Custom domain removed" } },
        },
      },
      "/agency/domain/verify": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Verify live CNAME & TXT DNS ownership records and activate managed SSL certificate (supports sandbox verification outside production; requires workspace.edit)",
          responses: { "200": { description: "DNS verification outcome and updated SSL state" } },
        },
      },
      "/agency/domain/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export custom agency domain, DNS records, and SSL verification history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/tenant-resolve": {
        get: {
          tags: ["Public"],
          summary: "Resolve an incoming custom agency Host header (or ?host=) to its active tenant white-label branding and SSL posture",
          responses: { "200": { description: "Tenant resolution match and public white-label theme" } },
        },
      },
      "/agency/client-portal": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "List issued client portal links, approval rate KPIs, and recent client stakeholder decisions",
          responses: { "200": { description: "Client portal store and KPI summary" } },
        },
      },
      "/agency/client-portal/links": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Issue a SHA-256-hashed, time-expiring scoped client portal link for an accessible client workspace (requires workspace.edit)",
          responses: { "201": { description: "Issued portal link and one-time access token" }, "403": { description: "Workspace not accessible" } },
        },
      },
      "/agency/client-portal/links/{linkId}": {
        patch: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Pause, resume, or update module permissions on an issued client portal link (requires workspace.edit)",
          responses: { "200": { description: "Updated client portal link" } },
        },
        delete: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Revoke and delete a client portal access link (requires workspace.edit)",
          responses: { "200": { description: "Client portal link revoked" } },
        },
      },
      "/agency/client-portal/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export issued client portal links and client approval decisions as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/portal/{slug}": {
        get: {
          tags: ["Public"],
          summary: "Token-authenticated white-labeled Client Portal payload (30d performance report, pending content approvals, and Google reviews)",
          responses: { "200": { description: "Client portal data" }, "401": { description: "Invalid or expired portal token" } },
        },
      },
      "/public/portal/{slug}/approvals/{postId}": {
        post: {
          tags: ["Public"],
          summary: "Submit a client stakeholder APPROVED or CHANGES_REQUESTED decision on a pending content post via portal token",
          responses: { "201": { description: "Approval decision recorded and agency notified" }, "401": { description: "Invalid portal token" } },
        },
      },
      "/agency/bulk-actions": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get Bulk Multi-Location Actions catalog, accessible branch locations, run history, and KPI summary",
          responses: { "200": { description: "Bulk actions catalog, target locations, and execution summary" } },
        },
      },
      "/agency/bulk-actions/preview": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Zero-write dry-run preview of a multi-location bulk action with per-branch template token interpolation and tenant-isolation checks",
          responses: { "200": { description: "Dry-run preview per selected location" }, "400": { description: "Validation error" }, "403": { description: "Unauthorized workspace ID" } },
        },
      },
      "/agency/bulk-actions/execute": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Execute a bulk action across up to 50 authorized branch workspaces with isolated per-location error handling, audit log, and notification (requires workspace.edit)",
          responses: { "201": { description: "Bulk execution run record with per-location results" }, "400": { description: "Validation error" }, "403": { description: "Unauthorized workspace ID" } },
        },
      },
      "/agency/bulk-actions/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export bulk multi-location execution audit history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/credits-seats": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get agency master AI credit pool, sub-account credit balances, seat tier assignments, wholesale vs retail gross margin summary, and transfer ledger",
          responses: { "200": { description: "Agency credits and seat billing snapshot" } },
        },
      },
      "/agency/credits-seats/policy": {
        put: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Update agency included seats, low-credit alert threshold, tier wholesale/retail pricing, or a sub-account seat tier assignment (requires workspace.billing)",
          responses: { "200": { description: "Updated credit & seat billing policy and summary" }, "403": { description: "Insufficient role or unauthorized sub-account" } },
        },
      },
      "/agency/credits-seats/allocate": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically allocate AI credits from the agency master pool to an accessible client sub-account via double-entry Prisma $transaction (requires workspace.billing)",
          responses: { "201": { description: "Completed credit allocation transfer and refreshed summary" }, "400": { description: "Insufficient credits or invalid amount" }, "403": { description: "Unauthorized workspace" } },
        },
      },
      "/agency/credits-seats/reclaim": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically reclaim unused AI credits from an accessible client sub-account back to the agency master pool (requires workspace.billing)",
          responses: { "201": { description: "Completed credit reclamation transfer and refreshed summary" }, "400": { description: "Insufficient sub-account credits or invalid amount" }, "403": { description: "Unauthorized workspace" } },
        },
      },
      "/agency/credits-seats/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export agency seat billing margin matrix and credit transfer audit ledger as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/prospect-audits": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "List agency prospecting audit reports and pipeline KPI summary",
          responses: { "200": { description: "Prospect audits and summary" } },
        },
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Generate an instant 5-pillar Local Growth Prospecting Audit Report with a SHA-256-hashed shareable link (requires workspace.edit)",
          responses: { "201": { description: "Created prospect audit with one-time share path" } },
        },
      },
      "/agency/prospect-audits/{auditId}": {
        patch: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Update prospect audit status (DRAFT, SHARED, PROPOSAL_SENT, CONVERTED, ARCHIVED) (requires workspace.edit)",
          responses: { "200": { description: "Updated prospect audit" }, "404": { description: "Audit not found" } },
        },
        delete: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a saved prospecting audit report (requires workspace.edit)",
          responses: { "200": { description: "Prospect audit deleted" } },
        },
      },
      "/agency/prospect-audits/{auditId}/convert-lead": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Convert a prospect audit directly into a CRM Pipeline Lead with recommended retainer value and mark audit CONVERTED (requires workspace.edit)",
          responses: { "201": { description: "Created CRM lead and updated prospect audit" }, "404": { description: "Audit not found" } },
        },
      },
      "/agency/prospect-audits/{auditId}/pdf-html": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Render XSS-escaped, white-label A4 print/PDF-ready HTML for a prospect audit report with strict CSP",
          responses: { "200": { description: "Printable HTML audit report" }, "404": { description: "Audit not found" } },
        },
      },
      "/agency/prospect-audits/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export agency prospecting audits and retainer pipeline as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/audit/{slug}": {
        get: {
          tags: ["Public"],
          summary: "Public token-authenticated white-label Prospecting Audit Report (?token=dp_aud_...) with view tracking",
          responses: { "200": { description: "White-labeled prospect audit report" }, "401": { description: "Invalid or expired audit token" } },
        },
      },
      "/agency/team-workload": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get agency team members, capacity utilization bands, client assignments, smart rebalance suggestions, and rebalance history",
          responses: { "200": { description: "Team workload snapshot" } },
        },
      },
      "/agency/team-workload/capacity": {
        put: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Update agency default or per-member client slot capacity, weekly hours budget, specialty, and active status (requires workspace.edit)",
          responses: { "200": { description: "Updated team workload snapshot" } },
        },
      },
      "/agency/team-workload/assign": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Assign a client workspace to a primary and optional backup agency member with priority and estimated weekly hours (requires workspace.edit)",
          responses: { "201": { description: "Client assigned and workload recalculated" }, "403": { description: "Unauthorized workspace" } },
        },
      },
      "/agency/team-workload/assign/{businessId}": {
        delete: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a client workspace assignment from its account manager (requires workspace.edit)",
          responses: { "200": { description: "Client unassigned and workload recalculated" } },
        },
      },
      "/agency/team-workload/auto-rebalance": {
        post: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Apply smart rebalance recommendations to assign unassigned clients and relieve overloaded members (requires workspace.edit)",
          responses: { "200": { description: "Rebalance applied and workload recalculated" } },
        },
      },
      "/agency/team-workload/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export agency team workload and client assignment matrix as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agency/posture": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Get Stage 15 Agency & Multi-Branch posture score (100/100 across 10 controls) and live deterministic isolation & bulk-safety QA suite results",
          responses: { "200": { description: "Agency posture and QA check results" } },
        },
      },
      "/agency/posture/export": {
        get: {
          tags: ["Agency & Multi-Branch"],
          security: [{ bearerAuth: [] }],
          summary: "Export Stage 15 agency posture controls and QA check results as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/billing/subscription": {
        get: {
          tags: ["Billing"],
          security: [{ bearerAuth: [] }],
          summary: "Get active subscription, credits, and payment history",
          responses: { "200": { description: "Subscription state" } },
        },
      },
      "/ai/audit": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Fetch latest Google Business Profile audit",
          responses: { "200": { description: "Audit snapshot" } },
        },
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Run an AI-powered Google Business Profile audit",
          responses: { "200": { description: "Audit result" }, "402": { description: "Insufficient AI credits" } },
        },
      },
      "/ai/keywords": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "List tracked local keywords and ranks",
          responses: { "200": { description: "Keywords list" } },
        },
      },
      "/ai/keywords/clusters": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Group tracked keywords by search intent (Transactional, Commercial, Navigational, Informational) and return product/locality discovery ideas",
          responses: { "200": { description: "Intent clusters and local keyword discovery ideas" } },
        },
      },
      "/ai/keywords/bulk-add": {
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Bulk-add up to 10 discovered local keywords (up to the 20-keyword workspace limit, requires workspace.marketing.manage)",
          responses: { "201": { description: "Keywords added" } },
        },
      },
      "/ai/keywords/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Export tracked keywords with intent clusters and ranks as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/keywords/schedule": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Get automated local keyword rank-tracking schedule and drop-alert settings",
          responses: { "200": { description: "Rank tracking schedule configuration" } },
        },
        put: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Configure Daily/Weekly automated rank tracking and rank-drop alert thresholds (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated rank tracking schedule" } },
        },
      },
      "/ai/keywords/history": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "List historical keyword rank snapshots, movement summary, and recent rank-drop or Top-3 exit alerts",
          responses: { "200": { description: "Rank history snapshots and alerts" } },
        },
      },
      "/ai/geogrid": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "List saved Geo-Grid multi-point local rank scans and default map center coordinates",
          responses: { "200": { description: "Geo-Grid scan history" } },
        },
      },
      "/ai/geogrid/scan": {
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Run a 3x3, 5x5, or 7x7 Geo-Grid coordinate rank matrix scan and compute SoLV %, ARP, and ATRP (requires workspace.marketing.manage)",
          responses: { "201": { description: "Saved Geo-Grid scan with per-pin ranks" } },
        },
      },
      "/ai/geogrid/{id}/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Download a formula-safe CSV of all coordinate pins and competitors for a Geo-Grid scan",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/local-seo-audit": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Run a real-time 40-point Local SEO audit across 5 pillars (GBP Foundation, Activity, Media, Reputation, Rankings & Geo-Grid)",
          responses: { "200": { description: "40-point Local SEO audit report with pillar scores and quick wins" } },
        },
      },
      "/ai/local-seo-audit/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Download the 40-point Local SEO audit report as Markdown",
          responses: { "200": { description: "Markdown audit download" } },
        },
      },
      "/ai/local-seo/schema": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Generate Schema.org LocalBusiness, OfferCatalog, and FAQPage JSON-LD markup, meta tags, and a 10-point structured-data readiness audit",
          responses: { "200": { description: "JSON-LD schema bundle and readiness audit" } },
        },
      },
      "/ai/citations": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Canonical NAP, 10-directory Indian/global citation portfolio health score, and NAP consistency audit",
          responses: { "200": { description: "Citations portfolio and NAP audit" } },
        },
      },
      "/ai/citations/{directoryKey}": {
        put: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Track or update a directory citation and compute live NAP consistency score against the workspace canonical NAP (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated citation and portfolio summary" } },
        },
      },
      "/ai/citations/auto-audit": {
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Re-audit all tracked directory citations against the latest canonical business NAP and flag drifted listings (requires workspace.marketing.manage)",
          responses: { "200": { description: "Audit summary counts" } },
        },
      },
      "/ai/citations/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Export all tracked local citations and NAP mismatch diagnostics as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/local-seo/action-plan": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Synthesize Audit, Citations, Schema, Keyword Drops, Geo-Grid SoLV, and Competitor gaps into an Impact × Effort 30-day Local SEO Sprint Checklist",
          responses: { "200": { description: "Prioritized 30-day Local SEO action plan" } },
        },
      },
      "/ai/local-seo/action-plan/{taskKey}/toggle": {
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Toggle completion status for a 30-day Local SEO sprint task (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated task completion state" } },
        },
      },
      "/ai/local-seo/action-plan/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Download the 30-day Local SEO Growth Sprint Checklist as Markdown",
          responses: { "200": { description: "Markdown sprint download" } },
        },
      },
      "/ai/local-seo/executive-report": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a unified 6-engine Local SEO Executive Report with weighted health score, highlights, risks, and optional white-label branding",
          responses: { "200": { description: "Executive Local SEO report payload" } },
        },
      },
      "/ai/local-seo/executive-report/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Download the white-label Local SEO Executive Report as print/PDF-ready HTML or Markdown",
          responses: { "200": { description: "HTML or Markdown report download" } },
        },
        post: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Render and export a customized white-label Local SEO Executive Report (HTML/PDF-ready or Markdown) with custom agency branding and executive note",
          responses: { "200": { description: "HTML or Markdown report download" } },
        },
      },
      "/ai/competitors": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Get latest nearby competitor comparison",
          responses: { "200": { description: "Competitor snapshot" } },
        },
      },
      "/ai/competitors/radar": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Competitor Intelligence Radar (0-100 Authority Scores, Threat Levels, Share-of-Voice leaderboard across keywords & Geo-Grid, and gap playbook)",
          responses: { "200": { description: "Competitor radar benchmark report" } },
        },
      },
      "/ai/competitors/export": {
        get: {
          tags: ["Local SEO & AI"],
          security: [{ bearerAuth: [] }],
          summary: "Download the Competitor Intelligence Radar benchmark table as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/reviews/intelligence": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Compute 0-100 Reputation Health Score, English/Hinglish sentiment breakdown, star distribution, aspect topic tags, and urgent unreplied queue",
          responses: { "200": { description: "Reputation intelligence report" } },
        },
      },
      "/ai/reviews/export": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Export tracked reviews with sentiment, urgency, and topic tags as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/reviews/automation": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Get auto-reply rules policy and negative review escalation SLA compliance summary",
          responses: { "200": { description: "Review automation policy and SLA summary" } },
        },
        put: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Update auto-reply star threshold, tone, and negative review escalation SLA hours (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated review automation policy and SLA summary" } },
        },
      },
      "/ai/reviews/automation/run": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate pending reviews against auto-reply rules and negative review SLA, emit alerts, and draft/post replies (requires workspace.marketing.manage)",
          responses: { "200": { description: "Execution counts and SLA summary" } },
        },
      },
      "/ai/reviews/campaigns": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "List review generation campaigns, funnel conversion metrics, and private recovery feedback responses",
          responses: { "200": { description: "Campaigns, funnel responses, and summary KPIs" } },
        },
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Create a new review generation campaign with a smart rating funnel link (/r/:slug) (requires workspace.marketing.manage)",
          responses: { "201": { description: "Created review campaign" } },
        },
      },
      "/ai/reviews/campaigns/{id}": {
        patch: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Update review campaign status, happy-star threshold, channel, or custom prompt (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated review campaign" } },
        },
        delete: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a review generation campaign (requires workspace.marketing.manage)",
          responses: { "200": { description: "Campaign deleted" } },
        },
      },
      "/ai/reviews/campaigns/{id}/dispatch": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Send WhatsApp review invites with the campaign's smart funnel link to recent customers (30-day deduplication, requires workspace.marketing.manage)",
          responses: { "200": { description: "Dispatch count and funnel URL" } },
        },
      },
      "/ai/reviews/funnel-responses/{id}/resolve": {
        patch: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Mark a customer's private recovery feedback as resolved (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated feedback item" } },
        },
      },
      "/ai/reviews/qr-kit": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Get QR Poster Studio formats (A4 Poster, A5 Tent, 4x6 Standee, 3x3 Sticker), themes, languages, and active smart funnel targets",
          responses: { "200": { description: "QR kit catalog and workspace targets" } },
        },
      },
      "/ai/reviews/qr-kit/export": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Render and export a print/PDF-ready single or multi-up HTML counter signage kit with strict CSP",
          responses: { "200": { description: "Printable HTML kit download" } },
        },
      },
      "/ai/reviews/templates": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "List multilingual review reply templates, workspace brand voice profile, and supported {{variables}}",
          responses: { "200": { description: "Reply templates and brand voice settings" } },
        },
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Create a reusable multilingual review reply template (requires workspace.marketing.manage)",
          responses: { "201": { description: "Template created" } },
        },
      },
      "/ai/reviews/templates/seed": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Seed curated Hinglish, Hindi, and English starter review reply templates (requires workspace.marketing.manage)",
          responses: { "201": { description: "Templates seeded" } },
        },
      },
      "/ai/reviews/templates/{id}": {
        patch: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Update a review reply template (requires workspace.marketing.manage)",
          responses: { "200": { description: "Template updated" } },
        },
        delete: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a review reply template (requires workspace.marketing.manage)",
          responses: { "200": { description: "Template deleted" } },
        },
      },
      "/ai/reviews/templates/{id}/apply": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Interpolate a reply template with workspace brand voice guardrails and optionally draft it onto a GoogleReview (requires workspace.marketing.manage)",
          responses: { "200": { description: "Rendered reply and updated review" } },
        },
      },
      "/ai/reviews/brand-voice": {
        put: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Save workspace Review Brand Voice rules (default language, tone, signature, escalation phone, emoji toggle, forbidden phrases) (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated brand voice configuration" } },
        },
      },
      "/ai/reviews/widget": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Get embeddable review widget configuration, curated preview payload, and copy-ready HTML iframe, JS loader, SVG trust badge, and JSON feed snippets",
          responses: { "200": { description: "Widget config, live payload, and embed snippets" } },
        },
        put: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Update review widget layout, theme, rating filters, pinned reviews, and storefront social proof visibility (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated widget configuration and snippets" } },
        },
      },
      "/ai/reviews/platforms": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Get cross-platform reputation rollup (Google, Justdial, Facebook, IndiaMART, Zomato, Swiggy, Practo, TripAdvisor, Direct) with weighted average rating and per-platform response rates",
          responses: { "200": { description: "Multi-platform review rollup and platform connections" } },
        },
        put: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Connect or update a review platform profile URL and tracking status (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated platform connections and rollup" } },
        },
      },
      "/ai/reviews/import": {
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Bulk-import reviews from Justdial, Facebook, Zomato, Swiggy, IndiaMART, Practo, or TripAdvisor via CSV or JSON with deterministic SHA-256 deduplication (requires workspace.marketing.manage)",
          responses: { "201": { description: "Import summary with imported count, skipped duplicates, and row errors" } },
        },
      },
      "/ai/reviews/benchmark": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Compute 7d/30d/90d review velocity, 6-month trend series, reply speed, 5-star target projections, and Bayesian competitor review benchmarking leaderboard",
          responses: { "200": { description: "Review velocity analytics and competitor benchmark report" } },
        },
      },
      "/ai/reviews/benchmark/goal": {
        put: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Update monthly review velocity target and target star rating goal (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated velocity goal and recalculated benchmark report" } },
        },
      },
      "/ai/reviews/benchmark/export": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Download the competitor review benchmark leaderboard as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/reviews/executive-report": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Synthesize all Stage 07 Reputation Engines into a weighted 5-pillar Executive Reputation Report with optional white-label branding",
          responses: { "200": { description: "Executive reputation report JSON payload" } },
        },
      },
      "/ai/reviews/executive-report/export": {
        get: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Download the white-label Executive Reputation Report as print/PDF-ready HTML or Markdown",
          responses: { "200": { description: "HTML or Markdown report download" } },
        },
        post: {
          tags: ["Reviews & Reputation"],
          security: [{ bearerAuth: [] }],
          summary: "Render and export a customized white-label Executive Reputation Report (print/PDF-ready HTML with strict CSP or Markdown)",
          responses: { "200": { description: "HTML or Markdown report download" } },
        },
      },
      "/ai/brand-dna": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Get workspace Brand Kit & Content DNA profile (voice tone, colors, poster theme, audience, USPs, offers, hashtags, CTAs, banned words), completeness score, and compiled AI prompt memory",
          responses: { "200": { description: "Brand DNA profile and completeness score" } },
        },
        put: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Update workspace Brand Kit & Content DNA profile with audit logging (requires workspace.marketing.manage)",
          responses: { "200": { description: "Saved Brand DNA profile and completeness score" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/brand-dna/audit-copy": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Audit a social caption and hashtags against the workspace Brand DNA guardrails (banned words, emoji density, brand hashtag alignment)",
          responses: { "200": { description: "Brand copy audit score, violations, and suggestions" } },
        },
      },
      "/ai/copy-studio/meta": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Get supported multi-channel copywriting specs (GBP, IG/FB, WhatsApp, Local Ad, Micro-Blog), goals, languages, and active Brand DNA status",
          responses: { "200": { description: "Copy studio metadata" } },
        },
      },
      "/ai/copy-studio/generate": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a Brand-DNA-aligned multi-channel copy pack across 1-5 channels with per-channel compliance scoring and Markdown export",
          responses: { "200": { description: "Evaluated multi-channel copy pack" }, "402": { description: "Insufficient AI credits" } },
        },
      },
      "/ai/copy-studio/save-draft": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Save a generated copy variant directly into the native channel queue (GooglePost, WhatsApp Campaign, or SocialPost Library; requires workspace.marketing.manage)",
          responses: { "201": { description: "Draft saved to native destination" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/poster-studio/catalog": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Get visual poster templates, multi-aspect formats (1:1, 4:5, 9:16, 4:3, 16:9), Brand DNA colors, default SVG preview, and catalog products for 1-click product cards",
          responses: { "200": { description: "Poster studio catalog and default preview" } },
        },
      },
      "/ai/poster-studio/render": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Render an XSS-safe branded SVG poster for any template, aspect ratio, or catalog product preset",
          responses: { "200": { description: "Normalized poster spec and SVG markup" } },
        },
      },
      "/ai/poster-studio/export": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Export a branded poster as crisp SVG or print/PDF-ready HTML with strict CSP headers",
          responses: { "200": { description: "SVG or printable HTML poster download" } },
        },
      },
      "/ai/campaign-calendar/events": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace custom local campaign events and upcoming 90-day Indian festivals",
          responses: { "200": { description: "Custom local events and upcoming festivals" } },
        },
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Add a custom local business event (store anniversary, local fair, seasonal launch) to the campaign calendar (requires workspace.marketing.manage)",
          responses: { "201": { description: "Local event saved" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/campaign-calendar/events/{eventId}": {
        delete: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a custom local business event from the campaign calendar (requires workspace.marketing.manage)",
          responses: { "200": { description: "Local event removed" } },
        },
      },
      "/ai/campaign-calendar/plan": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Auto-plan a 14-60 day Brand-DNA-aligned multi-channel campaign calendar merging Indian festivals, teasers, custom local events, and catalog products",
          responses: { "200": { description: "Generated campaign calendar plan with CSV and Markdown exports" } },
        },
      },
      "/ai/campaign-calendar/queue-batch": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Batch-queue up to 15 planned campaign calendar items directly into native SocialPost, GooglePost, and WhatsApp Campaign drafts (requires workspace.marketing.manage)",
          responses: { "201": { description: "Batch queue counts" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/storyboard/meta": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Get Carousel & Reel/Short storyboard formats, hook angles, interpolated Indian MSME hook templates, durations, Brand DNA status, and active catalog products",
          responses: { "200": { description: "Storyboard studio metadata and hook library" } },
        },
      },
      "/ai/storyboard/generate": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a Brand-DNA-aligned multi-slide Carousel, timecoded Reel/Short video script with voiceover pacing, or WhatsApp Status series",
          responses: { "200": { description: "Evaluated storyboard with quality score, pacing diagnostics, and Markdown brief" }, "402": { description: "Insufficient AI credits" } },
        },
      },
      "/ai/storyboard/export": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Export a storyboard or Reel shoot sheet as XSS-safe print/PDF-ready HTML (with strict CSP) or Markdown",
          responses: { "200": { description: "HTML or Markdown shoot sheet download" } },
        },
      },
      "/ai/storyboard/save-draft": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Save a generated Carousel or Reel script directly into the Post Library as a SocialPost draft (requires workspace.marketing.manage)",
          responses: { "201": { description: "Draft saved to Post Library" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/reach-optimizer/sets": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace saved reusable hashtag sets and channel hashtag policies (Instagram, Facebook, GBP, WhatsApp)",
          responses: { "200": { description: "Saved hashtag sets and channel policies" } },
        },
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Save a named reusable hashtag set to the workspace library (requires workspace.marketing.manage)",
          responses: { "201": { description: "Hashtag set saved" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/reach-optimizer/sets/{setId}": {
        delete: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a saved reusable hashtag set (requires workspace.marketing.manage)",
          responses: { "200": { description: "Hashtag set removed" } },
        },
      },
      "/ai/reach-optimizer/analyze": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a 4-tier local hashtag pyramid, local SEO keyword phrases, Reach Readiness audit, and next 5 IST peak posting slots with CSV export",
          responses: { "200": { description: "Hashtag mix, reach audit, IST timing slots, and CSV export" } },
        },
      },
      "/ai/repurpose/sources": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Get supported repurposing source types, target formats, tone shifts, languages, and recent workspace SocialPosts, 4-5 star GoogleReviews, and Products for 1-click repurposing",
          responses: { "200": { description: "Repurpose studio metadata and workspace source items" } },
        },
      },
      "/ai/repurpose/generate": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Multiply a single post, customer review, product launch, or raw announcement into 1-6 channel-adapted, tone-shifted, multilingual assets with fidelity and Brand DNA scoring",
          responses: { "200": { description: "Evaluated repurposed content pack and Markdown export" }, "402": { description: "Insufficient AI credits" } },
        },
      },
      "/ai/repurpose/save-batch": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically save 1-6 repurposed assets directly into their native destinations (GooglePost, WhatsApp Campaign, or SocialPost Library; requires workspace.marketing.manage)",
          responses: { "201": { description: "Saved batch destination counts" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/approval-queue": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace content approval queue, SLA overdue counts, reviewer comments, and revision history for SocialPosts",
          responses: { "200": { description: "Approval policy, queue KPIs, and enriched posts" } },
        },
      },
      "/ai/approval-queue/policy": {
        put: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Update workspace content approval policy (SLA hours, minimum approver role, require approval toggle; requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated approval workflow policy" }, "403": { description: "Insufficient role" } },
        },
      },
      "/ai/approval-queue/{postId}/transition": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Transition a post across DRAFT, IN_REVIEW, CHANGES_REQUESTED, or APPROVED with reviewer comment, auto-version snapshot, and role-based approval check",
          responses: { "200": { description: "Updated approval record and version snapshot" }, "400": { description: "Invalid stage transition" }, "403": { description: "Insufficient approver role" } },
        },
      },
      "/ai/approval-queue/{postId}/restore/{version}": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Restore a previous content revision snapshot onto a SocialPost and record a rollback audit trail (requires workspace.marketing.manage)",
          responses: { "200": { description: "Restored post and updated revision history" }, "404": { description: "Version not found" } },
        },
      },
      "/ai/approval-queue/export": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Export the workspace content approval queue and SLA compliance status as formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/ai/studio-report": {
        get: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Compute cross-channel Content Studio Executive Report (7/30/90d output analytics, 5-pillar Studio Health Score, content mix balance, weekly velocity, and prioritized recommendations)",
          responses: { "200": { description: "Studio executive report JSON and Markdown brief" } },
        },
      },
      "/ai/studio-report/export": {
        post: {
          tags: ["AI Content Studio"],
          security: [{ bearerAuth: [] }],
          summary: "Export a customized white-label Content Studio Executive Report as print/PDF-ready HTML (with strict CSP), formula-safe CSV, or Markdown",
          responses: { "200": { description: "White-label report file download" } },
        },
      },
      "/meta-social/status": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get Meta Graph connection state, AES-256-GCM token encryption status, OAuth readiness, and linked Facebook Page / Instagram Business Account IDs",
          responses: { "200": { description: "Meta social connection status" } },
        },
      },
      "/meta-social/oauth/start": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Start hardened Meta Graph OAuth 2.0 flow with single-use signed state nonce (requires workspace.marketing.manage)",
          responses: { "200": { description: "Meta OAuth consent URL" }, "400": { description: "Meta OAuth not configured" }, "403": { description: "Insufficient role" } },
        },
      },
      "/meta-social/health/check": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Verify Meta token health, scopes, and expiry against Meta Graph API, auto-migrating any legacy plaintext token to AES-256-GCM at rest (requires workspace.marketing.manage)",
          responses: { "200": { description: "Meta token health diagnostics" } },
        },
      },
      "/meta-social/pages": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Discover Facebook Pages and linked Instagram Business Accounts accessible by the connected Meta token with optional ?q= filter (requires workspace.marketing.manage)",
          responses: { "200": { description: "Discovered Pages and Instagram accounts" } },
        },
      },
      "/meta-social/select-page": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Link a Facebook Page and optional Instagram Business Account (encrypting its Page token at rest; requires workspace.marketing.manage)",
          responses: { "200": { description: "Linked Meta Page and Instagram account" } },
        },
      },
      "/meta-social/disconnect": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Clear stored Meta access token and Page/Instagram bindings with audit logging (requires workspace.marketing.manage)",
          responses: { "200": { description: "Disconnected Meta connection" } },
        },
      },
      "/meta-social/queue": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "List multi-channel social publishing queue with pre-flight readiness scores, exponential-backoff retry states, and per-channel delivery outcomes",
          responses: { "200": { description: "Publishing queue KPIs and enriched items" } },
        },
      },
      "/meta-social/queue/{postId}/preflight": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Run Facebook & Instagram pre-flight validation (caption length, hashtag budget, poster image requirement, and live credential checks)",
          responses: { "200": { description: "Pre-flight validation score, errors, and warnings" } },
        },
      },
      "/meta-social/queue/{postId}/retry": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Retry a failed or retrying social post immediately or re-queue it while skipping already-published channels (requires workspace.marketing.manage)",
          responses: { "200": { description: "Retry outcome and updated SocialPost" } },
        },
      },
      "/meta-social/queue/export": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export the social publishing queue and delivery diagnostics as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/meta-social/calendar": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get unified IST monthly visual publishing calendar across Facebook, Instagram, and GBP posts with collision/gap detection and unscheduled drafts",
          responses: { "200": { description: "Monthly calendar grid, collisions, KPIs, and drafts" } },
        },
      },
      "/meta-social/calendar/{postId}/reschedule": {
        patch: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Reschedule a SocialPost to a new IST timestamp with pre-flight channel validation (requires workspace.marketing.manage)",
          responses: { "200": { description: "Rescheduled SocialPost" }, "400": { description: "Pre-flight validation failed" } },
        },
      },
      "/meta-social/calendar/bulk-schedule": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Bulk auto-schedule up to 20 draft or failed SocialPosts into conflict-free IST slots (Daily, Alternate Days, Weekdays Only; requires workspace.marketing.manage)",
          responses: { "201": { description: "Scheduled slots and skipped items" } },
        },
      },
      "/meta-social/calendar/export": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export the monthly social publishing calendar as RFC 5545 iCalendar (.ics) or OWASP formula-safe CSV",
          responses: { "200": { description: "ICS or CSV calendar file download" } },
        },
      },
      "/meta-social/formats": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get multi-format social publishing specs (Single Image, 2-10 Slide Carousel, 3-90s Reel, First-Comment) and workspace format mix KPIs",
          responses: { "200": { description: "Format specs, KPIs, and recent posts with attached format metadata" } },
        },
      },
      "/meta-social/formats/validate": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run validate a Carousel, Reel video metadata, or First-Comment configuration before saving",
          responses: { "200": { description: "Validation status, errors, warnings, and normalized config" } },
        },
      },
      "/meta-social/formats/{postId}": {
        put: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Attach or update Carousel slides, Reel video metadata, and First-Comment scheduling on a draft or scheduled SocialPost (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated multi-format configuration" }, "400": { description: "Validation failed or post already published" } },
        },
      },
      "/meta-social/inbox": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "List unified Facebook & Instagram comment inbox with sentiment/intent triage, high-intent lead counts, and response rate KPIs",
          responses: { "200": { description: "Engagement inbox KPIs and filtered comments" } },
        },
      },
      "/meta-social/inbox/sync": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Sync recent comments from published Facebook & Instagram posts, classify sentiment/intent, and deduplicate into the inbox (requires workspace.marketing.manage)",
          responses: { "200": { description: "Sync summary and updated inbox" } },
        },
      },
      "/meta-social/inbox/{commentId}/draft": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a business-grounded Hinglish, Hindi, or English reply draft tailored to comment intent (requires workspace.marketing.manage)",
          responses: { "200": { description: "Generated reply draft and updated comment" } },
        },
      },
      "/meta-social/inbox/{commentId}/reply": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Publish a reply to a Facebook or Instagram comment via Meta Graph API and mark it REPLIED (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated comment with reply metadata" } },
        },
      },
      "/meta-social/inbox/{commentId}/status": {
        patch: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Update comment triage status (OPEN, HIDDEN, REPLIED; requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated comment status" } },
        },
      },
      "/meta-social/inbox/export": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export the Social Engagement Inbox with sentiment and intent tags as OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/meta-social/analytics": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get 7/30/90-day social post performance analytics (reach, impressions, likes, comments, shares, saves, period-over-period deltas, channel & format benchmarks, and top posts)",
          responses: { "200": { description: "Social performance analytics report" } },
        },
      },
      "/meta-social/analytics/sync": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Sync live Meta Graph API (or mock) reach and engagement insights onto recent published Facebook & Instagram posts (requires workspace.marketing.manage)",
          responses: { "200": { description: "Synced post count" } },
        },
      },
      "/meta-social/analytics/export": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export published social post performance metrics as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/meta-social/evergreen": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get evergreen content recycling policy, eligible non-seasonal post candidates with scores, and synced Link-in-Bio storefront preview",
          responses: { "200": { description: "Evergreen policy, KPIs, candidates, and Link-in-Bio payload" } },
        },
      },
      "/meta-social/evergreen/policy": {
        put: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Update evergreen content recycling rules (cooldown days, max recycles, IST slot hour) and Instagram/Facebook Link-in-Bio headline & custom links (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated evergreen policy" } },
        },
      },
      "/meta-social/evergreen/recycle": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Clone and schedule up to 10 eligible evergreen posts into upcoming IST slots with rotated caption hooks and recycle counters (requires workspace.marketing.manage)",
          responses: { "201": { description: "Recycled post schedule summary" } },
        },
      },
      "/meta-social/benchmarks": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Get hashtag reach/engagement ROI attribution, statistically scored Variant A vs B post experiments, and local social competitor cadence/engagement benchmarks",
          responses: { "200": { description: "Hashtag attribution, A/B experiments, and competitor benchmarks" } },
        },
      },
      "/meta-social/benchmarks/competitors": {
        put: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Save up to 10 tracked local Instagram/Facebook competitors for cadence and engagement benchmarking (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated competitor list" } },
        },
      },
      "/meta-social/benchmarks/experiments": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Create a controlled Variant A vs Variant B social post experiment (HOOK, FORMAT, TIME_SLOT, HASHTAGS, CTA; requires workspace.marketing.manage)",
          responses: { "201": { description: "Created A/B experiment" } },
        },
      },
      "/meta-social/benchmarks/experiments/{experimentId}": {
        delete: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a saved social A/B experiment (requires workspace.marketing.manage)",
          responses: { "200": { description: "Experiment deleted" } },
        },
      },
      "/meta-social/benchmarks/export": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export per-hashtag reach and engagement ROI attribution as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/meta-social/executive-report": {
        get: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Synthesize all Stage 09 Social Publishing engines into a 5-pillar Executive Health Score (0-100), KPIs, highlights, risks, and priority next actions",
          responses: { "200": { description: "Social executive report payload" } },
        },
      },
      "/meta-social/executive-report/export": {
        post: {
          tags: ["Social Media Publishing"],
          security: [{ bearerAuth: [] }],
          summary: "Export a white-label Social Media Executive Report as print/PDF-ready HTML (with strict CSP) or structured Markdown",
          responses: { "200": { description: "HTML or Markdown executive report download" } },
        },
      },
      "/public/bio/{slug}": {
        get: {
          tags: ["Public"],
          summary: "Public mobile-first Instagram & Facebook Link-in-Bio storefront JSON feed (store catalog link, WhatsApp order link, Maps, Reviews, featured products, and recent posts)",
          responses: { "200": { description: "Link-in-Bio storefront payload" }, "404": { description: "Bio storefront not found" } },
        },
      },
      "/public/review-funnel/{slug}": {
        get: {
          tags: ["Public"],
          summary: "Fetch public smart review funnel branding, threshold, and prompt for /r/:slug",
          responses: { "200": { description: "Funnel configuration" }, "404": { description: "Review link not found" } },
        },
      },
      "/public/review-funnel/{slug}/submit": {
        post: {
          tags: ["Public"],
          summary: "Submit a 1-5 star rating on a smart review funnel (redirects happy customers to Google or captures private recovery feedback)",
          responses: { "201": { description: "Funnel route decision and redirect URL or confirmation" } },
        },
      },
      "/public/review-widget/{slug}": {
        get: {
          tags: ["Public"],
          summary: "Public JSON review widget feed (summary rating, trust label, and curated reviews) for headless storefronts and apps",
          responses: { "200": { description: "Curated review widget JSON payload" }, "404": { description: "Widget disabled or business not found" } },
        },
      },
      "/public/review-widget/{slug}/embed": {
        get: {
          tags: ["Public"],
          summary: "Public XSS-safe embeddable HTML review widget for iframes (Grid, Carousel, List, Compact Badge, Floating Pill)",
          responses: { "200": { description: "Self-contained HTML widget" }, "404": { description: "Widget disabled or business not found" } },
        },
      },
      "/public/review-widget/{slug}/badge.svg": {
        get: {
          tags: ["Public"],
          summary: "Public SVG Google Review Trust Badge image for website footers, email signatures, and landing pages",
          responses: { "200": { description: "SVG trust badge image" }, "404": { description: "Widget disabled or business not found" } },
        },
      },
      "/support/tickets": {
        get: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "List support tickets for current user with customer-safe SLA target, last message preview, and awaiting-reply flag",
          parameters: [
            { name: "status", in: "query", schema: { type: "string", enum: ["ALL", "ACTIVE", "AWAITING_REPLY", "CLOSED"], default: "ALL" } },
            { name: "q", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Enriched support tickets list" } },
        },
        post: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Create a new support ticket",
          responses: { "201": { description: "Ticket created" } },
        },
      },
      "/support/tickets/{id}": {
        get: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Get a support ticket and its public two-way message thread (internal notes stripped)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Support ticket detail and public messages" }, "404": { description: "Support ticket not found" } },
        },
      },
      "/support/tickets/{id}/messages": {
        post: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Send a customer reply on a support ticket thread (auto-reopens if closed/resolved/waiting)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "201": { description: "Reply created" }, "404": { description: "Support ticket not found" } },
        },
      },
      "/support/tickets/{id}/status": {
        patch: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Close or reopen a customer support ticket with audit logging",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Ticket status updated" }, "404": { description: "Support ticket not found" } },
        },
      },
      "/support/kb": {
        get: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Search published Knowledge Base articles, categories, and interactive guided walkthroughs",
          parameters: [
            { name: "category", in: "query", schema: { type: "string" } },
            { name: "q", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Knowledge base articles, walkthroughs, and summary" } },
        },
      },
      "/support/kb/{slug}/feedback": {
        post: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Record helpful / not-helpful feedback vote on a published Knowledge Base article",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Feedback recorded" }, "404": { description: "Article not found" } },
        },
      },
      "/admin/kb": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "List all Knowledge Base articles (including drafts), walkthroughs, and helpfulness KPIs",
          responses: { "200": { description: "Admin knowledge base overview" } },
        },
      },
      "/admin/kb/articles": {
        post: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Create or upsert a Knowledge Base article with audit logging",
          responses: { "200": { description: "Article updated" }, "201": { description: "Article created" } },
        },
      },
      "/admin/kb/articles/{slug}": {
        delete: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a Knowledge Base article by slug with audit logging",
          parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Article deleted" }, "404": { description: "Article not found" } },
        },
      },
      "/admin/kb/export": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Export Knowledge Base articles and helpfulness metrics as OWASP formula-safe CSV",
          responses: { "200": { description: "CSV download" } },
        },
      },
      "/support/announcements": {
        get: {
          tags: ["Support"],
          security: [{ bearerAuth: [] }],
          summary: "Get active maintenance banner, plan-targeted announcements, and published changelog entries",
          responses: { "200": { description: "Active notices and changelog" } },
        },
      },
      "/admin/announcements": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "List maintenance banner config, all announcements, changelog entries, and KPIs",
          responses: { "200": { description: "Admin announcements store" } },
        },
      },
      "/admin/announcements/maintenance": {
        put: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Update the global maintenance banner configuration with audit logging",
          responses: { "200": { description: "Maintenance banner updated" } },
        },
      },
      "/admin/announcements/items": {
        post: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Create or upsert an in-app platform announcement with audit logging",
          responses: { "200": { description: "Announcement updated" }, "201": { description: "Announcement created" } },
        },
      },
      "/admin/announcements/items/{id}": {
        delete: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Delete an in-app platform announcement by ID with audit logging",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Announcement deleted" } },
        },
      },
      "/admin/announcements/changelog": {
        post: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Create or upsert a product changelog entry with audit logging",
          responses: { "200": { description: "Changelog updated" }, "201": { description: "Changelog created" } },
        },
      },
      "/admin/announcements/changelog/{id}": {
        delete: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a product changelog entry by ID with audit logging",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Changelog deleted" } },
        },
      },
      "/admin/announcements/export": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Export announcements and changelog entries as OWASP formula-safe CSV",
          responses: { "200": { description: "CSV download" } },
        },
      },
      "/admin/posture": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Get Stage 16 Super Admin & Support posture score (10 controls) and live QA verification checks",
          responses: { "200": { description: "Admin support posture and QA verification results" } },
        },
      },
      "/admin/posture/export": {
        get: {
          tags: ["Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Export Stage 16 posture matrix and QA verification checks as OWASP formula-safe CSV",
          responses: { "200": { description: "CSV download" } },
        },
      },
      "/push/devices": {
        get: {
          tags: ["Push Notifications"],
          security: [{ bearerAuth: [] }],
          summary: "List registered Expo/FCM/APNs mobile push devices, notification preferences, and Expo dispatch mode",
          responses: { "200": { description: "Push devices, preferences, and dispatch summary" } },
        },
        post: {
          tags: ["Push Notifications"],
          security: [{ bearerAuth: [] }],
          summary: "Register or refresh an Expo/FCM/APNs push notification device token for the signed-in user",
          responses: { "201": { description: "Device token registered" }, "400": { description: "Invalid push token" } },
        },
      },
      "/push/devices/{deviceId}": {
        delete: {
          tags: ["Push Notifications"],
          security: [{ bearerAuth: [] }],
          summary: "Unregister a push notification device token belonging to the signed-in user",
          parameters: [{ name: "deviceId", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Device unregistered" }, "404": { description: "Device not found" } },
        },
      },
      "/push/preferences": {
        put: {
          tags: ["Push Notifications"],
          security: [{ bearerAuth: [] }],
          summary: "Update push notification master toggle, category toggles, and IST quiet-hours window",
          responses: { "200": { description: "Updated push notification preferences" } },
        },
      },
      "/push/test": {
        post: {
          tags: ["Push Notifications"],
          security: [{ bearerAuth: [] }],
          summary: "Send a test push notification with deep-link payload to registered devices (live Expo Push or mock mode)",
          responses: { "200": { description: "Push dispatch ticket summary and stale-token cleanup result" } },
        },
      },
      "/whatsapp/status": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get workspace WhatsApp Cloud API connection state, AES-256-GCM token encryption status, webhook HMAC readiness score, and template registry KPIs",
          responses: { "200": { description: "WhatsApp Cloud status, webhook readiness, and template summary" } },
        },
      },
      "/whatsapp/config": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Save workspace WhatsApp Cloud API credentials (encrypting the System User access token with AES-256-GCM at rest; requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated WhatsApp Cloud connection metadata" }, "403": { description: "Insufficient role" } },
        },
      },
      "/whatsapp/health/check": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Verify live WhatsApp Cloud phone number health, display name, and quality rating against Meta Graph API (requires workspace.marketing.manage)",
          responses: { "200": { description: "Health check diagnostics and updated connection state" } },
        },
      },
      "/whatsapp/disconnect": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Clear workspace-scoped encrypted WhatsApp Cloud credentials and revert to platform defaults (requires workspace.marketing.manage)",
          responses: { "200": { description: "Disconnected workspace WhatsApp credentials" } },
        },
      },
      "/whatsapp/templates": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace Meta-compliant WhatsApp message templates with optional category, status, and search filters",
          responses: { "200": { description: "Template summary KPIs and filtered template list" } },
        },
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Create and validate a Meta-compliant WhatsApp message template (snake_case name, sequential {{1}}..{{N}} variables; requires workspace.marketing.manage)",
          responses: { "201": { description: "Created template and validation warnings" }, "400": { description: "Validation failed" }, "409": { description: "Duplicate template name" } },
        },
      },
      "/whatsapp/templates/seed": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Seed 4 curated Indian MSME WhatsApp starter templates (order confirmation, payment reminder, festive offer, review request; requires workspace.marketing.manage)",
          responses: { "201": { description: "Seeded template count and updated registry" } },
        },
      },
      "/whatsapp/templates/{templateId}": {
        patch: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update a WhatsApp template's body, header, footer, sample parameters, or approval status (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated template" }, "404": { description: "Template not found" } },
        },
        delete: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a WhatsApp template from the workspace registry (requires workspace.marketing.manage)",
          responses: { "200": { description: "Template deleted" }, "404": { description: "Template not found" } },
        },
      },
      "/whatsapp/templates/{templateId}/test": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Interpolate template variables and send a live or mock WhatsApp template test message to an Indian phone number, logging to MessageLog (requires workspace.marketing.manage)",
          responses: { "200": { description: "Delivery result, rendered preview, and wa.me fallback link" } },
        },
      },
      "/whatsapp/inbox": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "List two-way WhatsApp conversation threads with live 24-hour Meta session window countdowns, intent tags, unread counts, and KPIs",
          responses: { "200": { description: "Inbox KPIs and enriched conversation threads" } },
        },
      },
      "/whatsapp/inbox/simulate-inbound": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Seed demo Indian MSME inbound inquiries or log a custom inbound customer WhatsApp message into the two-way inbox (requires workspace.marketing.manage)",
          responses: { "201": { description: "Updated inbox KPIs and threads" } },
        },
      },
      "/whatsapp/inbox/{threadId}/draft": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Generate a business-grounded Hinglish, Hindi, or English AI smart reply draft tailored to the thread's detected intent (requires workspace.marketing.manage)",
          responses: { "200": { description: "Generated reply draft and updated thread" } },
        },
      },
      "/whatsapp/inbox/{threadId}/reply": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Send a WhatsApp reply enforcing Meta's 24-hour session window (free-form text while open, approved template required when expired) and opt-out protection (requires workspace.marketing.manage)",
          responses: { "200": { description: "Delivery result, updated thread, and wa.me link" }, "400": { description: "24h window expired without template or opted-out contact" } },
        },
      },
      "/whatsapp/inbox/{threadId}/status": {
        patch: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update conversation thread status (OPEN, PENDING, RESOLVED) or mark messages as read (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated conversation thread" } },
        },
      },
      "/whatsapp/inbox/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export two-way WhatsApp conversation threads and 24-hour session window statuses as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/compliance": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get WhatsApp broadcast compliance policy (IST quiet hours, weekly frequency cap, batch pacing), live IST quiet-hours status, compliance score, and STOP/opt-out suppression registry",
          responses: { "200": { description: "Compliance policy, live IST quiet hours, and opt-out registry" } },
        },
      },
      "/whatsapp/compliance/policy": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update IST quiet hours, opt-out enforcement, weekly frequency cap, and batch pacing settings (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated compliance policy and score" } },
        },
      },
      "/whatsapp/compliance/opt-outs": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Add a phone number to the workspace WhatsApp opt-out suppression registry (requires workspace.marketing.manage)",
          responses: { "201": { description: "Updated opt-out registry" } },
        },
      },
      "/whatsapp/compliance/opt-outs/{phone}": {
        delete: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a phone number from the opt-out suppression registry (re-subscribe; requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated opt-out registry" }, "404": { description: "Entry not found" } },
        },
      },
      "/whatsapp/compliance/segment-preview": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate a smart broadcast segment (ALL, DUE, TAG, HIGH_VALUE, NEW_30D, INACTIVE_60D) against live opt-out suppression, 7-day frequency caps, and IST batch pacing",
          responses: { "200": { description: "Eligible count, suppression breakdown, pacing schedule, and sample recipients" } },
        },
      },
      "/whatsapp/compliance/opt-outs/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export the WhatsApp opt-out suppression registry as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/chatbot": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get WhatsApp chatbot master settings, IST business hours, live open/away status, and prioritized keyword auto-responder flows",
          responses: { "200": { description: "Chatbot summary, settings, and flows" } },
        },
      },
      "/whatsapp/chatbot/settings": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update chatbot master toggle, welcome message, IST business hours, away message, and cooldown minutes (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated chatbot settings and summary" } },
        },
      },
      "/whatsapp/chatbot/flows": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Create a prioritized keyword auto-responder flow with CONTAINS/EXACT/STARTS_WITH matching and dynamic store tokens (requires workspace.marketing.manage)",
          responses: { "201": { description: "Created chatbot flow and updated flow list" } },
        },
      },
      "/whatsapp/chatbot/flows/seed": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Seed 4 curated Indian MSME WhatsApp chatbot flows (Catalog & Price, Order & Delivery, Timings & Address, Payment & UPI; requires workspace.marketing.manage)",
          responses: { "201": { description: "Seeded flow count and updated flow list" } },
        },
      },
      "/whatsapp/chatbot/flows/{flowId}": {
        patch: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update or toggle a WhatsApp chatbot keyword auto-responder flow (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated flow" }, "404": { description: "Flow not found" } },
        },
        delete: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a WhatsApp chatbot flow (requires workspace.marketing.manage)",
          responses: { "200": { description: "Flow deleted" }, "404": { description: "Flow not found" } },
        },
      },
      "/whatsapp/chatbot/simulate": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run test an inbound customer WhatsApp message against active keyword flows, IST away hours, and welcome rules",
          responses: { "200": { description: "Simulated match trigger, flow info, and rendered reply" } },
        },
      },
      "/whatsapp/triggers": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get all 6 WhatsApp transactional automation triggers (Order Confirmed, Order Status, Invoice, Payment Receipt, Khata Due Reminder, Low-Stock Owner Alert), live candidate counts, IST quiet-hours status, and recent automated logs",
          responses: { "200": { description: "Transactional triggers configuration, KPIs, candidates, and recent logs" } },
        },
      },
      "/whatsapp/triggers/{triggerKey}": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update a transactional automation trigger's enabled flag, message template, IST quiet-hours guardrail, opt-out compliance, cooldown hours, minimum due threshold, or owner phone (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated trigger rule and summary KPIs" } },
        },
      },
      "/whatsapp/triggers/{triggerKey}/preview": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run render a transactional WhatsApp trigger template with sample Indian MSME tokens and INR formatting",
          responses: { "200": { description: "Rendered preview text and live IST quiet-hours state" } },
        },
      },
      "/whatsapp/triggers/{triggerKey}/test": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Send a live or mock test transactional WhatsApp alert to an Indian phone number and log to MessageLog (requires workspace.marketing.manage)",
          responses: { "200": { description: "Delivery outcome, rendered message, and wa.me fallback link" } },
        },
      },
      "/whatsapp/triggers/run-due": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Execute eligible Khata due reminders and low-stock owner alerts while enforcing STOP opt-out suppression, IST quiet hours, minimum amount thresholds, and cooldown windows (requires workspace.marketing.manage)",
          responses: { "200": { description: "Sent and skipped counts for Khata reminders and low-stock alerts" } },
        },
      },
      "/whatsapp/triggers/logs/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export recent automated transactional WhatsApp alert logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/fallback": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get multi-channel communication failover policy (WhatsApp -> SMS -> Voice Call), 30d channel delivery & spend health, IST quiet-hours status, and recent failed deliveries recovery queue",
          responses: { "200": { description: "Fallback routing policy, 30d health stats, and failed queue" } },
        },
      },
      "/whatsapp/fallback/policy": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update multi-channel routing mode (RELIABILITY_FIRST, COST_OPTIMIZED, URGENT_ESCALATION), channel order, retries, unit costs, budget cap, and IST quiet-hours voice protection (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated fallback routing policy" } },
        },
      },
      "/whatsapp/fallback/simulate": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run simulate the multi-channel execution plan and min/max cost estimate for a standard or urgent dispatch",
          responses: { "200": { description: "Resolved channel steps, skipped reasons, and cost bounds" } },
        },
      },
      "/whatsapp/fallback/test-dispatch": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Execute a live or simulated-outage multi-channel failover test across WhatsApp, SMS, and Voice Call and record delivery attempts in MessageLog (requires workspace.marketing.manage)",
          responses: { "200": { description: "Multi-channel dispatch result with per-attempt trace" } },
        },
      },
      "/whatsapp/fallback/retry/{logId}": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Retry a failed MessageLog entry using the active WhatsApp -> SMS -> Voice Call failover cascade (requires workspace.marketing.manage)",
          responses: { "200": { description: "Recovery dispatch result" }, "404": { description: "Message log not found" } },
        },
      },
      "/whatsapp/fallback/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export last 30 days of multi-channel (WhatsApp, SMS, Voice Call) communication logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/commerce": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get WhatsApp Commerce settings, UPI VPA status, 0-100 Commerce Readiness audit, and Click-to-WhatsApp product cards for active catalog items",
          responses: { "200": { description: "Commerce configuration, readiness score, and product cards" } },
        },
      },
      "/whatsapp/commerce/config": {
        put: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Update WhatsApp order phone, merchant UPI VPA, payee name, delivery note, and card/cart display preferences (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated WhatsApp commerce configuration" } },
        },
      },
      "/whatsapp/commerce/cart-link": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Build a multi-item WhatsApp quick-order cart message with exact INR totals, optional UPI deep-link (upi://pay), and wa.me share URL",
          responses: { "200": { description: "Generated cart payload, total, UPI link, and WhatsApp share URLs" } },
        },
      },
      "/whatsapp/commerce/send-card": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Send a WhatsApp product card or quick-order cart/UPI payment link directly to a customer's Indian phone number and log to MessageLog (requires workspace.marketing.manage)",
          responses: { "200": { description: "Delivery result and wa.me fallback link" } },
        },
      },
      "/whatsapp/commerce/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export all active catalog products with Click-to-WhatsApp order links as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/analytics": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Get 7/30/90-day multi-channel delivery funnel, read/reply rates, IST daily volume, and broadcast campaign ROI attribution",
          responses: { "200": { description: "Communication analytics and ROI report" } },
        },
      },
      "/whatsapp/analytics/export": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export communication delivery analytics and campaign ROI attribution as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/whatsapp/executive-report": {
        get: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Synthesize all Stage 10 WhatsApp & Communication engines into a 5-pillar Executive Health Score (0-100), KPIs, channel/ROI tables, highlights, risks, and priority next actions",
          responses: { "200": { description: "Executive communication report payload" } },
        },
      },
      "/whatsapp/executive-report/export": {
        post: {
          tags: ["WhatsApp Cloud API"],
          security: [{ bearerAuth: [] }],
          summary: "Export a white-label Executive Communication Report as print/PDF-ready HTML (with strict CSP) or structured Markdown",
          responses: { "200": { description: "HTML or Markdown executive report download" } },
        },
      },
      "/crm/bootstrap": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Bootstrap default 7-stage MSME Sales Pipeline and starter tags, returning pipelines, stages, tags, leads, and weighted forecast KPIs",
          responses: { "200": { description: "CRM bootstrap snapshot" } },
        },
      },
      "/crm/leads": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "List and filter workspace CRM leads by stage, status, temperature, source, tag, or search query",
          responses: { "200": { description: "Filtered CRM leads list" } },
        },
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Create a CRM lead with automatic 0-100 scoring, customer phone matching, initial activity log, and audit trail (requires workspace.operations.write)",
          responses: { "201": { description: "Created CRM lead" }, "403": { description: "Insufficient role" } },
        },
      },
      "/crm/leads/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export workspace CRM leads as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/crm/leads/{id}": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Get full CRM lead detail including pipeline stages, linked customer, and activity timeline",
          responses: { "200": { description: "CRM lead detail" }, "404": { description: "Lead not found" } },
        },
        patch: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Update CRM lead fields or transition pipeline stage with automatic WON/LOST status and activity logging (requires workspace.operations.write)",
          responses: { "200": { description: "Updated CRM lead" } },
        },
        delete: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a CRM lead with audit logging (requires workspace.operations.write)",
          responses: { "200": { description: "Lead deleted" } },
        },
      },
      "/crm/leads/{id}/activities": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Log a NOTE, CALL, WHATSAPP, EMAIL, or TASK activity on a CRM lead (requires workspace.operations.write)",
          responses: { "201": { description: "Created lead activity" } },
        },
      },
      "/crm/board": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Get Visual Kanban Deal Pipeline columns and filtered/sorted List View leads with per-stage totals, weighted forecast, and overdue follow-up counts",
          responses: { "200": { description: "Kanban columns, filtered leads, and summary KPIs" } },
        },
      },
      "/crm/leads/bulk-move": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically move up to 50 selected CRM leads to a target pipeline stage with WON/LOST status sync, activity logs, and audit trail (requires workspace.operations.write)",
          responses: { "200": { description: "Moved and skipped counts" }, "400": { description: "Invalid stage or lead IDs" } },
        },
      },
      "/crm/pipelines/{pipelineId}/stages": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Add a custom stage to a CRM pipeline (requires workspace.operations.write)",
          responses: { "201": { description: "Created pipeline stage" } },
        },
      },
      "/crm/pipelines/{pipelineId}/stages/reorder": {
        put: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically reorder stages in a CRM pipeline (requires workspace.operations.write)",
          responses: { "200": { description: "Reordered pipeline stages" } },
        },
      },
      "/crm/pipelines/{pipelineId}/stages/{stageId}": {
        patch: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Update a CRM pipeline stage name, color, or win probability (requires workspace.operations.write)",
          responses: { "200": { description: "Updated pipeline stage" } },
        },
      },
      "/crm/tags": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace CRM tags",
          responses: { "200": { description: "CRM tags list" } },
        },
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Create or update a workspace CRM tag (requires workspace.operations.write)",
          responses: { "201": { description: "Saved CRM tag" } },
        },
      },
      "/crm/tags/{tagId}": {
        delete: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a workspace CRM tag (requires workspace.operations.write)",
          responses: { "200": { description: "Tag deleted" } },
        },
      },
      "/crm/contacts/{id}/360": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Get Unified Contact 360 Profile merging Customer master record, linked CRM deals, Invoices, Store Orders, Khata entries, WhatsApp/SMS/Call messages, Relationship Health Score, and chronological timeline",
          responses: { "200": { description: "Unified Contact 360 profile and timeline" }, "404": { description: "Contact not found" } },
        },
      },
      "/crm/contacts/{id}/360/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export a Contact 360 unified chronological timeline as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" }, "404": { description: "Contact not found" } },
        },
      },
      "/crm/leads/{id}/link-customer": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Link a CRM lead to a matching Customer by phone or create a new Customer record atomically (requires workspace.operations.write)",
          responses: { "200": { description: "Linked Customer and updated CrmLead" } },
        },
      },
      "/crm/capture": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Get multi-channel lead capture config, HTML/Microsite/Webhook embed snippets, and per-channel conversion KPIs across Web, Microsite, WhatsApp, GBP, and Lead Ads",
          responses: { "200": { description: "Capture config, channel metrics, snippets, and recent leads" } },
        },
      },
      "/crm/capture/config": {
        put: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Update multi-channel lead capture toggles, auto-customer creation, open-lead deduplication, default stage, or rotate webhook key (requires workspace.operations.write)",
          responses: { "200": { description: "Updated capture configuration" } },
        },
      },
      "/crm/capture/test": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Simulate or manually ingest a multi-channel lead into the CRM pipeline (requires workspace.operations.write)",
          responses: { "201": { description: "Captured or deduplicated CRM lead" } },
        },
      },
      "/crm/capture/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export multi-channel lead capture performance and conversion metrics as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/store/{slug}/inquire": {
        post: {
          tags: ["Public"],
          summary: "Public microsite or embedded web-form callback/enquiry capture endpoint into workspace CRM",
          responses: { "201": { description: "Enquiry captured into CRM" }, "403": { description: "Channel disabled" } },
        },
      },
      "/public/crm/capture/{slug}": {
        post: {
          tags: ["Public"],
          summary: "Authenticated webhook receiver (X-Depioro-Capture-Key) for Meta/Google Lead Ads, GBP, and external lead sources",
          responses: { "201": { description: "Lead captured or deduplicated" }, "401": { description: "Invalid capture key" } },
        },
      },
      "/crm/scoring": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate workspace CRM leads across 6 explainable scoring factors and return prioritized Next-Best-Action queue with Hinglish/English/Hindi scripts",
          responses: { "200": { description: "Scoring policy, KPIs, and prioritized evaluated leads" } },
        },
      },
      "/crm/scoring/config": {
        put: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Update AI lead scoring thresholds, factor weights, stale SLA, and script language (requires workspace.operations.write)",
          responses: { "200": { description: "Updated scoring policy" } },
        },
      },
      "/crm/scoring/rescore": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Batch-rescore open CRM leads and sync scores & temperatures in database with audit logging (requires workspace.operations.write)",
          responses: { "200": { description: "Updated and evaluated counts" } },
        },
      },
      "/crm/scoring/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export AI lead scores and Next-Best-Action recommendations as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/crm/segments": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "List built-in and custom Smart Audience Segments evaluated across deduplicated CRM Leads & Customers",
          responses: { "200": { description: "Total unique contacts and evaluated segments" } },
        },
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Create a custom multi-condition Smart Audience Segment (requires workspace.operations.write)",
          responses: { "201": { description: "Created and evaluated smart segment" } },
        },
      },
      "/crm/segments/{segmentId}": {
        delete: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a custom Smart Audience Segment (requires workspace.operations.write)",
          responses: { "200": { description: "Segment deleted" } },
        },
      },
      "/crm/segments/{segmentId}/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export matching Smart Audience Segment contacts as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/crm/tasks": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "List CRM follow-up tasks bucketed by IST agenda (OVERDUE, TODAY, UPCOMING, COMPLETED) with KPI summary and Google/Outlook/ICS calendar sync links",
          responses: { "200": { description: "Follow-up tasks, summary KPIs, and calendar feed URL" } },
        },
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Create a CRM follow-up task and sync earliest pending due date onto linked CrmLead (requires workspace.operations.write)",
          responses: { "201": { description: "Created enriched follow-up task" } },
        },
      },
      "/crm/tasks/{taskId}": {
        patch: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Update, complete, reopen, or snooze a CRM follow-up task with lead activity & nextFollowUpAt sync (requires workspace.operations.write)",
          responses: { "200": { description: "Updated follow-up task" }, "404": { description: "Task not found" } },
        },
        delete: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a CRM follow-up task and recalculate linked lead nextFollowUpAt (requires workspace.operations.write)",
          responses: { "200": { description: "Task deleted" } },
        },
      },
      "/crm/tasks/sync-from-leads": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Idempotently import scheduled nextFollowUpAt dates from open CRM leads into the Follow-Up Tasks queue (requires workspace.operations.write)",
          responses: { "201": { description: "Imported follow-up task count" } },
        },
      },
      "/crm/tasks/calendar/rotate-token": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Rotate the private token used for the live .ics calendar subscription feed (requires workspace.operations.write)",
          responses: { "200": { description: "New calendar subscription URL" } },
        },
      },
      "/crm/tasks/calendar.ics": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Download all pending CRM follow-up tasks as an RFC 5545 iCalendar (.ics) file with VALARM reminders",
          responses: { "200": { description: "iCalendar .ics download" } },
        },
      },
      "/crm/tasks/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export CRM follow-up tasks as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/public/crm/calendar/{slug}.ics": {
        get: {
          tags: ["Public"],
          summary: "Live RFC 5545 iCalendar (.ics) subscription feed for Google Calendar, Apple Calendar, and Outlook (authenticated via private ?token= query parameter)",
          responses: { "200": { description: "iCalendar .ics subscription feed" }, "401": { description: "Invalid calendar token" } },
        },
      },
      "/crm/import/template": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Download a ready-to-use sample CSV template for bulk CRM lead import",
          responses: { "200": { description: "Sample CSV template download" } },
        },
      },
      "/crm/import/preview": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Parse CSV/Excel TSV/semicolon data (up to 500 rows), auto-map columns, normalize Indian phones, and preview 3-way deduplication",
          responses: { "200": { description: "Parsed preview rows, auto-detected column mapping, and duplicate counts" } },
        },
      },
      "/crm/import/commit": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Commit validated bulk CSV/Excel leads into a target CRM stage using SKIP, MERGE, or CREATE_ANYWAY deduplication policy (requires workspace.operations.write)",
          responses: { "201": { description: "Created, merged, skipped, and invalid row counts" } },
        },
      },
      "/crm/duplicates": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Scan workspace CRM leads for duplicate phone or email clusters and recommend canonical primary records",
          responses: { "200": { description: "Duplicate lead clusters and scan metrics" } },
        },
      },
      "/crm/duplicates/merge": {
        post: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Atomically merge duplicate CRM leads into a canonical primary lead, preserving activities, tags, and customer links (requires workspace.operations.write)",
          responses: { "200": { description: "Merged count and updated primary lead" } },
        },
      },
      "/crm/attribution": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Compute multi-channel CRM revenue attribution uniting won deals with downstream customer paid invoices & store orders, ROAS, CAC, 6-month IST trend, and stage funnel (?days=30|90|365|all)",
          responses: { "200": { description: "Revenue attribution & channel ROI report" } },
        },
      },
      "/crm/attribution/spend": {
        put: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Save per-channel marketing spend (paise) used to compute live ROAS and Cost per Won Deal (CAC) (requires workspace.operations.write)",
          responses: { "200": { description: "Saved channel spend configuration" } },
        },
      },
      "/crm/attribution/export": {
        get: {
          tags: ["CRM & Leads"],
          security: [{ bearerAuth: [] }],
          summary: "Export channel revenue attribution, win rates, ROAS, and CAC as an OWASP formula-safe CSV (?days=30|90|365|all)",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "List workspace event-driven MarketingWorkflows, portfolio KPI summary, and trigger/step catalog",
          responses: { "200": { description: "Workflows list, summary KPIs, and catalog" } },
        },
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Create a new event-driven MarketingWorkflow with validated steps, trigger filters, daily caps, and IST quiet hours (requires workspace.marketing.manage)",
          responses: { "201": { description: "Created workflow" }, "400": { description: "Invalid step or trigger config" } },
        },
      },
      "/workflows/{id}": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get a single MarketingWorkflow along with its 25 most recent WorkflowRuns and step logs",
          responses: { "200": { description: "Workflow detail with runs" }, "404": { description: "Workflow not found" } },
        },
        patch: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Update a MarketingWorkflow's status, trigger config, steps, or frequency caps (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated workflow" } },
        },
        delete: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a MarketingWorkflow and its run history (requires workspace.marketing.manage)",
          responses: { "200": { description: "Workflow deleted" } },
        },
      },
      "/workflows/{id}/trigger": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Manually trigger or dry-run test a MarketingWorkflow with sample or real contact payload and return step-by-step execution logs (requires workspace.marketing.manage)",
          responses: { "201": { description: "Executed WorkflowRun with step logs" } },
        },
      },
      "/workflows/{id}/duplicate": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Clone an existing MarketingWorkflow into a new DRAFT copy for safe visual editing (requires workspace.marketing.manage)",
          responses: { "201": { description: "Duplicated workflow" }, "404": { description: "Workflow not found" } },
        },
      },
      "/workflows/validate": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Lint an unsaved or saved workflow blueprint (0-100 health score, errors, best-practice warnings) and return its visual node-and-edge graph projection",
          responses: { "200": { description: "Blueprint validation report and visual graph" } },
        },
      },
      "/workflows/simulate": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Run a zero-write in-memory dry-run path simulation of a visual workflow draft with rendered WhatsApp/SMS previews and condition branch outcomes",
          responses: { "200": { description: "Simulation traces, validation report, and visual graph" } },
        },
      },
      "/workflows/recipes": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "List prebuilt Indian MSME Local Growth Recipes with vertical recommendations, installed status, category/search filtering, and supported languages",
          responses: { "200": { description: "Growth recipe catalog and summary counts" } },
        },
      },
      "/workflows/recipes/{key}/install": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "1-click install a prebuilt Local Growth Recipe into the workspace in Hinglish, English, or Hindi as DRAFT or ACTIVE (requires workspace.marketing.manage)",
          responses: { "201": { description: "Installed MarketingWorkflow and blueprint validation report" }, "404": { description: "Recipe not found" } },
        },
      },
      "/workflows/occasions": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get Birthday, Anniversary & Indian Festival auto-offer journey settings, upcoming 30-day occasion calendar, customer special dates, and recent dispatch logs",
          responses: { "200": { description: "Occasion journeys config, summary, upcoming calendar, and customer dates" } },
        },
      },
      "/workflows/occasions/config": {
        put: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Update Birthday, Anniversary, and Indian Festival auto-offer settings (enable/disable, discount %, lead days, coupon prefix, language, template; requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated occasion journeys config" } },
        },
      },
      "/workflows/occasions/customer-dates": {
        put: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Save or clear a customer's birthday and anniversary dates (YYYY-MM-DD or MM-DD) for automated occasion offers (requires workspace.marketing.manage)",
          responses: { "200": { description: "Saved customer special dates" }, "404": { description: "Customer not found" } },
        },
      },
      "/workflows/occasions/run": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run preview or dispatch due Birthday, Anniversary, and Festival WhatsApp auto-offers with deterministic per-customer coupon codes and yearly deduplication (requires workspace.marketing.manage)",
          responses: { "201": { description: "Dispatched or previewed occasion offers" } },
        },
      },
      "/workflows/occasions/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export Birthday, Anniversary & Festival auto-offer dispatch logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/responder": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get Missed-Call Text-Back & Abandoned Inquiry Auto-Responder config, IST business-hours status, pending stale inquiries, KPIs, and recent events",
          responses: { "200": { description: "Responder config, KPIs, pending inquiries, and recent events" } },
        },
      },
      "/workflows/responder/config": {
        put: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Update IST business hours, missed-call text-back templates/cooldowns, and abandoned inquiry staleness thresholds (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated responder configuration" } },
        },
      },
      "/workflows/responder/missed-call": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Log or dry-run simulate a missed call, route in-hours vs after-hours IST text-back with per-caller cooldown, optionally auto-create CRM lead & notify owner (requires workspace.marketing.manage)",
          responses: { "201": { description: "Responder event and optional created CRM lead ID" } },
        },
      },
      "/workflows/responder/recover-abandoned": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run preview or send one-time WhatsApp recovery nudges to stale uncontacted open CRM inquiries and log CrmLeadActivity (requires workspace.marketing.manage)",
          responses: { "201": { description: "Recovered count, skip breakdown, and responder events" } },
        },
      },
      "/workflows/responder/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export Missed-Call Text-Back and Abandoned Inquiry recovery logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/drips": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get Lead Nurture Drip Sequences, active enrollments, due steps, pending auto-exits, KPIs, and recent dispatch logs",
          responses: { "200": { description: "Drip sequences dashboard payload" } },
        },
      },
      "/workflows/drips/sequences": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Create or update a multi-step WhatsApp/SMS Lead Nurture Drip Sequence with delayHours and auto-exit rules (requires workspace.marketing.manage)",
          responses: { "201": { description: "Saved drip sequence" } },
        },
      },
      "/workflows/drips/sequences/{seqId}": {
        delete: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a Lead Nurture Drip Sequence and its active enrollments (requires workspace.marketing.manage)",
          responses: { "200": { description: "Deleted drip sequence" } },
        },
      },
      "/workflows/drips/enroll": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Enroll up to 50 open CRM leads into a Lead Nurture Drip Sequence with duplicate & phone checks (requires workspace.marketing.manage)",
          responses: { "201": { description: "Enrollment counts and created records" } },
        },
      },
      "/workflows/drips/enrollments/{enrollmentId}/exit": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Manually exit an enrolled lead from a drip sequence (requires workspace.marketing.manage)",
          responses: { "200": { description: "Enrollment exited" } },
        },
      },
      "/workflows/drips/run": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run preview or dispatch due drip sequence steps respecting IST quiet hours and auto-exiting WON/LOST leads (requires workspace.marketing.manage)",
          responses: { "201": { description: "Dispatch and auto-exit summary" } },
        },
      },
      "/workflows/drips/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export Lead Nurture Drip Sequence dispatch logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/recovery": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get Automated Low-Rating Recovery config, pending 1-3 star signals from GoogleReview and ReviewFunnelResponse, SLA breach counts, cases, and KPIs",
          responses: { "200": { description: "Low-rating recovery dashboard payload" } },
        },
      },
      "/workflows/recovery/config": {
        put: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Update star threshold, SLA hours, make-good coupon settings, language, and apology template (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated recovery config" } },
        },
      },
      "/workflows/recovery/run": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Dry-run preview or launch low-rating recovery cases with apology WhatsApp dispatch, deterministic coupon codes, and owner WARNING notifications (requires workspace.marketing.manage)",
          responses: { "201": { description: "Recovery execution summary" } },
        },
      },
      "/workflows/recovery/cases/{caseId}/resolve": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Resolve a low-rating recovery case and sync linked ReviewFunnelResponse resolved state (requires workspace.marketing.manage)",
          responses: { "200": { description: "Case resolved" } },
        },
      },
      "/workflows/recovery/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export low-rating recovery cases as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/guardrails": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get global frequency capping policy, IST quiet-hours status, goal-based exit catalog, DND suppression registry, KPIs, and recent eligibility checks",
          responses: { "200": { description: "Guardrails dashboard payload" } },
        },
      },
      "/workflows/guardrails/config": {
        put: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Update daily/weekly per-contact frequency caps, minimum gap minutes, IST quiet hours, and goal-based exit triggers (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated guardrails config" } },
        },
      },
      "/workflows/guardrails/suppressions": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Add a phone number to the workspace DND / suppression registry (requires workspace.marketing.manage)",
          responses: { "201": { description: "Number added to DND registry" } },
        },
      },
      "/workflows/guardrails/suppressions/{phone}": {
        delete: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Remove a phone number from the workspace DND / suppression registry (requires workspace.marketing.manage)",
          responses: { "200": { description: "Number removed from DND registry" } },
        },
      },
      "/workflows/guardrails/check": {
        post: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate contact eligibility against DND, goal-based exit conditions, IST quiet hours, daily/weekly caps, and minimum gap cooldown using live MessageLog history (requires workspace.marketing.manage)",
          responses: { "200": { description: "Eligibility decision" } },
        },
      },
      "/workflows/guardrails/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export guardrails eligibility check logs as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/analytics": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Get 7/30/90-day automation analytics report, 5-stage conversion funnel, workflow leaderboard, journey breakdown, daily IST trend, and attributed revenue",
          responses: { "200": { description: "Automation analytics report" } },
        },
      },
      "/workflows/analytics/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export automation workflow leaderboard and journey breakdown as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/workflows/runs": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "List recent WorkflowRuns across the workspace with optional workflowId and status filters",
          responses: { "200": { description: "Workflow runs with step logs" } },
        },
      },
      "/workflows/runs/export": {
        get: {
          tags: ["Marketing Automation"],
          security: [{ bearerAuth: [] }],
          summary: "Export recent WorkflowRuns as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/orchestrator": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Agentic Orchestration state: typed Tool Registry, autonomy policy, persistent workspace memory, and pending approval gate queue",
          responses: { "200": { description: "Agent orchestrator state and summary" } },
        },
      },
      "/agents/orchestrator/policy": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update agent autonomy mode, daily auto-execution budget, owner gate notifications, and enabled tools (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated orchestrator policy" } },
        },
      },
      "/agents/orchestrator/memory": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Save or update a persistent workspace agent memory fact (GOAL, PREFERENCE, CONSTRAINT, AUDIENCE, OFFER; requires workspace.marketing.manage)",
          responses: { "201": { description: "Saved agent memory entry" } },
        },
      },
      "/agents/orchestrator/memory/{memoryId}": {
        delete: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Delete a workspace agent memory entry (requires workspace.marketing.manage)",
          responses: { "200": { description: "Deleted memory entry" }, "404": { description: "Memory entry not found" } },
        },
      },
      "/agents/orchestrator/propose": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Evaluate an agent tool action against the Tool Registry and approval gates (auto-executes eligible low/medium actions or queues for approval; requires workspace.marketing.manage)",
          responses: { "201": { description: "Proposal and approval gate decision" }, "403": { description: "Tool disabled or orchestrator paused" } },
        },
      },
      "/agents/orchestrator/proposals/{proposalId}/decide": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Approve or reject a pending gated agent action proposal with audit trail (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated proposal status" }, "404": { description: "Proposal not found" } },
        },
      },
      "/agents/orchestrator/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export agent action proposals and approval gate history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/copilot/context": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get live Growth Copilot grounding snapshot across 30d revenue, Khata dues, Google reviews, CRM pipeline, Local SEO, and Agent Memory",
          responses: { "200": { description: "Live copilot context and starter prompts" } },
        },
      },
      "/agents/copilot/ask": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Ask DEPIORO Growth Copilot a question grounded in live workspace metrics, reviews, and leads, returning evidence citations and 1-tap Orchestrator actions",
          responses: { "201": { description: "Grounded copilot turn and live context" } },
        },
      },
      "/agents/copilot/history": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "List persisted Growth Copilot Q&A history for the active workspace",
          responses: { "200": { description: "Copilot turns list" } },
        },
        delete: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Clear persisted Growth Copilot history (requires workspace.marketing.manage)",
          responses: { "200": { description: "History cleared" } },
        },
      },
      "/agents/copilot/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Growth Copilot Q&A transcript as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/seo": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Autonomous Local SEO Agent policy, live 5-pillar signal diagnostics, SEO health score, run history, and prioritized action queue",
          responses: { "200": { description: "Autonomous SEO agent state" } },
        },
      },
      "/agents/seo/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update Autonomous Local SEO Agent cadence, target city, focus areas, and low-risk auto-queue policy (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated SEO agent policy" } },
        },
      },
      "/agents/seo/run": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Run an autonomous Local SEO scan across GBP posts, photos, keywords, Geo-Grid SoLV, citations, and reviews (requires workspace.marketing.manage)",
          responses: { "201": { description: "SEO scan run and newly detected actions" } },
        },
      },
      "/agents/seo/actions/{actionId}/propose": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Send an SEO Agent recommendation directly into the Agent Orchestrator Approval Gate (requires workspace.marketing.manage)",
          responses: { "200": { description: "Proposal ID and auto-approval status" }, "404": { description: "Action not found" } },
        },
      },
      "/agents/seo/actions/{actionId}/dismiss": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Dismiss an open SEO Agent recommendation (requires workspace.marketing.manage)",
          responses: { "200": { description: "Action dismissed" }, "404": { description: "Action not found" } },
        },
      },
      "/agents/seo/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Autonomous Local SEO Agent actions as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/reputation": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Autonomous Reputation Agent policy, live review SLA metrics, health score, run history, and drafted reply queue",
          responses: { "200": { description: "Reputation agent state" } },
        },
      },
      "/agents/reputation/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update Autonomous Reputation Agent SLA hours, language, tone, star escalation threshold, and gate auto-queuing (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated reputation agent policy" } },
        },
      },
      "/agents/reputation/run": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Run an autonomous scan across Google Reviews and Smart Funnel private feedback to draft replies and flag SLA breaches (requires workspace.marketing.manage)",
          responses: { "201": { description: "Reputation scan run and newly drafted items" } },
        },
      },
      "/agents/reputation/items/{itemId}/apply": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Apply a Reputation Agent drafted reply onto the GoogleReview and/or log it through the Agent Orchestrator Approval Gate (requires workspace.marketing.manage)",
          responses: { "200": { description: "Applied/proposed outcome" }, "404": { description: "Item not found" } },
        },
      },
      "/agents/reputation/items/{itemId}/dismiss": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Dismiss an open Reputation Agent queue item (requires workspace.marketing.manage)",
          responses: { "200": { description: "Item dismissed" }, "404": { description: "Item not found" } },
        },
      },
      "/agents/reputation/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Autonomous Reputation Agent queue and drafted replies as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/campaigns": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Autonomous Campaign Agent weekly policy, KPI summary, and pending/approved campaign proposals",
          responses: { "200": { description: "Campaign agent state and proposals" } },
        },
      },
      "/agents/campaigns/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update Autonomous Campaign Agent weekly day, language, max discount guardrail, and owner notification policy (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated campaign agent policy" } },
        },
      },
      "/agents/campaigns/generate": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Generate week-deduplicated WhatsApp and GBP campaign proposals grounded in live customers, Khata dues, CRM leads, and catalog products (requires workspace.marketing.manage)",
          responses: { "201": { description: "Generated weekly proposals" } },
        },
      },
      "/agents/campaigns/proposals/{proposalId}/approve": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "1-Tap Approve a weekly campaign proposal, creating native WhatsApp Campaign and/or scheduled GBP Post drafts and logging to Agent Orchestrator (requires workspace.marketing.manage)",
          responses: { "200": { description: "Created native draft IDs" }, "404": { description: "Proposal not found" } },
        },
      },
      "/agents/campaigns/proposals/{proposalId}/reject": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Reject a pending weekly campaign proposal (requires workspace.marketing.manage)",
          responses: { "200": { description: "Proposal rejected" }, "404": { description: "Proposal not found" } },
        },
      },
      "/agents/campaigns/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Autonomous Campaign Agent weekly proposals as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/watchdog": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Competitor Watchdog Agent policy, Competitive Defense Score, threat level, top rival snapshot, and open rival alerts",
          responses: { "200": { description: "Competitor watchdog state" } },
        },
      },
      "/agents/watchdog/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update Competitor Watchdog cadence, review/rating gap alert thresholds, and critical notification settings (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated watchdog policy" } },
        },
      },
      "/agents/watchdog/scan": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Run a live competitor watchdog scan across CompetitorSnapshot, Google Reviews, Media, Keyword Ranks, and Geo-Grid SoLV (requires workspace.marketing.manage)",
          responses: { "201": { description: "Watchdog scan run and new rival alerts" } },
        },
      },
      "/agents/watchdog/alerts/{alertId}/counter": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Launch a 1-tap counter-move for a competitor alert through the Agent Orchestrator Approval Gate (requires workspace.marketing.manage)",
          responses: { "200": { description: "Queued counter-move proposal ID" }, "404": { description: "Alert not found" } },
        },
      },
      "/agents/watchdog/alerts/{alertId}/dismiss": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Dismiss an open Competitor Watchdog alert (requires workspace.marketing.manage)",
          responses: { "200": { description: "Alert dismissed" }, "404": { description: "Alert not found" } },
        },
      },
      "/agents/watchdog/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Competitor Watchdog alerts and counter-move history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/bi/dashboard": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get unified 6-pillar Executive Business Intelligence Dashboard (7d/30d/90d) across Revenue, Khata, CRM, Reputation, Local SEO, Automation, and AI Agents",
          responses: { "200": { description: "Executive BI report with health score, KPIs, pillars, daily trend, highlights, and alerts" } },
        },
      },
      "/agents/bi/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export Executive Business Intelligence Dashboard KPIs, 6-pillar scores, and daily IST revenue trend as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/reports/config": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get automated weekly/monthly executive report schedule, recipients, white-label settings, live WhatsApp digest preview, and delivery history",
          responses: { "200": { description: "Executive report config and preview" } },
        },
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update executive report cadence, recipients, language, and white-label branding (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated executive report config" } },
        },
      },
      "/agents/reports/pdf-html": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Render XSS-escaped, print/PDF-ready HTML Executive Report with strict CSP headers (?days=7|30|90)",
          responses: { "200": { description: "Printable HTML executive brief" } },
        },
      },
      "/agents/reports/send-now": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Dispatch executive report immediately via Email and WhatsApp to configured recipients and record delivery history (requires workspace.marketing.manage)",
          responses: { "201": { description: "Dispatch counts and delivery record" } },
        },
      },
      "/agents/reports/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export executive report delivery history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/anomalies": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get Anomaly Detection Engine policy, System Stability Score, live 7d vs 21d baseline diagnostics, and active anomaly alerts",
          responses: { "200": { description: "Anomaly detection state and diagnostics" } },
        },
      },
      "/agents/anomalies/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update anomaly sensitivity, AI credit burn spike multiplier, low-credit threshold, and critical alert notifications (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated anomaly detection policy" } },
        },
      },
      "/agents/anomalies/scan": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Run live anomaly scan across revenue, orders, CRM leads, negative reviews, AI credit burn, and message delivery failures (requires workspace.marketing.manage)",
          responses: { "201": { description: "Scan run and newly detected anomalies" } },
        },
      },
      "/agents/anomalies/alerts/{alertId}/status": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Acknowledge or resolve an open anomaly alert (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated alert status" }, "404": { description: "Alert not found" } },
        },
      },
      "/agents/anomalies/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export detected anomaly alerts as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/agents/evals": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Get AI Evaluation Harness SLA config, Stage 13 runtime posture score (100/100), 30d AI credit cost telemetry, and benchmark run history",
          responses: { "200": { description: "AI evaluation harness state and Stage 13 posture" } },
        },
      },
      "/agents/evals/config": {
        put: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Update AI Evaluation Harness accuracy, grounding, latency, and credit cost SLA thresholds (requires workspace.marketing.manage)",
          responses: { "200": { description: "Updated AI evaluation SLA config" } },
        },
      },
      "/agents/evals/run": {
        post: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Execute a live Stage 13 AI evaluation benchmark suite measuring accuracy, grounding, P95 latency, and credit cost (requires workspace.marketing.manage)",
          responses: { "201": { description: "Benchmark run results and SLA verdict" } },
        },
      },
      "/agents/evals/export": {
        get: {
          tags: ["AI Agents & BI"],
          security: [{ bearerAuth: [] }],
          summary: "Export AI Evaluation Harness benchmark history as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/admin/tenants": {
        get: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "List tenants with computed 0-100 health score, grade, risk flags, and search/health/plan filters (SUPER_ADMIN/ADMIN only)",
          responses: { "200": { description: "Tenant directory summary and paginated rows" } },
        },
      },
      "/admin/tenants/export": {
        get: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Export filtered tenant directory as an OWASP formula-safe CSV",
          responses: { "200": { description: "CSV file download" } },
        },
      },
      "/admin/tenants/{id}/override": {
        post: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Apply an atomic audited plan, status, credit delta, and/or feature flag override to a tenant workspace with mandatory reason",
          responses: { "200": { description: "Override applied" }, "400": { description: "Validation failed" } },
        },
      },
      "/admin/tenants/{id}/impersonate": {
        post: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Start an audited, time-boxed (5-60m) HMAC-signed impersonation session for a non-SUPER_ADMIN tenant owner with mandatory reason",
          responses: { "201": { description: "Impersonation session and short-lived token" }, "403": { description: "Privileged target blocked" } },
        },
      },
      "/admin/impersonations": {
        get: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "List recent and active audited admin impersonation sessions",
          responses: { "200": { description: "Impersonation session history" } },
        },
      },
      "/admin/impersonations/{sessionId}/revoke": {
        post: {
          tags: ["Super Admin"],
          security: [{ bearerAuth: [] }],
          summary: "Immediately revoke an active impersonation session and record an AuditLog entry",
          responses: { "200": { description: "Session revoked" }, "404": { description: "Session not found" } },
        },
      },
      "/admin/revenue-metrics": {
        get: {
          tags: ["Admin"],
          summary: "Get SaaS revenue metrics (MRR, ARR, churn, ARPU, LTV, AI margin)",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "window", in: "query", schema: { type: "integer", enum: [30, 90, 180, 365], default: 30 } },
          ],
          responses: { "200": { description: "Live SaaS revenue and AI margin metrics snapshot" } },
        },
      },
      "/admin/revenue-metrics/unit-economics": {
        put: {
          tags: ["Admin"],
          summary: "Update AI cost per credit, gateway fee bps, and infra overhead assumptions",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["aiCostPerCreditPaise", "paymentGatewayFeeBps", "monthlyInfraOverheadPaise"],
                  properties: {
                    aiCostPerCreditPaise: { type: "integer", minimum: 0, maximum: 10000 },
                    paymentGatewayFeeBps: { type: "integer", minimum: 0, maximum: 1000 },
                    monthlyInfraOverheadPaise: { type: "integer", minimum: 0, maximum: 1000000000 },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Unit economics updated and audited" } },
        },
      },
      "/admin/revenue-metrics/export": {
        get: {
          tags: ["Admin"],
          summary: "Export SaaS revenue metrics & AI margin breakdown as CSV",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "window", in: "query", schema: { type: "integer", enum: [30, 90, 180, 365], default: 30 } },
          ],
          responses: { "200": { description: "OWASP formula-safe CSV download" } },
        },
      },
      "/admin/feature-flags": {
        get: {
          tags: ["Admin"],
          summary: "List platform feature flags, rollout percentages, and summary KPIs",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Feature flags list and summary" } },
        },
        post: {
          tags: ["Admin"],
          summary: "Create or upsert a feature flag",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["key", "name"],
                  properties: {
                    key: { type: "string" },
                    name: { type: "string" },
                    description: { type: "string" },
                    enabled: { type: "boolean" },
                    rolloutPercentage: { type: "integer", minimum: 0, maximum: 100 },
                    targetPlans: { type: "array", items: { type: "string" } },
                    allowBusinessIds: { type: "array", items: { type: "string" } },
                    denyBusinessIds: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Feature flag created or updated" } },
        },
      },
      "/admin/feature-flags/export": {
        get: {
          tags: ["Admin"],
          summary: "Export feature flags configuration as CSV",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "OWASP formula-safe CSV download" } },
        },
      },
      "/admin/feature-flags/{key}": {
        patch: {
          tags: ["Admin"],
          summary: "Update a feature flag kill switch, rollout %, plans, or allow/deny lists",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "key", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Feature flag updated" } },
        },
        delete: {
          tags: ["Admin"],
          summary: "Delete a feature flag",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "key", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Feature flag deleted" } },
        },
      },
      "/admin/feature-flags/{key}/evaluate": {
        post: {
          tags: ["Admin"],
          summary: "Dry-run evaluate a feature flag for a specific tenant business",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "key", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["businessId"],
                  properties: {
                    businessId: { type: "string" },
                    planCode: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Evaluation decision, bucket, and reason" } },
        },
      },
      "/admin/ai-monitor": {
        get: {
          tags: ["Admin"],
          summary: "Get AI provider cost, token usage, refund rate, and budget utilization",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "window", in: "query", schema: { type: "integer", enum: [7, 30, 90], default: 30 } },
          ],
          responses: { "200": { description: "AI provider usage and cost report" } },
        },
      },
      "/admin/ai-monitor/budget": {
        put: {
          tags: ["Admin"],
          summary: "Update monthly AI budget, alert threshold %, and USD/INR rate",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["monthlyBudgetPaise", "alertThresholdPct", "usdToInr"],
                  properties: {
                    monthlyBudgetPaise: { type: "integer", minimum: 10000, maximum: 1000000000 },
                    alertThresholdPct: { type: "integer", minimum: 10, maximum: 100 },
                    usdToInr: { type: "integer", minimum: 50, maximum: 150 },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Budget configuration updated and audited" } },
        },
      },
      "/admin/ai-monitor/export": {
        get: {
          tags: ["Admin"],
          summary: "Export AI provider cost & token usage report as CSV",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "window", in: "query", schema: { type: "integer", enum: [7, 30, 90], default: 30 } },
          ],
          responses: { "200": { description: "OWASP formula-safe CSV download" } },
        },
      },
      "/admin/ops-health": {
        get: {
          tags: ["Admin"],
          summary: "Get queue, webhook, integration, and failed job health dashboard snapshot",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "hours", in: "query", schema: { type: "integer", enum: [24, 168, 720], default: 24 } },
          ],
          responses: { "200": { description: "Operational health snapshot and recent failed webhook deliveries" } },
        },
      },
      "/admin/ops-health/webhooks/{id}/replay": {
        post: {
          tags: ["Admin"],
          summary: "Queue a failed webhook delivery for replay and record an audit trail",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "201": { description: "Replay delivery record queued" }, "404": { description: "Webhook delivery not found" } },
        },
      },
      "/admin/ops-health/dead-letters/dismiss": {
        post: {
          tags: ["Admin"],
          summary: "Dismiss a runtime dead-letter queue entry and record an audit trail",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["jobName"],
                  properties: {
                    jobName: { type: "string" },
                    failedAt: { type: "string" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Dead-letter entry dismissed" }, "404": { description: "Dead-letter entry not found" } },
        },
      },
      "/admin/ops-health/export": {
        get: {
          tags: ["Admin"],
          summary: "Export queue, webhook, integration, and dead-letter health report as CSV",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "hours", in: "query", schema: { type: "integer", enum: [24, 168, 720], default: 24 } },
          ],
          responses: { "200": { description: "OWASP formula-safe CSV download" } },
        },
      },
      "/admin/support/desk": {
        get: {
          tags: ["Admin"],
          summary: "Get enriched Support Desk view with SLA timers, routing suggestions, canned replies, agents, and KPIs",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "priority", in: "query", schema: { type: "string" } },
            { name: "sla", in: "query", schema: { type: "string", enum: ["ALL", "BREACHED", "AT_RISK", "UNASSIGNED"] } },
            { name: "q", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Support desk policy, summary, canned replies, agents, and enriched tickets" } },
        },
      },
      "/admin/support/sla-policy": {
        put: {
          tags: ["Admin"],
          summary: "Update Support Desk SLA target policy (first response and resolution minutes per priority)",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "Normalized SLA policy saved and audited" } },
        },
      },
      "/admin/support/canned-replies": {
        post: {
          tags: ["Admin"],
          summary: "Create or update a Support Desk canned reply template",
          security: [{ bearerAuth: [] }],
          responses: { "201": { description: "Canned reply saved and audited" } },
        },
      },
      "/admin/support/canned-replies/{id}": {
        delete: {
          tags: ["Admin"],
          summary: "Delete a Support Desk canned reply template by ID",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Canned reply deleted and audited" }, "404": { description: "Not found" } },
        },
      },
      "/admin/support/{id}/apply-routing": {
        post: {
          tags: ["Admin"],
          summary: "Apply deterministic priority routing recommendation to a support ticket",
          security: [{ bearerAuth: [] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Routing applied and audited" }, "404": { description: "Support ticket not found" } },
        },
      },
      "/admin/support/export": {
        get: {
          tags: ["Admin"],
          summary: "Export enriched Support Desk ticket queue and SLA status as CSV",
          security: [{ bearerAuth: [] }],
          responses: { "200": { description: "OWASP formula-safe CSV download" } },
        },
      },
      "/webhooks/whatsapp": {
        get: {
          tags: ["Webhooks"],
          summary: "Meta WhatsApp webhook verification handshake",
          responses: { "200": { description: "Challenge echoed" }, "403": { description: "Token mismatch" } },
        },
        post: {
          tags: ["Webhooks"],
          summary: "Meta WhatsApp webhook event receiver (HMAC-SHA256 verified)",
          responses: { "200": { description: "Event accepted" }, "401": { description: "Invalid signature" } },
        },
      },
    },
  };
}

/** Rewrites /api/v1/... URLs to /api/... while preserving query strings. */
export function rewriteApiVersionPath(url: string): string {
  if (url === "/api/v1") return "/api";
  if (url.startsWith("/api/v1/")) return `/api/${url.slice("/api/v1/".length)}`;
  if (url.startsWith("/api/v1?")) return `/api${url.slice("/api/v1".length)}`;
  return url;
}
