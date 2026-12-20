import { existsSync } from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { activeAiProvider, config } from "./config.js";
import { dbPoolConfig, dbQueryMetrics, prisma } from "./db.js";
import { requireAdmin, requireAuth, requireBusiness } from "./lib/auth.js";
import { getAuthSecurityPosture } from "./lib/authPosture.js";
import { getContentStudioPosture } from "./lib/contentStudioPosture.js";
import { getSocialPublishingPosture } from "./lib/socialPublishingPosture.js";
import { getWhatsAppCommunicationPosture } from "./lib/whatsappCommunicationPosture.js";
import { getAutomationPosture } from "./lib/automationPosture.js";
import { getAgentsBiPosture } from "./lib/aiEvaluationHarness.js";
import { getBillingPosture } from "./lib/billingPosture.js";
import { getAgencyPosture } from "./lib/agencyPosture.js";
import { getAdminSupportPosture } from "./lib/adminSupportPosture.js";
import { getHorizontalScalingPosture, resolveProcessRole } from "./lib/scalingPosture.js";
import { getCrmPosture } from "./lib/crmPosture.js";
import { getGbpEcosystemPosture } from "./lib/gbpPosture.js";
import { getLocalSeoPosture } from "./lib/localSeoPosture.js";
import { getReputationPosture } from "./lib/reputationPosture.js";
import { getMultiTenancyPosture } from "./lib/tenancyPosture.js";
import { buildHstsHeader, buildStrictCspDirectives, isOriginAllowed, normalizeCorsAllowlist } from "./lib/httpSecurityPolicy.js";
import { auditSecretsConfiguration } from "./lib/keyRotation.js";
import { getOwaspTop10Posture, securityHardeningMiddleware } from "./lib/owaspHardening.js";
import { getSecurityQaStage19Posture } from "./lib/securityQaPosture.js";
import { cacheStore } from "./lib/cache.js";
import { CACHE_TTL_MS, multiTierCache } from "./lib/multiTierCache.js";
import { csrfProtectionMiddleware } from "./lib/cookies.js";
import { isGoogleAuthConfigured } from "./lib/googleAuth.js";
import { GST_RATES, STATES } from "./lib/gst.js";
import { errorHandler, HttpError } from "./lib/http.js";
import { jobQueue } from "./lib/jobQueue.js";
import { logger } from "./lib/logger.js";
import { objectStorage } from "./lib/objectStorage.js";
import { buildOpenApiSpec, rewriteApiVersionPath } from "./lib/openapi.js";
import { createRateLimiter } from "./lib/rateLimit.js";
import { responseOptimizationMiddleware } from "./lib/httpOptimization.js";
import {
  formatPrometheusMetrics,
  getObservabilityPosture,
  traceContextMiddleware,
  verifyMetricsAccess,
} from "./lib/observability.js";
import { requestIdMiddleware } from "./lib/requestId.js";
import { email } from "./providers/email.js";
import { adminRouter } from "./routes/admin.js";
import { agentRouter } from "./routes/agent.js";
import { aiRouter } from "./routes/ai.js";
import { authRouter } from "./routes/auth.js";
import { billingRouter, billingWebhookRouter } from "./routes/billing.js";
import { businessRouter } from "./routes/business.js";
import { crmRouter } from "./routes/crm.js";
import { customersRouter } from "./routes/customers.js";
import { googlePublicRouter, googleRouter } from "./routes/googleConnect.js";
import { metaPublicRouter, metaRouter } from "./routes/metaConnect.js";
import { growthRouter } from "./routes/growth.js";
import { invoicesRouter } from "./routes/invoices.js";
import { automationsRouter, campaignsRouter, messagesRouter, storeRouter } from "./routes/marketing.js";
import { ordersRouter } from "./routes/orders.js";
import { productsRouter } from "./routes/products.js";
import { privacyRouter } from "./routes/privacy.js";
import { publicRouter } from "./routes/public.js";
import { pushRouter } from "./routes/push.js";
import { reportsRouter } from "./routes/reports.js";
import { supportRouter } from "./routes/support.js";
import { whatsappCloudRouter } from "./routes/whatsappCloud.js";
import { whatsappWebhookRouter } from "./routes/whatsappWebhook.js";
import { workflowsRouter } from "./routes/workflows.js";
import { agentOrchestratorRouter } from "./routes/agentOrchestrator.js";
import { agencyRouter } from "./routes/agency.js";
import { serveStoredImage, UPLOAD_DIR } from "./services/images.js";

const authLimiter = createRateLimiter({
  name: "auth",
  windowMs: 15 * 60_000,
  maxRequests: 30,
  skip: (req) =>
    (req.method === "GET" && (req.path === "/me" || req.path === "/sessions")) ||
    (req.method === "POST" && (req.path === "/refresh" || req.path === "/logout")),
  message: "Too many authentication attempts. Please wait 15 minutes and try again.",
});

const publicLimiter = createRateLimiter({
  name: "public",
  windowMs: 60_000,
  maxRequests: 120,
});

const aiLimiter = createRateLimiter({
  name: "ai",
  windowMs: 60 * 60_000,
  maxRequests: Math.max(10, config.ai.maxCallsPerHour),
  keyFn: (req) => req.business?.id ?? req.userId ?? req.ip ?? "unknown",
  skip: (req) => req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS",
  message: "Hourly AI call limit reached for this business. Please try again shortly.",
});

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);
  app.use(traceContextMiddleware());
  app.use(responseOptimizationMiddleware());
  // posters in /uploads are shown by the web/mobile apps and fetched by Facebook/Instagram
  const hstsHeader = buildHstsHeader(config.isProd);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      hsts: hstsHeader ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
      contentSecurityPolicy: {
        directives: buildStrictCspDirectives(config.isProd),
      },
    }),
  );
  const allowed = new Set(normalizeCorsAllowlist([...config.corsOrigins, config.webUrl, config.platformUrl]));
  app.use(
    cors({
      credentials: true,
      exposedHeaders: ["X-API-Version", "X-Request-Id"],
      origin: (origin, cb) => {
        if (isOriginAllowed(origin, allowed, config.isProd)) {
          return cb(null, true);
        }
        cb(new HttpError(403, "Not allowed by CORS"));
      },
    }),
  );
  app.use(
    express.json({
      limit: "6mb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(securityHardeningMiddleware({ isProd: config.isProd }));
  if (!config.isProd) {
    app.use(morgan("dev"));
  } else {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on("finish", () => {
        if (req.path === "/api/health") return;
        logger.info("http_request", { method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - start });
      });
      next();
    });
  }
  app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d" }), serveStoredImage);

  // Support /api/v1/* as a versioned alias of /api/* and expose X-API-Version header
  app.use((req, res, next) => {
    if (req.url.startsWith("/api")) {
      res.setHeader("X-API-Version", "1");
      req.url = rewriteApiVersionPath(req.url);
    }
    next();
  });
  app.use("/api", csrfProtectionMiddleware);

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        ok: true,
        name: "depioro-api",
        db: "ok",
        apiVersion: "1",
        cacheBackend: cacheStore.backend,
        storageBackend: objectStorage.isEnabled ? "s3" : "db",
        workerEnabled: config.workerEnabled,
        processRole: resolveProcessRole({ httpEnabled: true, workerEnabled: config.workerEnabled }),
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error("health_check_failed", { error: err instanceof Error ? err.message : "unknown" });
      res.status(503).json({ ok: false, name: "depioro-api", db: "error", apiVersion: "1" });
    }
  });
  app.get("/api/ready", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const planCount = await prisma.plan.count();
      res.json({
        ready: true,
        db: "ok",
        plansSeeded: planCount > 0,
        planCount,
        aiProvider: activeAiProvider(),
        emailProvider: email.name,
        googleAuth: isGoogleAuthConfigured(),
        authPosture: getAuthSecurityPosture(),
        tenancyPosture: getMultiTenancyPosture(),
        gbpPosture: getGbpEcosystemPosture(),
        localSeoPosture: getLocalSeoPosture(),
        reputationPosture: getReputationPosture(),
        contentStudioPosture: getContentStudioPosture(),
        socialPublishingPosture: getSocialPublishingPosture(),
        whatsappCommunicationPosture: getWhatsAppCommunicationPosture(),
        crmPosture: getCrmPosture(),
        automationPosture: getAutomationPosture(),
        agentsBiPosture: getAgentsBiPosture(),
        billingPosture: getBillingPosture(),
        agencyPosture: getAgencyPosture(),
        adminSupportPosture: getAdminSupportPosture(),
        scalingPosture: getHorizontalScalingPosture(),
        observability: getObservabilityPosture(),
        owaspPosture: getOwaspTop10Posture(),
        securityQaPosture: getSecurityQaStage19Posture(),
        secretsAudit: auditSecretsConfiguration({
          jwtSecret: config.jwtSecret,
          tokenEncryptionKey: config.tokenKey,
          tokenEncryptionKeyPrevious: config.tokenKeyPrevious,
          razorpayWebhookSecret: config.razorpay.webhookSecret,
          whatsappAppSecret: config.whatsapp.appSecret,
          metricsToken: config.observability.metricsToken,
          isProd: config.isProd,
        }),
        cacheBackend: cacheStore.backend,
        cacheStats: multiTierCache.stats(),
        storageBackend: objectStorage.isEnabled ? "s3" : "db",
        workerEnabled: config.workerEnabled,
        dbPool: dbPoolConfig,
        dbQueries: dbQueryMetrics.snapshot(),
        jobs: jobQueue.getStats(),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error("readiness_check_failed", { error: err instanceof Error ? err.message : "unknown" });
      res.status(503).json({ ready: false, db: "error" });
    }
  });
  app.get("/api/metrics", (req, res) => {
    const authHeader = req.header("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
    const token = req.header("x-metrics-token") ?? bearer;
    if (!verifyMetricsAccess(token, config.observability.metricsToken)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(formatPrometheusMetrics());
  });
  app.get("/api/meta", async (_req, res) => {
    const payload = await multiTierCache.getOrLoad(
      "meta:catalog",
      CACHE_TTL_MS.META_CATALOG,
      async () => ({ states: STATES, gstRates: GST_RATES }),
      { tags: ["meta"] },
    );
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json(payload);
  });
  app.get("/api/openapi.json", (_req, res) => {
    res.json(buildOpenApiSpec(config.publicApiUrl));
  });

  app.use("/api/auth", authLimiter, authRouter);
  app.use("/api/public", publicLimiter, publicRouter);
  app.use("/api/google", googlePublicRouter);
  app.use("/api/meta-social", metaPublicRouter);
  app.use("/api/billing", billingWebhookRouter);
  app.use("/api/webhooks/whatsapp", whatsappWebhookRouter);

  app.use("/api/business", requireAuth, businessRouter);
  app.use("/api/support", requireAuth, supportRouter);
  app.use("/api/push", requireAuth, pushRouter);
  app.use("/api/privacy", requireAuth, privacyRouter);

  app.use("/api/admin", requireAuth, requireAdmin, adminRouter);

  const authed = [requireAuth, requireBusiness];
  app.use("/api/billing", ...authed, billingRouter);
  app.use("/api/customers", ...authed, customersRouter);
  app.use("/api/products", ...authed, productsRouter);
  app.use("/api/invoices", ...authed, invoicesRouter);
  app.use("/api/orders", ...authed, ordersRouter);
  app.use("/api/store", ...authed, storeRouter);
  app.use("/api/campaigns", ...authed, campaignsRouter);
  app.use("/api/automations", ...authed, automationsRouter);
  app.use("/api/messages", ...authed, messagesRouter);
  app.use("/api/reports", ...authed, reportsRouter);
  app.use("/api/ai", ...authed, aiLimiter, aiRouter);
  app.use("/api/ai", ...authed, growthRouter);
  app.use("/api/ai", ...authed, agentRouter);
  app.use("/api/google", ...authed, googleRouter);
  app.use("/api/meta-social", ...authed, metaRouter);
  app.use("/api/whatsapp", ...authed, whatsappCloudRouter);
  app.use("/api/crm", ...authed, crmRouter);
  app.use("/api/workflows", ...authed, workflowsRouter);
  app.use("/api/agents", ...authed, agentOrchestratorRouter);
  app.use("/api/agency", ...authed, agencyRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // In production the same server also hosts the built web app (web/dist), so one address serves everything.
  const webDist = path.resolve(process.env.WEB_DIST ?? "../web/dist");
  if (existsSync(path.join(webDist, "index.html"))) {
    // hashed files never change, so browsers may keep them for a year
    app.use("/assets", express.static(path.join(webDist, "assets"), { immutable: true, maxAge: "1y" }));
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    // every other page (/, /ai, /s/my-shop …) is handled by the web app's router
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
