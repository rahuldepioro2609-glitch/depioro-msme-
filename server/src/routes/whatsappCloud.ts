import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { normalizePhone } from "../lib/phone.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import {
  buildStarterWhatsAppTemplates,
  computeWhatsAppConnectionState,
  decryptWhatsAppToken,
  encryptWhatsAppToken,
  evaluateWebhookReadiness,
  getWhatsAppTokenEncryptionState,
  interpolateWhatsAppTemplate,
  normalizeTemplateRegistry,
  normalizeWhatsAppCloudConfig,
  sanitizeWhatsAppParam,
  summarizeTemplateRegistry,
  validateWhatsAppTemplateInput,
  WHATSAPP_API_VERSIONS,
  WHATSAPP_CLOUD_CONFIG_RULE_TYPE,
  WHATSAPP_TEMPLATE_CATEGORIES,
  WHATSAPP_TEMPLATE_REGISTRY_RULE_TYPE,
  WHATSAPP_TEMPLATE_STATUSES,
  type StoredWhatsAppCloudConfig,
  type WhatsAppTemplate,
  type WhatsAppTemplateRegistryStore,
} from "../lib/whatsappLifecycle.js";
import {
  applyConsentCommand,
  computeComplianceScore,
  evaluateBroadcastAudience,
  formatOptOutRegistryCsv,
  isInIstQuietHours,
  normalizeComplianceStore,
  WHATSAPP_COMPLIANCE_RULE_TYPE,
  type WhatsAppComplianceStore,
} from "../lib/whatsappBroadcastCompliance.js";
import {
  buildStarterChatbotFlows,
  evaluateChatbotReply,
  normalizeChatbotStore,
  summarizeChatbotStore,
  WHATSAPP_CHATBOT_RULE_TYPE,
  type ChatbotFlowRule,
  type WhatsAppChatbotStore,
} from "../lib/whatsappChatbot.js";
import {
  evaluateTriggerDispatch,
  formatTransactionalLogsCsv,
  normalizeTransactionalStore,
  renderTransactionalMessage,
  summarizeTransactionalStore,
  TRANSACTIONAL_TRIGGER_KEYS,
  WHATSAPP_TRANSACTIONAL_RULE_TYPE,
  type TransactionalTriggerKey,
  type WhatsAppTransactionalStore,
} from "../lib/whatsappTransactional.js";
import {
  appendOutboundMessage,
  buildDemoInboundMessages,
  draftWhatsAppSmartReply,
  evaluateSessionWindow,
  formatWhatsAppInboxCsv,
  normalizeWhatsAppInboxStore,
  summarizeWhatsAppInbox,
  upsertInboundMessage,
  WHATSAPP_INBOX_RULE_TYPE,
  type WhatsAppInboxStore,
} from "../lib/whatsappInbox.js";
import {
  COMM_CHANNELS,
  COMM_FALLBACK_RULE_TYPE,
  executeMultiChannelDispatch,
  formatFallbackLogsCsv,
  normalizeFallbackPolicy,
  resolveChannelExecutionPlan,
  ROUTING_MODES,
  summarizeChannelHealth,
  type CommChannel,
  type FallbackRoutingPolicy,
} from "../lib/communicationFallback.js";
import {
  buildCommunicationAnalyticsReport,
  formatCommAnalyticsCsv,
} from "../lib/communicationAnalytics.js";
import {
  buildCommExecutiveReport,
  formatCommExecutiveReportMarkdown,
  renderCommExecutiveReportHtml,
  type CommReportBranding,
} from "../lib/communicationExecutiveReport.js";
import {
  buildProductWhatsAppCard,
  buildQuickOrderCartMessage,
  evaluateCatalogCommerceReadiness,
  formatCommerceCatalogCsv,
  isValidUpiVpa,
  normalizeCommerceConfig,
  WHATSAPP_COMMERCE_RULE_TYPE,
  type WhatsAppCommerceConfig,
} from "../lib/whatsappCommerce.js";
import { sms } from "../providers/sms.js";
import { voice } from "../providers/voice.js";
import {
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  verifyWhatsAppHealth,
  waLink,
} from "../providers/whatsapp.js";

export const whatsappCloudRouter = Router();

async function loadCloudConfig(businessId: string): Promise<StoredWhatsAppCloudConfig> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_CLOUD_CONFIG_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeWhatsAppCloudConfig(rule?.config);
}

async function saveCloudConfig(businessId: string, next: StoredWhatsAppCloudConfig): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_CLOUD_CONFIG_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_CLOUD_CONFIG_RULE_TYPE,
      enabled: true,
      config: next as unknown as object,
    },
    update: {
      config: next as unknown as object,
    },
  });
}

async function loadTemplateRegistry(businessId: string): Promise<WhatsAppTemplateRegistryStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_TEMPLATE_REGISTRY_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeTemplateRegistry(rule?.config);
}

async function saveTemplateRegistry(
  businessId: string,
  store: WhatsAppTemplateRegistryStore,
): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_TEMPLATE_REGISTRY_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_TEMPLATE_REGISTRY_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
    },
    update: {
      config: store as unknown as object,
    },
  });
}

function buildPublicConfig(cfg: StoredWhatsAppCloudConfig) {
  const tokenEncryption = getWhatsAppTokenEncryptionState(cfg.encryptedAccessToken);
  const effectiveHasToken = tokenEncryption !== "NONE" || Boolean(config.whatsapp.token);
  const effectivePhoneNumberId = cfg.phoneNumberId || config.whatsapp.phoneNumberId || null;
  const connectionState = computeWhatsAppConnectionState({
    provider: config.whatsapp.provider,
    hasToken: effectiveHasToken,
    hasPhoneNumberId: Boolean(effectivePhoneNumberId),
    lastHealthOk: cfg.lastHealthOk,
  });

  return {
    provider: config.whatsapp.provider,
    mode: cfg.encryptedAccessToken ? "workspace" : "platform",
    connectionState,
    tokenEncryption,
    hasWorkspaceToken: tokenEncryption !== "NONE",
    hasPlatformToken: Boolean(config.whatsapp.token),
    phoneNumberId: effectivePhoneNumberId,
    wabaId: cfg.wabaId,
    displayPhone: cfg.displayPhone,
    verifiedName: cfg.verifiedName,
    apiVersion: cfg.apiVersion || config.whatsapp.apiVersion,
    defaultTemplateName: cfg.defaultTemplateName || config.whatsapp.templateName || null,
    defaultTemplateLang: cfg.defaultTemplateLang || config.whatsapp.templateLang || "en",
    lastHealthCheckAt: cfg.lastHealthCheckAt,
    lastHealthOk: cfg.lastHealthOk,
    lastHealthError: cfg.lastHealthError,
    supportedApiVersions: WHATSAPP_API_VERSIONS,
  };
}

// ---------------------------------------------------------------- Status & Lifecycle Config

whatsappCloudRouter.get("/status", async (req, res) => {
  const b = biz(req);
  const [cfg, registry] = await Promise.all([
    loadCloudConfig(b.id),
    loadTemplateRegistry(b.id),
  ]);

  const webhook = evaluateWebhookReadiness({
    appSecretConfigured: Boolean(config.whatsapp.appSecret),
    verifyTokenConfigured: Boolean(config.whatsapp.webhookVerifyToken),
    publicApiUrl: config.publicApiUrl,
  });

  res.json({
    connection: buildPublicConfig(cfg),
    webhook,
    templatesSummary: summarizeTemplateRegistry(registry.templates),
  });
});

whatsappCloudRouter.put("/config", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      accessToken: z.string().trim().min(12).max(600).optional(),
      phoneNumberId: z.string().trim().regex(/^\d{5,25}$/, "Phone Number ID must be 5-25 digits").optional().nullable(),
      wabaId: z.string().trim().regex(/^\d{5,25}$/, "WABA ID must be 5-25 digits").optional().nullable(),
      apiVersion: z.enum(WHATSAPP_API_VERSIONS).optional(),
      defaultTemplateName: z.string().trim().max(64).optional().nullable(),
      defaultTemplateLang: z.string().trim().min(2).max(16).optional(),
    })
    .parse(req.body ?? {});

  const current = await loadCloudConfig(b.id);
  const nextEncrypted = body.accessToken
    ? encryptWhatsAppToken(body.accessToken)
    : current.encryptedAccessToken;

  const next: StoredWhatsAppCloudConfig = {
    ...current,
    mode: nextEncrypted ? "workspace" : "platform",
    encryptedAccessToken: nextEncrypted,
    phoneNumberId: body.phoneNumberId !== undefined ? body.phoneNumberId : current.phoneNumberId,
    wabaId: body.wabaId !== undefined ? body.wabaId : current.wabaId,
    apiVersion: body.apiVersion ?? current.apiVersion,
    defaultTemplateName:
      body.defaultTemplateName !== undefined ? (body.defaultTemplateName || null) : current.defaultTemplateName,
    defaultTemplateLang: body.defaultTemplateLang ?? current.defaultTemplateLang,
    // Reset health error when credentials are updated
    ...(body.accessToken || body.phoneNumberId !== undefined
      ? { lastHealthOk: null, lastHealthError: null }
      : {}),
  };

  await saveCloudConfig(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CLOUD_CONFIG_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        tokenUpdated: Boolean(body.accessToken),
        encrypted: Boolean(nextEncrypted),
        hasPhoneNumberId: Boolean(next.phoneNumberId),
        hasWabaId: Boolean(next.wabaId),
        apiVersion: next.apiVersion,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, connection: buildPublicConfig(next) });
});

whatsappCloudRouter.post("/health/check", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const cfg = await loadCloudConfig(b.id);
  const { token, wasPlaintext } = decryptWhatsAppToken(cfg.encryptedAccessToken);

  const health = await verifyWhatsAppHealth({
    accessToken: token ?? undefined,
    phoneNumberId: cfg.phoneNumberId ?? undefined,
    apiVersion: cfg.apiVersion,
  });

  const next: StoredWhatsAppCloudConfig = {
    ...cfg,
    ...(wasPlaintext && token ? { encryptedAccessToken: encryptWhatsAppToken(token) } : {}),
    displayPhone: health.displayPhone ?? cfg.displayPhone,
    verifiedName: health.verifiedName ?? cfg.verifiedName,
    lastHealthCheckAt: new Date().toISOString(),
    lastHealthOk: health.ok,
    lastHealthError: health.ok ? null : (health.error ?? "Health check failed"),
  };
  await saveCloudConfig(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CLOUD_HEALTH_CHECKED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        ok: health.ok,
        provider: health.provider,
        code: health.code ?? null,
        qualityRating: health.qualityRating,
        migratedToEncrypted: wasPlaintext,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    health,
    connection: buildPublicConfig(next),
  });
});

whatsappCloudRouter.post("/disconnect", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const cleared: StoredWhatsAppCloudConfig = {
    mode: "platform",
    encryptedAccessToken: null,
    phoneNumberId: null,
    wabaId: null,
    displayPhone: null,
    verifiedName: null,
    apiVersion: config.whatsapp.apiVersion || "v21.0",
    defaultTemplateName: null,
    defaultTemplateLang: "en",
    lastHealthCheckAt: null,
    lastHealthOk: null,
    lastHealthError: null,
  };
  await saveCloudConfig(b.id, cleared);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CLOUD_DISCONNECTED",
      targetType: "Business",
      targetId: b.id,
      meta: {},
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, connection: buildPublicConfig(cleared) });
});

// ---------------------------------------------------------------- Template Registry

const templateCreateSchema = z.object({
  name: z.string().trim().min(3).max(64),
  category: z.enum(WHATSAPP_TEMPLATE_CATEGORIES).default("UTILITY"),
  language: z.string().trim().min(2).max(16).default("en"),
  status: z.enum(WHATSAPP_TEMPLATE_STATUSES).default("DRAFT"),
  headerText: z.string().trim().max(60).optional().nullable(),
  bodyText: z.string().trim().min(10).max(1024),
  footerText: z.string().trim().max(60).optional().nullable(),
  ctaLabel: z.string().trim().max(25).optional().nullable(),
  ctaUrl: z.string().trim().max(256).optional().nullable(),
  sampleParams: z.array(z.string().max(200)).max(12).default([]),
});

whatsappCloudRouter.get("/templates", async (req, res) => {
  const b = biz(req);
  const registry = await loadTemplateRegistry(b.id);
  const category = typeof req.query.category === "string" ? req.query.category.toUpperCase() : "";
  const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const filtered = registry.templates.filter((t) => {
    if (category && t.category !== category) return false;
    if (status && t.status !== status) return false;
    if (q && !t.name.includes(q) && !t.bodyText.toLowerCase().includes(q)) return false;
    return true;
  });

  res.json({
    summary: summarizeTemplateRegistry(registry.templates),
    templates: filtered,
  });
});

whatsappCloudRouter.post("/templates", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = templateCreateSchema.parse(req.body ?? {});
  const validation = validateWhatsAppTemplateInput(body);
  if (!validation.ok) {
    throw new HttpError(400, validation.errors[0] ?? "Invalid WhatsApp template");
  }

  const registry = await loadTemplateRegistry(b.id);
  if (registry.templates.some((t) => t.name === validation.normalizedName)) {
    throw new HttpError(409, `Template "${validation.normalizedName}" already exists.`);
  }
  if (registry.templates.length >= 50) {
    throw new HttpError(400, "Workspace template limit (50) reached. Remove unused templates first.");
  }

  const now = new Date().toISOString();
  const created: WhatsAppTemplate = {
    id: `tpl-${Date.now().toString(36)}`,
    name: validation.normalizedName,
    category: body.category,
    language: body.language,
    status: body.status,
    headerText: body.headerText || null,
    bodyText: body.bodyText,
    footerText: body.footerText || null,
    ctaLabel: body.ctaLabel || null,
    ctaUrl: body.ctaUrl || null,
    sampleParams: body.sampleParams.map(sanitizeWhatsAppParam).filter(Boolean),
    variableCount: validation.variableCount,
    createdAt: now,
    updatedAt: now,
  };

  await saveTemplateRegistry(b.id, { templates: [created, ...registry.templates] });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TEMPLATE_CREATED",
      targetType: "WhatsAppTemplate",
      targetId: created.id,
      meta: { name: created.name, category: created.category, status: created.status },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({
    ok: true,
    template: created,
    warnings: validation.warnings,
  });
});

whatsappCloudRouter.post("/templates/seed", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const registry = await loadTemplateRegistry(b.id);
  const existingNames = new Set(registry.templates.map((t) => t.name));
  const starters = buildStarterWhatsAppTemplates(b.name).filter((t) => !existingNames.has(t.name));

  if (starters.length > 0) {
    await saveTemplateRegistry(b.id, {
      templates: [...starters, ...registry.templates].slice(0, 50),
    });
    await prisma.auditLog.create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "WHATSAPP_TEMPLATES_SEEDED",
        targetType: "Business",
        targetId: b.id,
        meta: { addedCount: starters.length },
        ip: req.ip ?? null,
      },
    });
  }

  const next = await loadTemplateRegistry(b.id);
  res.status(201).json({
    ok: true,
    addedCount: starters.length,
    summary: summarizeTemplateRegistry(next.templates),
    templates: next.templates,
  });
});

whatsappCloudRouter.patch("/templates/:templateId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const templateId = param(req, "templateId");
  const body = z
    .object({
      category: z.enum(WHATSAPP_TEMPLATE_CATEGORIES).optional(),
      language: z.string().trim().min(2).max(16).optional(),
      status: z.enum(WHATSAPP_TEMPLATE_STATUSES).optional(),
      headerText: z.string().trim().max(60).optional().nullable(),
      bodyText: z.string().trim().min(10).max(1024).optional(),
      footerText: z.string().trim().max(60).optional().nullable(),
      sampleParams: z.array(z.string().max(200)).max(12).optional(),
    })
    .parse(req.body ?? {});

  const registry = await loadTemplateRegistry(b.id);
  const idx = registry.templates.findIndex((t) => t.id === templateId);
  if (idx === -1) throw notFound("Template");

  const prev = registry.templates[idx];
  const nextBodyText = body.bodyText ?? prev.bodyText;
  const nextCategory = body.category ?? prev.category;
  const nextHeader = body.headerText !== undefined ? body.headerText : prev.headerText;
  const nextFooter = body.footerText !== undefined ? body.footerText : prev.footerText;
  const nextSamples =
    body.sampleParams !== undefined
      ? body.sampleParams.map(sanitizeWhatsAppParam).filter(Boolean)
      : prev.sampleParams;

  const validation = validateWhatsAppTemplateInput({
    name: prev.name,
    category: nextCategory,
    headerText: nextHeader,
    bodyText: nextBodyText,
    footerText: nextFooter,
    sampleParams: nextSamples,
  });
  if (!validation.ok) {
    throw new HttpError(400, validation.errors[0] ?? "Invalid template update");
  }

  const updated: WhatsAppTemplate = {
    ...prev,
    category: nextCategory,
    language: body.language ?? prev.language,
    status: body.status ?? prev.status,
    headerText: nextHeader || null,
    bodyText: nextBodyText,
    footerText: nextFooter || null,
    sampleParams: nextSamples,
    variableCount: validation.variableCount,
    updatedAt: new Date().toISOString(),
  };

  registry.templates[idx] = updated;
  await saveTemplateRegistry(b.id, registry);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TEMPLATE_UPDATED",
      targetType: "WhatsAppTemplate",
      targetId: updated.id,
      meta: { name: updated.name, status: updated.status },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, template: updated, warnings: validation.warnings });
});

whatsappCloudRouter.delete("/templates/:templateId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const templateId = param(req, "templateId");
  const registry = await loadTemplateRegistry(b.id);
  const target = registry.templates.find((t) => t.id === templateId);
  if (!target) throw notFound("Template");

  await saveTemplateRegistry(b.id, {
    templates: registry.templates.filter((t) => t.id !== templateId),
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TEMPLATE_DELETED",
      targetType: "WhatsAppTemplate",
      targetId: templateId,
      meta: { name: target.name },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true });
});

whatsappCloudRouter.post("/templates/:templateId/test", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const templateId = param(req, "templateId");
  const body = z
    .object({
      phone: z.string().trim().min(8).max(20),
      params: z.array(z.string().max(200)).max(12).optional(),
    })
    .parse(req.body ?? {});

  const toE164 = normalizePhone(body.phone);
  if (!toE164) {
    throw new HttpError(400, "Enter a valid 10-digit Indian phone number (e.g. 9876543210).");
  }

  const [cfg, registry] = await Promise.all([
    loadCloudConfig(b.id),
    loadTemplateRegistry(b.id),
  ]);
  const tpl = registry.templates.find((t) => t.id === templateId);
  if (!tpl) throw notFound("Template");

  const params = body.params?.length ? body.params : tpl.sampleParams;
  const renderedBody = interpolateWhatsAppTemplate(tpl.bodyText, params);
  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);

  const sendResult = await sendWhatsAppTemplateMessage(
    toE164,
    {
      name: tpl.name,
      language: tpl.language,
      params: params.slice(0, tpl.variableCount),
      previewBody: renderedBody,
    },
    {
      accessToken: token ?? undefined,
      phoneNumberId: cfg.phoneNumberId ?? undefined,
      apiVersion: cfg.apiVersion,
    },
  );

  await prisma.messageLog.create({
    data: {
      businessId: b.id,
      channel: "WHATSAPP",
      kind: "TEMPLATE_TEST",
      provider: sendResult.provider,
      to: toE164,
      body: renderedBody,
      status: sendResult.ok ? "SENT" : "FAILED",
      providerRef: sendResult.ref ?? null,
      error: sendResult.error ?? null,
    },
  });

  res.json({
    ok: sendResult.ok,
    result: sendResult,
    renderedBody,
    waLink: waLink(toE164, renderedBody),
  });
});

// ---------------------------------------------------------------- Two-Way Conversation Inbox & 24h Session Window (Phase 92)

async function loadInboxStore(businessId: string): Promise<WhatsAppInboxStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_INBOX_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeWhatsAppInboxStore(rule?.config);
}

async function saveInboxStore(businessId: string, store: WhatsAppInboxStore): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_INBOX_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_INBOX_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
    },
    update: {
      config: store as unknown as object,
    },
  });
}

whatsappCloudRouter.get("/inbox", async (req, res) => {
  const b = biz(req);
  const store = await loadInboxStore(b.id);
  const summary = summarizeWhatsAppInbox(store.threads, {
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    intent: typeof req.query.intent === "string" ? req.query.intent : undefined,
    window: typeof req.query.window === "string" ? req.query.window : undefined,
    q: typeof req.query.q === "string" ? req.query.q : undefined,
  });
  res.json(summary);
});

whatsappCloudRouter.post("/inbox/simulate-inbound", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      seedDemo: z.boolean().optional(),
      phone: z.string().trim().min(8).max(20).optional(),
      contactName: z.string().trim().max(80).optional(),
      message: z.string().trim().min(1).max(1000).optional(),
    })
    .parse(req.body ?? {});

  let store = await loadInboxStore(b.id);
  let addedCount = 0;

  if (body.seedDemo || !body.phone) {
    for (const demo of buildDemoInboundMessages(b.name)) {
      const resUp = upsertInboundMessage(store, demo);
      store = resUp.store;
      if (!resUp.duplicate) addedCount++;
    }
  } else {
    const normalized = normalizePhone(body.phone);
    if (!normalized) {
      throw new HttpError(400, "Enter a valid 10-digit Indian phone number.");
    }
    const resUp = upsertInboundMessage(store, {
      phone: normalized,
      contactName: body.contactName || normalized,
      body: body.message || "Hello, I have a query.",
    });
    store = resUp.store;
    if (!resUp.duplicate) addedCount++;
  }

  await saveInboxStore(b.id, store);
  res.status(201).json({
    ok: true,
    addedCount,
    ...summarizeWhatsAppInbox(store.threads),
  });
});

whatsappCloudRouter.post("/inbox/:threadId/draft", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const threadId = param(req, "threadId");
  const body = z
    .object({ language: z.enum(["hinglish", "hindi", "english"]).optional() })
    .parse(req.body ?? {});

  const store = await loadInboxStore(b.id);
  const idx = store.threads.findIndex((t) => t.id === threadId);
  if (idx === -1) throw notFound("Conversation");

  const lang = (body.language ?? b.aiLanguage ?? "hinglish") as "hinglish" | "hindi" | "english";
  const draft = draftWhatsAppSmartReply({
    thread: store.threads[idx],
    businessName: b.name,
    city: b.city,
    phone: b.phone,
    language: lang,
  });

  store.threads[idx] = { ...store.threads[idx], aiDraft: draft };
  await saveInboxStore(b.id, store);

  res.json({ ok: true, draft, thread: store.threads[idx] });
});

whatsappCloudRouter.post("/inbox/:threadId/reply", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const threadId = param(req, "threadId");
  const body = z
    .object({
      text: z.string().trim().min(1).max(2000).optional(),
      templateId: z.string().trim().min(1).optional(),
      params: z.array(z.string().max(200)).max(12).optional(),
    })
    .parse(req.body ?? {});

  const [store, cfg, registry] = await Promise.all([
    loadInboxStore(b.id),
    loadCloudConfig(b.id),
    loadTemplateRegistry(b.id),
  ]);
  const thread = store.threads.find((t) => t.id === threadId);
  if (!thread) throw notFound("Conversation");
  if (thread.optedOut) {
    throw new HttpError(400, "This contact has opted out (STOP). Outbound replies are blocked.");
  }

  const win = evaluateSessionWindow(thread.lastInboundAt);
  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);
  const creds = {
    accessToken: token ?? undefined,
    phoneNumberId: cfg.phoneNumberId ?? undefined,
    apiVersion: cfg.apiVersion,
  };

  let outboundBody = "";
  let templateName: string | null = null;
  let sendResult;

  if (body.templateId) {
    const tpl = registry.templates.find((t) => t.id === body.templateId);
    if (!tpl) throw notFound("Template");
    const params = body.params?.length ? body.params : tpl.sampleParams;
    outboundBody = interpolateWhatsAppTemplate(tpl.bodyText, params);
    templateName = tpl.name;
    sendResult = await sendWhatsAppTemplateMessage(
      thread.phone,
      {
        name: tpl.name,
        language: tpl.language,
        params: params.slice(0, tpl.variableCount),
        previewBody: outboundBody,
      },
      creds,
    );
  } else {
    if (!win.open) {
      throw new HttpError(
        400,
        "24-hour Meta customer service window has expired. Select an approved template to re-engage this customer.",
      );
    }
    if (!body.text) {
      throw new HttpError(400, "Enter a reply message or select a template.");
    }
    outboundBody = body.text;
    sendResult = await sendWhatsAppTextMessage(thread.phone, outboundBody, creds);
  }

  const { store: nextStore, thread: updatedThread } = appendOutboundMessage(store, thread.id, {
    body: outboundBody,
    status: sendResult.ok ? "SENT" : "FAILED",
    templateName,
    providerRef: sendResult.ref ?? null,
  });
  await saveInboxStore(b.id, nextStore);

  await prisma.messageLog.create({
    data: {
      businessId: b.id,
      customerId: thread.customerId,
      channel: "WHATSAPP",
      kind: templateName ? "INBOX_TEMPLATE_REPLY" : "INBOX_REPLY",
      provider: sendResult.provider,
      to: thread.phone,
      body: outboundBody,
      status: sendResult.ok ? "SENT" : "FAILED",
      providerRef: sendResult.ref ?? null,
      error: sendResult.error ?? null,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_INBOX_REPLIED",
      targetType: "WhatsAppConversation",
      targetId: thread.id,
      meta: {
        usedTemplate: Boolean(templateName),
        templateName,
        ok: sendResult.ok,
        provider: sendResult.provider,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: sendResult.ok,
    result: sendResult,
    thread: updatedThread,
    waLink: waLink(thread.phone, outboundBody),
  });
});

whatsappCloudRouter.patch("/inbox/:threadId/status", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const threadId = param(req, "threadId");
  const body = z
    .object({
      status: z.enum(["OPEN", "PENDING", "RESOLVED"]).optional(),
      markRead: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const store = await loadInboxStore(b.id);
  const idx = store.threads.findIndex((t) => t.id === threadId);
  if (idx === -1) throw notFound("Conversation");

  store.threads[idx] = {
    ...store.threads[idx],
    ...(body.status ? { status: body.status } : {}),
    ...(body.markRead ? { unreadCount: 0 } : {}),
  };
  await saveInboxStore(b.id, store);

  res.json({ ok: true, thread: store.threads[idx] });
});

whatsappCloudRouter.get("/inbox/export", async (req, res) => {
  const b = biz(req);
  const store = await loadInboxStore(b.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-whatsapp-inbox.csv"');
  return res.send(formatWhatsAppInboxCsv(store.threads));
});

// ---------------------------------------------------------------- Smart Broadcast Segmentation, Opt-Out Compliance & IST Quiet Hours (Phase 93)

async function loadComplianceStore(businessId: string): Promise<WhatsAppComplianceStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_COMPLIANCE_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeComplianceStore(rule?.config);
}

async function saveComplianceStore(businessId: string, store: WhatsAppComplianceStore): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_COMPLIANCE_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_COMPLIANCE_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
    },
    update: {
      config: store as unknown as object,
    },
  });
}

whatsappCloudRouter.get("/compliance", async (req, res) => {
  const b = biz(req);
  const store = await loadComplianceStore(b.id);
  res.json({
    policy: store.policy,
    quietHours: isInIstQuietHours(store.policy),
    complianceScore: computeComplianceScore(store.policy),
    optOutCount: store.optOuts.length,
    optOuts: store.optOuts,
  });
});

whatsappCloudRouter.put("/compliance/policy", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const current = await loadComplianceStore(b.id);
  const next = normalizeComplianceStore({ policy: { ...current.policy, ...(req.body ?? {}) }, optOuts: current.optOuts });
  await saveComplianceStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_COMPLIANCE_POLICY_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        enforceOptOut: next.policy.enforceOptOut,
        enforceQuietHoursIst: next.policy.enforceQuietHoursIst,
        maxMessagesPerCustomerPerWeek: next.policy.maxMessagesPerCustomerPerWeek,
        batchSize: next.policy.batchSize,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    policy: next.policy,
    quietHours: isInIstQuietHours(next.policy),
    complianceScore: computeComplianceScore(next.policy),
  });
});

whatsappCloudRouter.post("/compliance/opt-outs", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z.object({ phone: z.string().trim().min(8).max(20) }).parse(req.body ?? {});
  const normalized = normalizePhone(body.phone);
  if (!normalized) {
    throw new HttpError(400, "Enter a valid 10-digit Indian phone number.");
  }

  const current = await loadComplianceStore(b.id);
  const { store: next, changed } = applyConsentCommand(current, normalized, "STOP", "ADMIN");
  if (changed) {
    await saveComplianceStore(b.id, next);
    await prisma.auditLog.create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "WHATSAPP_CONTACT_SUPPRESSED",
        targetType: "Business",
        targetId: b.id,
        meta: { phone: normalized },
        ip: req.ip ?? null,
      },
    });
  }

  res.status(201).json({ ok: true, added: changed, optOuts: next.optOuts });
});

whatsappCloudRouter.delete("/compliance/opt-outs/:phone", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const rawPhone = decodeURIComponent(param(req, "phone"));
  const normalized = normalizePhone(rawPhone) ?? rawPhone;
  const current = await loadComplianceStore(b.id);
  const { store: next, changed } = applyConsentCommand(current, normalized, "START", "ADMIN");
  if (!changed) throw notFound("Opt-out entry");

  await saveComplianceStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CONTACT_RESUBSCRIBED",
      targetType: "Business",
      targetId: b.id,
      meta: { phone: normalized },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, optOuts: next.optOuts });
});

whatsappCloudRouter.post("/compliance/segment-preview", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      base: z.enum(["ALL", "DUE", "TAG", "HIGH_VALUE", "NEW_30D", "INACTIVE_60D"]).default("ALL"),
      tag: z.string().trim().max(40).optional().nullable(),
      minSpendPaise: z.number().int().min(0).max(100_000_000).optional(),
    })
    .parse(req.body ?? {});

  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
  const [store, rawCustomers, recentLogs, invoiceStats, orderStats] = await Promise.all([
    loadComplianceStore(b.id),
    prisma.customer.findMany({
      where: { businessId: b.id },
      select: {
        id: true,
        name: true,
        phone: true,
        tags: true,
        balance: true,
        createdAt: true,
      },
      take: 1500,
    }),
    prisma.messageLog.groupBy({
      by: ["to"],
      where: {
        businessId: b.id,
        channel: "WHATSAPP",
        kind: { not: "INBOUND" },
        createdAt: { gte: sevenDaysAgo },
      },
      _count: { _all: true },
    }),
    prisma.invoice.groupBy({
      by: ["customerId"],
      where: {
        businessId: b.id,
        customerId: { not: null },
        status: { not: "CANCELLED" },
      },
      _sum: { total: true },
      _max: { date: true },
    }),
    prisma.order.groupBy({
      by: ["customerPhone"],
      where: {
        businessId: b.id,
        status: { not: "CANCELLED" },
      },
      _sum: { total: true },
      _max: { createdAt: true },
    }),
  ]);

  const invByCustomer = new Map<string, { spent: number; lastAt: Date | null }>();
  for (const r of invoiceStats) {
    if (r.customerId) {
      invByCustomer.set(r.customerId, {
        spent: r._sum.total ?? 0,
        lastAt: r._max.date ?? null,
      });
    }
  }
  const ordByPhone = new Map<string, { spent: number; lastAt: Date | null }>();
  for (const r of orderStats) {
    const p = normalizePhone(r.customerPhone) ?? r.customerPhone;
    const prev = ordByPhone.get(p);
    const nextSpent = (prev?.spent ?? 0) + (r._sum.total ?? 0);
    const nextAt =
      prev?.lastAt && r._max.createdAt
        ? prev.lastAt > r._max.createdAt
          ? prev.lastAt
          : r._max.createdAt
        : (r._max.createdAt ?? prev?.lastAt ?? null);
    ordByPhone.set(p, { spent: nextSpent, lastAt: nextAt });
  }

  const customers = rawCustomers.map((c) => {
    const inv = invByCustomer.get(c.id);
    const normPhone = c.phone ? (normalizePhone(c.phone) ?? c.phone) : null;
    const ord = normPhone ? ordByPhone.get(normPhone) : undefined;
    const totalSpent = Math.max(inv?.spent ?? 0, ord?.spent ?? 0);
    const lastOrderAt =
      inv?.lastAt && ord?.lastAt
        ? inv.lastAt > ord.lastAt
          ? inv.lastAt
          : ord.lastAt
        : (inv?.lastAt ?? ord?.lastAt ?? null);
    return {
      ...c,
      totalSpent,
      lastOrderAt,
    };
  });

  const recentMessageCountsByPhone: Record<string, number> = {};
  for (const row of recentLogs) {
    recentMessageCountsByPhone[row.to] = row._count._all;
  }

  const evaluation = evaluateBroadcastAudience({
    customers,
    recentMessageCountsByPhone,
    store,
    filter: body,
  });

  res.json(evaluation);
});

whatsappCloudRouter.get("/compliance/opt-outs/export", async (req, res) => {
  const b = biz(req);
  const store = await loadComplianceStore(b.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-whatsapp-opt-outs.csv"');
  return res.send(formatOptOutRegistryCsv(store.optOuts));
});

// ---------------------------------------------------------------- Automated Chatbot Flows, Keyword Auto-Responders & Away Rules (Phase 94)

async function loadChatbotStore(businessId: string): Promise<WhatsAppChatbotStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_CHATBOT_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeChatbotStore(rule?.config);
}

async function saveChatbotStore(businessId: string, store: WhatsAppChatbotStore): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_CHATBOT_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_CHATBOT_RULE_TYPE,
      enabled: store.settings.enabled,
      config: store as unknown as object,
    },
    update: {
      enabled: store.settings.enabled,
      config: store as unknown as object,
    },
  });
}

const chatbotFlowCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string().trim().min(1).max(40)).min(1).max(15),
  matchType: z.enum(["CONTAINS", "EXACT", "STARTS_WITH"]).default("CONTAINS"),
  priority: z.number().int().min(1).max(100).default(50),
  replyText: z.string().trim().min(5).max(1500),
  includeStoreLink: z.boolean().default(false),
  tagCustomer: z.string().trim().max(32).optional().nullable(),
});

whatsappCloudRouter.get("/chatbot", async (req, res) => {
  const b = biz(req);
  const store = await loadChatbotStore(b.id);
  res.json({
    summary: summarizeChatbotStore(store),
    settings: store.settings,
    flows: store.flows,
  });
});

whatsappCloudRouter.put("/chatbot/settings", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const current = await loadChatbotStore(b.id);
  const next = normalizeChatbotStore({
    settings: { ...current.settings, ...(req.body ?? {}) },
    flows: current.flows,
  });
  await saveChatbotStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CHATBOT_SETTINGS_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        enabled: next.settings.enabled,
        welcomeEnabled: next.settings.welcomeEnabled,
        awayEnabled: next.settings.awayEnabled,
        businessStartHourIst: next.settings.businessStartHourIst,
        businessEndHourIst: next.settings.businessEndHourIst,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    summary: summarizeChatbotStore(next),
    settings: next.settings,
  });
});

whatsappCloudRouter.post("/chatbot/flows", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = chatbotFlowCreateSchema.parse(req.body ?? {});
  const current = await loadChatbotStore(b.id);
  if (current.flows.length >= 30) {
    throw new HttpError(400, "Maximum 30 chatbot flows reached. Delete an unused flow first.");
  }

  const created: ChatbotFlowRule = {
    id: `flow-${Date.now().toString(36)}`,
    name: body.name,
    enabled: body.enabled,
    keywords: Array.from(new Set(body.keywords.map((k) => k.toLowerCase()))),
    matchType: body.matchType,
    priority: body.priority,
    replyText: body.replyText,
    includeStoreLink: body.includeStoreLink,
    tagCustomer: body.tagCustomer || null,
    hitCount: 0,
    updatedAt: new Date().toISOString(),
  };

  const next = normalizeChatbotStore({
    settings: current.settings,
    flows: [created, ...current.flows],
  });
  await saveChatbotStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CHATBOT_FLOW_CREATED",
      targetType: "WhatsAppChatbotFlow",
      targetId: created.id,
      meta: { name: created.name, keywordsCount: created.keywords.length, priority: created.priority },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({
    ok: true,
    flow: created,
    summary: summarizeChatbotStore(next),
    flows: next.flows,
  });
});

whatsappCloudRouter.post("/chatbot/flows/seed", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const current = await loadChatbotStore(b.id);
  const existingIds = new Set(current.flows.map((f) => f.id));
  const starters = buildStarterChatbotFlows(b.name).filter((f) => !existingIds.has(f.id));

  let next = current;
  if (starters.length > 0) {
    next = normalizeChatbotStore({
      settings: current.settings,
      flows: [...starters, ...current.flows],
    });
    await saveChatbotStore(b.id, next);
    await prisma.auditLog.create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "WHATSAPP_CHATBOT_FLOWS_SEEDED",
        targetType: "Business",
        targetId: b.id,
        meta: { addedCount: starters.length },
        ip: req.ip ?? null,
      },
    });
  }

  res.status(201).json({
    ok: true,
    addedCount: starters.length,
    summary: summarizeChatbotStore(next),
    flows: next.flows,
  });
});

whatsappCloudRouter.patch("/chatbot/flows/:flowId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const flowId = param(req, "flowId");
  const body = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      enabled: z.boolean().optional(),
      keywords: z.array(z.string().trim().min(1).max(40)).min(1).max(15).optional(),
      matchType: z.enum(["CONTAINS", "EXACT", "STARTS_WITH"]).optional(),
      priority: z.number().int().min(1).max(100).optional(),
      replyText: z.string().trim().min(5).max(1500).optional(),
      includeStoreLink: z.boolean().optional(),
      tagCustomer: z.string().trim().max(32).optional().nullable(),
    })
    .parse(req.body ?? {});

  const current = await loadChatbotStore(b.id);
  const idx = current.flows.findIndex((f) => f.id === flowId);
  if (idx === -1) throw notFound("Chatbot flow");

  const prev = current.flows[idx];
  const updated: ChatbotFlowRule = {
    ...prev,
    name: body.name ?? prev.name,
    enabled: body.enabled ?? prev.enabled,
    keywords: body.keywords ? Array.from(new Set(body.keywords.map((k) => k.toLowerCase()))) : prev.keywords,
    matchType: body.matchType ?? prev.matchType,
    priority: body.priority ?? prev.priority,
    replyText: body.replyText ?? prev.replyText,
    includeStoreLink: body.includeStoreLink ?? prev.includeStoreLink,
    tagCustomer: body.tagCustomer !== undefined ? (body.tagCustomer || null) : prev.tagCustomer,
    updatedAt: new Date().toISOString(),
  };

  const nextFlows = [...current.flows];
  nextFlows[idx] = updated;
  const next = normalizeChatbotStore({ settings: current.settings, flows: nextFlows });
  await saveChatbotStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CHATBOT_FLOW_UPDATED",
      targetType: "WhatsAppChatbotFlow",
      targetId: flowId,
      meta: { name: updated.name, enabled: updated.enabled },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    flow: updated,
    summary: summarizeChatbotStore(next),
    flows: next.flows,
  });
});

whatsappCloudRouter.delete("/chatbot/flows/:flowId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const flowId = param(req, "flowId");
  const current = await loadChatbotStore(b.id);
  const target = current.flows.find((f) => f.id === flowId);
  if (!target) throw notFound("Chatbot flow");

  const next = normalizeChatbotStore({
    settings: current.settings,
    flows: current.flows.filter((f) => f.id !== flowId),
  });
  await saveChatbotStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_CHATBOT_FLOW_DELETED",
      targetType: "WhatsAppChatbotFlow",
      targetId: flowId,
      meta: { name: target.name },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    summary: summarizeChatbotStore(next),
    flows: next.flows,
  });
});

whatsappCloudRouter.post("/chatbot/simulate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      message: z.string().trim().min(1).max(1000),
      isFirstMessage: z.boolean().default(false),
      simulateAfterHours: z.boolean().default(false),
    })
    .parse(req.body ?? {});

  const store = await loadChatbotStore(b.id);
  // 17:30 UTC = 23:00 IST (after-hours), 07:30 UTC = 13:00 IST (midday business hours)
  const simulatedNow = body.simulateAfterHours
    ? new Date("2026-06-01T17:30:00.000Z")
    : new Date("2026-06-01T07:30:00.000Z");
  const storeUrl = b.storeSlug ? `${config.webUrl.replace(/\/$/, "")}/s/${b.storeSlug}` : null;

  const result = evaluateChatbotReply({
    store,
    inboundText: body.message,
    isFirstInboundInThread: body.isFirstMessage,
    businessName: b.name,
    storeUrl,
    address: b.address,
    phone: b.phone,
    now: simulatedNow,
  });

  res.json({ ok: true, result });
});

// ---------------------------------------------------------------- Transactional Automation Triggers (Phase 95)

async function loadTransactionalStore(businessId: string): Promise<WhatsAppTransactionalStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_TRANSACTIONAL_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeTransactionalStore(rule?.config);
}

async function saveTransactionalStore(
  businessId: string,
  store: WhatsAppTransactionalStore,
): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_TRANSACTIONAL_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_TRANSACTIONAL_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
    },
    update: {
      config: store as unknown as object,
    },
  });
}

function parseTriggerKey(raw: string): TransactionalTriggerKey {
  const upper = raw.trim().toUpperCase() as TransactionalTriggerKey;
  if (!TRANSACTIONAL_TRIGGER_KEYS.includes(upper)) {
    throw new HttpError(400, `Unsupported transactional trigger key: ${raw}`);
  }
  return upper;
}

whatsappCloudRouter.get("/triggers", async (req, res) => {
  const b = biz(req);
  const since24h = new Date(Date.now() - 86_400_000);

  const [store, compliance, dueCustomers, activeProducts, recentOrders24h, recentInvoices24h, recentLogs] = await Promise.all([
    loadTransactionalStore(b.id),
    loadComplianceStore(b.id),
    prisma.customer.findMany({
      where: { businessId: b.id, balance: { gt: 0 }, phone: { not: null } },
      select: { id: true, balance: true },
      take: 1000,
    }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      select: { id: true, stock: true, lowStockAt: true },
      take: 1000,
    }),
    prisma.order.count({ where: { businessId: b.id, createdAt: { gte: since24h } } }),
    prisma.invoice.count({ where: { businessId: b.id, date: { gte: since24h } } }),
    prisma.messageLog.findMany({
      where: {
        businessId: b.id,
        channel: "WHATSAPP",
        kind: { startsWith: "TRANSACTIONAL_" },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        kind: true,
        to: true,
        status: true,
        provider: true,
        body: true,
        error: true,
        createdAt: true,
      },
    }),
  ]);

  const pendingKhataTotalPaise = dueCustomers.reduce((sum, c) => sum + c.balance, 0);
  const lowStockCount = activeProducts.filter(
    (p) => p.stock !== null && p.lowStockAt !== null && p.stock <= p.lowStockAt,
  ).length;

  res.json({
    summary: summarizeTransactionalStore(store),
    quietHours: isInIstQuietHours(compliance.policy),
    candidates: {
      pendingKhataCount: dueCustomers.length,
      pendingKhataTotalPaise,
      lowStockCount,
      recentOrders24h,
      recentInvoices24h,
    },
    defaultOwnerPhone: b.phone ?? null,
    triggers: TRANSACTIONAL_TRIGGER_KEYS.map((k) => store.triggers[k]),
    recentLogs,
  });
});

whatsappCloudRouter.put("/triggers/:triggerKey", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const key = parseTriggerKey(param(req, "triggerKey"));
  const body = z
    .object({
      enabled: z.boolean().optional(),
      template: z.string().trim().min(5).max(1200).optional(),
      respectQuietHours: z.boolean().optional(),
      respectOptOut: z.boolean().optional(),
      cooldownHours: z.number().int().min(0).max(720).optional(),
      minAmountPaise: z.number().int().min(0).max(100_000_000).optional(),
      ownerPhone: z.string().trim().max(20).optional().nullable(),
    })
    .parse(req.body ?? {});

  const current = await loadTransactionalStore(b.id);
  const prev = current.triggers[key];
  const nextTrigger = {
    ...prev,
    ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
    ...(body.template !== undefined ? { template: body.template } : {}),
    ...(body.respectQuietHours !== undefined ? { respectQuietHours: body.respectQuietHours } : {}),
    ...(body.respectOptOut !== undefined ? { respectOptOut: prev.audience === "OWNER" ? false : body.respectOptOut } : {}),
    ...(body.cooldownHours !== undefined ? { cooldownHours: body.cooldownHours } : {}),
    ...(body.minAmountPaise !== undefined ? { minAmountPaise: body.minAmountPaise } : {}),
    ...(body.ownerPhone !== undefined ? { ownerPhone: prev.audience === "OWNER" ? (body.ownerPhone || null) : null } : {}),
    updatedAt: new Date().toISOString(),
  };

  const next = normalizeTransactionalStore({
    triggers: {
      ...current.triggers,
      [key]: nextTrigger,
    },
  });
  await saveTransactionalStore(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TRANSACTIONAL_TRIGGER_UPDATED",
      targetType: "WhatsAppTransactionalTrigger",
      targetId: key,
      meta: {
        enabled: next.triggers[key].enabled,
        cooldownHours: next.triggers[key].cooldownHours,
        minAmountPaise: next.triggers[key].minAmountPaise,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    trigger: next.triggers[key],
    summary: summarizeTransactionalStore(next),
  });
});

whatsappCloudRouter.post("/triggers/:triggerKey/preview", async (req, res) => {
  const b = biz(req);
  const key = parseTriggerKey(param(req, "triggerKey"));
  const body = z
    .object({
      template: z.string().trim().min(5).max(1200).optional(),
    })
    .parse(req.body ?? {});

  const [store, compliance] = await Promise.all([
    loadTransactionalStore(b.id),
    loadComplianceStore(b.id),
  ]);
  const rule = store.triggers[key];
  const baseWeb = config.webUrl.replace(/\/$/, "");
  const storeLink = b.storeSlug ? `${baseWeb}/s/${b.storeSlug}` : `${baseWeb}/s/shop`;

  const renderedBody = renderTransactionalMessage(body.template ?? rule.template, {
    name: "Ramesh Sharma",
    business: b.name,
    amountPaise: 125_000,
    order_no: "ORD-1042",
    invoice_no: "INV-2026-089",
    status: "READY FOR PICKUP",
    link: key === "INVOICE_ISSUED" ? `${baseWeb}/i/sample` : storeLink,
    product: "Premium Basmati Rice 5kg",
    stock: 2,
    threshold: 5,
  });

  res.json({
    ok: true,
    renderedBody,
    quietHours: isInIstQuietHours(compliance.policy),
  });
});

whatsappCloudRouter.post("/triggers/:triggerKey/test", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const key = parseTriggerKey(param(req, "triggerKey"));
  const body = z
    .object({
      phone: z.string().trim().min(8).max(20),
      template: z.string().trim().min(5).max(1200).optional(),
    })
    .parse(req.body ?? {});

  const toE164 = normalizePhone(body.phone);
  if (!toE164) {
    throw new HttpError(400, "Enter a valid 10-digit Indian phone number (e.g. 9876543210).");
  }

  const [store, cfg] = await Promise.all([
    loadTransactionalStore(b.id),
    loadCloudConfig(b.id),
  ]);
  const rule = store.triggers[key];
  const baseWeb = config.webUrl.replace(/\/$/, "");
  const storeLink = b.storeSlug ? `${baseWeb}/s/${b.storeSlug}` : `${baseWeb}/s/shop`;

  const renderedBody = renderTransactionalMessage(body.template ?? rule.template, {
    name: "Test Customer",
    business: b.name,
    amountPaise: 75_000,
    order_no: "ORD-TEST",
    invoice_no: "INV-TEST",
    status: "CONFIRMED",
    link: storeLink,
    product: "Sample Product",
    stock: 2,
    threshold: 5,
  });

  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);
  const sendResult = await sendWhatsAppTextMessage(toE164, renderedBody, {
    accessToken: token ?? undefined,
    phoneNumberId: cfg.phoneNumberId ?? undefined,
    apiVersion: cfg.apiVersion,
  });

  await prisma.messageLog.create({
    data: {
      businessId: b.id,
      channel: "WHATSAPP",
      kind: `TRANSACTIONAL_${key}`,
      provider: sendResult.provider,
      to: toE164,
      body: renderedBody,
      status: sendResult.ok ? "SENT" : "FAILED",
      providerRef: sendResult.ref ?? null,
      error: sendResult.error ?? null,
      automated: true,
    },
  });

  if (sendResult.ok) {
    const next = normalizeTransactionalStore({
      triggers: {
        ...store.triggers,
        [key]: {
          ...rule,
          sentCount: rule.sentCount + 1,
          lastTriggeredAt: new Date().toISOString(),
        },
      },
    });
    await saveTransactionalStore(b.id, next);
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TRANSACTIONAL_TRIGGER_TESTED",
      targetType: "WhatsAppTransactionalTrigger",
      targetId: key,
      meta: { to: toE164, ok: sendResult.ok, provider: sendResult.provider },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: sendResult.ok,
    result: sendResult,
    renderedBody,
    waLink: waLink(toE164, renderedBody),
  });
});

whatsappCloudRouter.post("/triggers/run-due", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const [store, compliance, cfg] = await Promise.all([
    loadTransactionalStore(b.id),
    loadComplianceStore(b.id),
    loadCloudConfig(b.id),
  ]);

  const quiet = isInIstQuietHours(compliance.policy);
  const optOutSet = new Set(compliance.optOuts.map((o) => normalizePhone(o.phone) ?? o.phone));
  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);
  const creds = {
    accessToken: token ?? undefined,
    phoneNumberId: cfg.phoneNumberId ?? undefined,
    apiVersion: cfg.apiVersion,
  };
  const baseWeb = config.webUrl.replace(/\/$/, "");
  const now = new Date();

  let khataSent = 0;
  let khataSkipped = 0;
  let lowStockSent = 0;
  let lowStockSkipped = 0;

  // 1) Khata Due Reminders
  const khataRule = store.triggers.KHATA_DUE_REMINDER;
  if (khataRule.enabled) {
    const dueCustomers = await prisma.customer.findMany({
      where: {
        businessId: b.id,
        balance: { gt: 0 },
        phone: { not: null },
      },
      select: {
        id: true,
        name: true,
        phone: true,
        balance: true,
        publicId: true,
        lastReminderAt: true,
      },
      take: 25,
    });

    for (const c of dueCustomers) {
      const toE164 = c.phone ? normalizePhone(c.phone) : null;
      if (!toE164) {
        khataSkipped++;
        continue;
      }
      const decision = evaluateTriggerDispatch({
        trigger: khataRule,
        isOptedOut: optOutSet.has(toE164),
        inQuietHours: quiet.inQuietHours,
        amountPaise: c.balance,
        lastSentAt: c.lastReminderAt,
        now,
      });
      if (!decision.allowed) {
        khataSkipped++;
        continue;
      }

      const rendered = renderTransactionalMessage(khataRule.template, {
        name: c.name,
        business: b.name,
        amountPaise: c.balance,
        link: `${baseWeb}/p/${c.publicId}`,
      });
      const sendResult = await sendWhatsAppTextMessage(toE164, rendered, creds);
      await prisma.messageLog.create({
        data: {
          businessId: b.id,
          customerId: c.id,
          channel: "WHATSAPP",
          kind: "TRANSACTIONAL_KHATA_DUE_REMINDER",
          provider: sendResult.provider,
          to: toE164,
          body: rendered,
          status: sendResult.ok ? "SENT" : "FAILED",
          providerRef: sendResult.ref ?? null,
          error: sendResult.error ?? null,
          automated: true,
        },
      });
      if (sendResult.ok) {
        khataSent++;
        await prisma.customer.update({
          where: { id: c.id },
          data: { lastReminderAt: now, remindersSent: { increment: 1 } },
        });
      } else {
        khataSkipped++;
      }
    }
  }

  // 2) Low-Stock Owner Alerts
  const stockRule = store.triggers.LOW_STOCK_OWNER_ALERT;
  const ownerTarget = normalizePhone(stockRule.ownerPhone || b.phone || "");
  if (stockRule.enabled && ownerTarget) {
    const activeProducts = await prisma.product.findMany({
      where: { businessId: b.id, active: true },
      select: { id: true, name: true, stock: true, lowStockAt: true },
      take: 200,
    });
    const lowItems = activeProducts
      .filter((p): p is { id: string; name: string; stock: number; lowStockAt: number } => p.stock !== null && p.lowStockAt !== null && p.stock <= p.lowStockAt)
      .slice(0, 10);
    const decision = evaluateTriggerDispatch({
      trigger: stockRule,
      isOptedOut: false,
      inQuietHours: quiet.inQuietHours,
      lastSentAt: stockRule.lastTriggeredAt,
      now,
    });

    if (!decision.allowed) {
      lowStockSkipped += lowItems.length;
    } else {
      for (const item of lowItems) {
        const rendered = renderTransactionalMessage(stockRule.template, {
          business: b.name,
          product: item.name,
          stock: item.stock,
          threshold: item.lowStockAt,
        });
        const sendResult = await sendWhatsAppTextMessage(ownerTarget, rendered, creds);
        await prisma.messageLog.create({
          data: {
            businessId: b.id,
            channel: "WHATSAPP",
            kind: "TRANSACTIONAL_LOW_STOCK_OWNER_ALERT",
            provider: sendResult.provider,
            to: ownerTarget,
            body: rendered,
            status: sendResult.ok ? "SENT" : "FAILED",
            providerRef: sendResult.ref ?? null,
            error: sendResult.error ?? null,
            automated: true,
          },
        });
        if (sendResult.ok) {
          lowStockSent++;
        } else {
          lowStockSkipped++;
        }
      }
    }
  }

  if (khataSent > 0 || lowStockSent > 0) {
    const nowIso = now.toISOString();
    const next = normalizeTransactionalStore({
      triggers: {
        ...store.triggers,
        KHATA_DUE_REMINDER: {
          ...khataRule,
          sentCount: khataRule.sentCount + khataSent,
          lastTriggeredAt: khataSent > 0 ? nowIso : khataRule.lastTriggeredAt,
        },
        LOW_STOCK_OWNER_ALERT: {
          ...stockRule,
          sentCount: stockRule.sentCount + lowStockSent,
          lastTriggeredAt: lowStockSent > 0 ? nowIso : stockRule.lastTriggeredAt,
        },
      },
    });
    await saveTransactionalStore(b.id, next);
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_TRANSACTIONAL_RUN_DUE_EXECUTED",
      targetType: "Business",
      targetId: b.id,
      meta: { khataSent, khataSkipped, lowStockSent, lowStockSkipped },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    khataSent,
    khataSkipped,
    lowStockSent,
    lowStockSkipped,
  });
});

whatsappCloudRouter.get("/triggers/logs/export", async (req, res) => {
  const b = biz(req);
  const rows = await prisma.messageLog.findMany({
    where: {
      businessId: b.id,
      channel: "WHATSAPP",
      kind: { startsWith: "TRANSACTIONAL_" },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      createdAt: true,
      kind: true,
      to: true,
      status: true,
      provider: true,
      body: true,
      error: true,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-whatsapp-transactional-logs.csv"');
  return res.send(formatTransactionalLogsCsv(rows));
});

// ---------------------------------------------------------------- Multi-Channel Communication Fallback & Cost Routing (Phase 96)

async function loadFallbackPolicy(businessId: string): Promise<FallbackRoutingPolicy> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: COMM_FALLBACK_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeFallbackPolicy(rule?.config);
}

async function saveFallbackPolicy(businessId: string, policy: FallbackRoutingPolicy): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: COMM_FALLBACK_RULE_TYPE } },
    create: {
      businessId,
      type: COMM_FALLBACK_RULE_TYPE,
      enabled: policy.enabled,
      config: policy as unknown as object,
    },
    update: {
      enabled: policy.enabled,
      config: policy as unknown as object,
    },
  });
}

whatsappCloudRouter.get("/fallback", async (req, res) => {
  const b = biz(req);
  const since30d = new Date(Date.now() - 30 * 86_400_000);

  const [policy, compliance, groupedStats, recentFailed] = await Promise.all([
    loadFallbackPolicy(b.id),
    loadComplianceStore(b.id),
    prisma.messageLog.groupBy({
      by: ["channel", "status"],
      where: {
        businessId: b.id,
        kind: { not: "INBOUND" },
        createdAt: { gte: since30d },
      },
      _count: { _all: true },
    }),
    prisma.messageLog.findMany({
      where: {
        businessId: b.id,
        status: "FAILED",
        createdAt: { gte: since30d },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        channel: true,
        kind: true,
        to: true,
        body: true,
        provider: true,
        error: true,
        createdAt: true,
      },
    }),
  ]);

  const statRows = groupedStats.map((g) => ({
    channel: g.channel,
    status: g.status,
    count: g._count._all,
  }));

  res.json({
    policy,
    quietHours: isInIstQuietHours(compliance.policy),
    providers: {
      whatsapp: config.whatsapp.provider,
      sms: sms.name,
      voice: voice.name,
    },
    health: summarizeChannelHealth(statRows, policy),
    recentFailed,
  });
});

whatsappCloudRouter.put("/fallback/policy", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      mode: z.enum(ROUTING_MODES).optional(),
      channelOrder: z.array(z.enum(COMM_CHANNELS)).min(1).max(3).optional(),
      enabledChannels: z
        .object({
          WHATSAPP: z.boolean().optional(),
          SMS: z.boolean().optional(),
          CALL: z.boolean().optional(),
        })
        .optional(),
      maxRetriesPerChannel: z.number().int().min(0).max(3).optional(),
      retryBackoffSeconds: z.number().int().min(15).max(3600).optional(),
      maxCostPerMessagePaise: z.number().int().min(0).max(50_000).optional(),
      costPaise: z
        .object({
          WHATSAPP: z.number().int().min(0).max(10_000).optional(),
          SMS: z.number().int().min(0).max(10_000).optional(),
          CALL: z.number().int().min(0).max(10_000).optional(),
        })
        .optional(),
      respectQuietHoursForVoice: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const current = await loadFallbackPolicy(b.id);
  const next = normalizeFallbackPolicy({
    ...current,
    ...body,
    enabledChannels: { ...current.enabledChannels, ...(body.enabledChannels ?? {}) },
    costPaise: { ...current.costPaise, ...(body.costPaise ?? {}) },
    updatedAt: new Date().toISOString(),
  });
  await saveFallbackPolicy(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "COMM_FALLBACK_POLICY_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        enabled: next.enabled,
        mode: next.mode,
        channelOrder: next.channelOrder,
        maxRetriesPerChannel: next.maxRetriesPerChannel,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, policy: next });
});

whatsappCloudRouter.post("/fallback/simulate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      isUrgent: z.boolean().default(false),
      simulateQuietHours: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const [policy, compliance] = await Promise.all([
    loadFallbackPolicy(b.id),
    loadComplianceStore(b.id),
  ]);
  const inQuietHours =
    body.simulateQuietHours !== undefined
      ? body.simulateQuietHours
      : isInIstQuietHours(compliance.policy).inQuietHours;

  const plan = resolveChannelExecutionPlan({
    policy,
    isUrgent: body.isUrgent,
    inQuietHours,
  });

  res.json({ ok: true, inQuietHours, plan });
});

whatsappCloudRouter.post("/fallback/test-dispatch", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      phone: z.string().trim().min(8).max(20),
      message: z.string().trim().min(5).max(1200),
      isUrgent: z.boolean().default(false),
      simulateFailChannels: z.array(z.enum(COMM_CHANNELS)).max(3).default([]),
    })
    .parse(req.body ?? {});

  const toE164 = normalizePhone(body.phone);
  if (!toE164) {
    throw new HttpError(400, "Enter a valid 10-digit Indian phone number (e.g. 9876543210).");
  }

  const [policy, compliance, cfg] = await Promise.all([
    loadFallbackPolicy(b.id),
    loadComplianceStore(b.id),
    loadCloudConfig(b.id),
  ]);
  const quiet = isInIstQuietHours(compliance.policy);
  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);
  const failSet = new Set<CommChannel>(body.simulateFailChannels);

  const result = await executeMultiChannelDispatch({
    toE164,
    body: body.message,
    policy,
    isUrgent: body.isUrgent,
    inQuietHours: quiet.inQuietHours,
    senders: {
      WHATSAPP: async (to, msg) => {
        if (failSet.has("WHATSAPP")) {
          return { ok: false, provider: config.whatsapp.provider, error: "Simulated WhatsApp outage" };
        }
        return sendWhatsAppTextMessage(to, msg, {
          accessToken: token ?? undefined,
          phoneNumberId: cfg.phoneNumberId ?? undefined,
          apiVersion: cfg.apiVersion,
        });
      },
      SMS: async (to, msg) => {
        if (failSet.has("SMS")) {
          return { ok: false, provider: sms.name, error: "Simulated SMS outage" };
        }
        return sms.send(to, msg);
      },
      CALL: async (to, msg) => {
        if (failSet.has("CALL")) {
          return { ok: false, provider: voice.name, error: "Simulated Voice outage" };
        }
        return voice.call(to, msg);
      },
    },
  });

  if (result.attempts.length > 0) {
    await prisma.messageLog.createMany({
      data: result.attempts.map((a) => ({
        businessId: b.id,
        channel: a.channel,
        kind: result.fallbackTriggered ? "FALLBACK_TEST_CASCADE" : "FALLBACK_TEST",
        provider: a.provider,
        to: toE164,
        body: body.message,
        status: a.ok ? "SENT" : "FAILED",
        providerRef: a.ref ?? null,
        error: a.error ?? null,
        automated: true,
      })),
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "COMM_FALLBACK_TEST_DISPATCHED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        delivered: result.delivered,
        finalChannel: result.finalChannel,
        fallbackTriggered: result.fallbackTriggered,
        attempts: result.attempts.length,
        totalCostPaise: result.totalCostPaise,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: result.delivered, result });
});

whatsappCloudRouter.post("/fallback/retry/:logId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const logId = param(req, "logId");
  const existing = await prisma.messageLog.findFirst({
    where: { id: logId, businessId: b.id },
  });
  if (!existing) throw notFound("MessageLog");

  const toE164 = normalizePhone(existing.to) ?? existing.to;
  const [policy, compliance, cfg] = await Promise.all([
    loadFallbackPolicy(b.id),
    loadComplianceStore(b.id),
    loadCloudConfig(b.id),
  ]);
  const quiet = isInIstQuietHours(compliance.policy);
  const { token } = decryptWhatsAppToken(cfg.encryptedAccessToken);

  const result = await executeMultiChannelDispatch({
    toE164,
    body: existing.body,
    policy,
    isUrgent: false,
    inQuietHours: quiet.inQuietHours,
    senders: {
      WHATSAPP: (to, msg) =>
        sendWhatsAppTextMessage(to, msg, {
          accessToken: token ?? undefined,
          phoneNumberId: cfg.phoneNumberId ?? undefined,
          apiVersion: cfg.apiVersion,
        }),
      SMS: (to, msg) => sms.send(to, msg),
      CALL: (to, msg) => voice.call(to, msg),
    },
  });

  if (result.attempts.length > 0) {
    await prisma.messageLog.createMany({
      data: result.attempts.map((a) => ({
        businessId: b.id,
        customerId: existing.customerId,
        campaignId: existing.campaignId,
        channel: a.channel,
        kind: "FALLBACK_RETRY",
        provider: a.provider,
        to: toE164,
        body: existing.body,
        status: a.ok ? "SENT" : "FAILED",
        providerRef: a.ref ?? null,
        error: a.error ?? null,
        automated: true,
      })),
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "COMM_FALLBACK_RETRY_EXECUTED",
      targetType: "MessageLog",
      targetId: logId,
      meta: {
        delivered: result.delivered,
        finalChannel: result.finalChannel,
        fallbackTriggered: result.fallbackTriggered,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: result.delivered, result });
});

whatsappCloudRouter.get("/fallback/export", async (req, res) => {
  const b = biz(req);
  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.messageLog.findMany({
    where: {
      businessId: b.id,
      kind: { not: "INBOUND" },
      createdAt: { gte: since30d },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
    select: {
      createdAt: true,
      channel: true,
      kind: true,
      to: true,
      status: true,
      provider: true,
      error: true,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-multichannel-logs-30d.csv"');
  return res.send(formatFallbackLogsCsv(rows));
});

// ---------------------------------------------------------------- WhatsApp Commerce & Catalog Links (Phase 97)

async function loadCommerceConfig(businessId: string): Promise<WhatsAppCommerceConfig> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: WHATSAPP_COMMERCE_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeCommerceConfig(rule?.config);
}

async function saveCommerceConfig(businessId: string, cfg: WhatsAppCommerceConfig): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: WHATSAPP_COMMERCE_RULE_TYPE } },
    create: {
      businessId,
      type: WHATSAPP_COMMERCE_RULE_TYPE,
      enabled: cfg.enabled,
      config: cfg as unknown as object,
    },
    update: {
      enabled: cfg.enabled,
      config: cfg as unknown as object,
    },
  });
}

whatsappCloudRouter.get("/commerce", async (req, res) => {
  const b = biz(req);
  const [commerceCfg, products] = await Promise.all([
    loadCommerceConfig(b.id),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { name: "asc" },
      take: 100,
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        stock: true,
        category: true,
      },
    }),
  ]);

  const baseWeb = config.webUrl.replace(/\/$/, "");
  const storeUrl = b.storeSlug ? `${baseWeb}/s/${b.storeSlug}` : null;

  const cards = products.map((product) =>
    buildProductWhatsAppCard({
      product,
      businessName: b.name,
      businessPhone: b.phone,
      storeUrl,
      config: commerceCfg,
    }),
  );

  const readiness = evaluateCatalogCommerceReadiness({
    products,
    config: commerceCfg,
    businessPhone: b.phone,
    storeSlug: b.storeSlug,
  });

  res.json({
    config: commerceCfg,
    defaultOrderPhone: b.phone ?? null,
    storeUrl,
    readiness,
    cards,
  });
});

whatsappCloudRouter.put("/commerce/config", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      whatsappOrderPhone: z.string().trim().max(20).optional().nullable(),
      upiId: z.string().trim().max(100).optional().nullable(),
      upiPayeeName: z.string().trim().max(80).optional().nullable(),
      catalogHeadline: z.string().trim().min(3).max(120).optional(),
      defaultGreeting: z.string().trim().min(3).max(300).optional(),
      includePriceInCard: z.boolean().optional(),
      includeUpiInCart: z.boolean().optional(),
      deliveryNote: z.string().trim().max(200).optional(),
    })
    .parse(req.body ?? {});

  if (body.upiId && body.upiId.trim().length > 0 && !isValidUpiVpa(body.upiId)) {
    throw new HttpError(400, "Enter a valid UPI ID (VPA), e.g. shopname@okhdfcbank.");
  }

  const current = await loadCommerceConfig(b.id);
  const next = normalizeCommerceConfig({
    ...current,
    ...body,
    updatedAt: new Date().toISOString(),
  });
  await saveCommerceConfig(b.id, next);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_COMMERCE_CONFIG_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        enabled: next.enabled,
        hasOrderPhone: Boolean(next.whatsappOrderPhone),
        hasUpiId: Boolean(next.upiId),
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, config: next });
});

whatsappCloudRouter.post("/commerce/cart-link", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      items: z
        .array(
          z.object({
            productId: z.string().trim().min(1),
            quantity: z.number().int().min(1).max(999),
          }),
        )
        .min(1)
        .max(25),
      customerName: z.string().trim().max(80).optional(),
    })
    .parse(req.body ?? {});

  const ids = Array.from(new Set(body.items.map((i) => i.productId)));
  const [commerceCfg, products] = await Promise.all([
    loadCommerceConfig(b.id),
    prisma.product.findMany({
      where: { businessId: b.id, id: { in: ids } },
      select: { id: true, name: true, description: true, price: true, stock: true, category: true },
    }),
  ]);

  const byId = new Map(products.map((p) => [p.id, p]));
  const cartItems = body.items
    .map((i) => {
      const product = byId.get(i.productId);
      return product ? { product, quantity: i.quantity } : null;
    })
    .filter((x): x is { product: (typeof products)[number]; quantity: number } => Boolean(x));

  if (cartItems.length === 0) {
    throw new HttpError(400, "No valid workspace products matched the requested cart items.");
  }

  const baseWeb = config.webUrl.replace(/\/$/, "");
  const storeUrl = b.storeSlug ? `${baseWeb}/s/${b.storeSlug}` : null;

  const cart = buildQuickOrderCartMessage({
    items: cartItems,
    businessName: b.name,
    businessPhone: b.phone,
    storeUrl,
    customerName: body.customerName,
    config: commerceCfg,
  });

  res.json({ ok: true, cart });
});

whatsappCloudRouter.post("/commerce/send-card", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      phone: z.string().trim().min(8).max(20),
      message: z.string().trim().min(5).max(2000),
      kind: z.enum(["COMMERCE_PRODUCT_CARD", "COMMERCE_CART_LINK"]).default("COMMERCE_PRODUCT_CARD"),
    })
    .parse(req.body ?? {});

  const toE164 = normalizePhone(body.phone);
  if (!toE164) {
    throw new HttpError(400, "Enter a valid 10-digit Indian phone number (e.g. 9876543210).");
  }

  const [commerceCfg, cloudCfg] = await Promise.all([
    loadCommerceConfig(b.id),
    loadCloudConfig(b.id),
  ]);
  const { token } = decryptWhatsAppToken(cloudCfg.encryptedAccessToken);

  const sendResult = await sendWhatsAppTextMessage(toE164, body.message, {
    accessToken: token ?? undefined,
    phoneNumberId: cloudCfg.phoneNumberId ?? undefined,
    apiVersion: cloudCfg.apiVersion,
  });

  await prisma.messageLog.create({
    data: {
      businessId: b.id,
      channel: "WHATSAPP",
      kind: body.kind,
      provider: sendResult.provider,
      to: toE164,
      body: body.message,
      status: sendResult.ok ? "SENT" : "FAILED",
      providerRef: sendResult.ref ?? null,
      error: sendResult.error ?? null,
    },
  });

  if (sendResult.ok) {
    await saveCommerceConfig(b.id, {
      ...commerceCfg,
      sharedCount: commerceCfg.sharedCount + 1,
      updatedAt: new Date().toISOString(),
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "WHATSAPP_COMMERCE_SHARED",
      targetType: "Business",
      targetId: b.id,
      meta: { kind: body.kind, to: toE164, ok: sendResult.ok, provider: sendResult.provider },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: sendResult.ok,
    result: sendResult,
    waLink: waLink(toE164, body.message),
  });
});

whatsappCloudRouter.get("/commerce/export", async (req, res) => {
  const b = biz(req);
  const [commerceCfg, products] = await Promise.all([
    loadCommerceConfig(b.id),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { name: "asc" },
      take: 500,
      select: { id: true, name: true, description: true, price: true, stock: true, category: true },
    }),
  ]);

  const baseWeb = config.webUrl.replace(/\/$/, "");
  const storeUrl = b.storeSlug ? `${baseWeb}/s/${b.storeSlug}` : null;
  const cards = products.map((product) =>
    buildProductWhatsAppCard({
      product,
      businessName: b.name,
      businessPhone: b.phone,
      storeUrl,
      config: commerceCfg,
    }),
  );

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-whatsapp-commerce-catalog.csv"');
  return res.send(formatCommerceCatalogCsv(cards));
});

// ---------------------------------------------------------------- Communication Delivery Analytics & Broadcast ROI (Phase 98)

async function computeBusinessCommAnalytics(businessId: string, days: number) {
  const clampedDays = [7, 30, 90].includes(days) ? days : 30;
  const since2x = new Date(Date.now() - clampedDays * 2 * 86_400_000);

  const [policy, messages, campaigns, orders] = await Promise.all([
    loadFallbackPolicy(businessId),
    prisma.messageLog.findMany({
      where: { businessId, createdAt: { gte: since2x } },
      select: {
        channel: true,
        kind: true,
        status: true,
        to: true,
        campaignId: true,
        automated: true,
        createdAt: true,
      },
      take: 5000,
    }),
    prisma.campaign.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        name: true,
        channel: true,
        status: true,
        sentCount: true,
        failedCount: true,
        sentAt: true,
        createdAt: true,
      },
    }),
    prisma.order.findMany({
      where: { businessId, createdAt: { gte: since2x } },
      select: {
        id: true,
        customerPhone: true,
        total: true,
        status: true,
        createdAt: true,
      },
      take: 3000,
    }),
  ]);

  return buildCommunicationAnalyticsReport({
    days: clampedDays,
    messages,
    campaigns,
    orders,
    costPaise: policy.costPaise,
  });
}

whatsappCloudRouter.get("/analytics", async (req, res) => {
  const b = biz(req);
  const days = Number(req.query.days) || 30;
  const report = await computeBusinessCommAnalytics(b.id, days);
  res.json(report);
});

whatsappCloudRouter.get("/analytics/export", async (req, res) => {
  const b = biz(req);
  const days = Number(req.query.days) || 30;
  const report = await computeBusinessCommAnalytics(b.id, days);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-comm-analytics-${report.days}d.csv"`);
  return res.send(formatCommAnalyticsCsv(report));
});

// ---------------------------------------------------------------- Executive Communication Report & White-Label Export (Phase 99)

async function buildBusinessCommExecutiveReport(
  b: ReturnType<typeof biz>,
  days: number,
  branding?: Partial<CommReportBranding>,
) {
  const clampedDays = [7, 30, 90].includes(days) ? days : 30;
  const [
    cloudCfg,
    registry,
    inboxStore,
    complianceStore,
    chatbotStore,
    transactionalStore,
    fallbackPolicy,
    commerceCfg,
    products,
    analytics,
  ] = await Promise.all([
    loadCloudConfig(b.id),
    loadTemplateRegistry(b.id),
    loadInboxStore(b.id),
    loadComplianceStore(b.id),
    loadChatbotStore(b.id),
    loadTransactionalStore(b.id),
    loadFallbackPolicy(b.id),
    loadCommerceConfig(b.id),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      take: 200,
      select: { id: true, name: true, description: true, price: true, stock: true, category: true },
    }),
    computeBusinessCommAnalytics(b.id, clampedDays),
  ]);

  const pubCloud = buildPublicConfig(cloudCfg);
  const webhook = evaluateWebhookReadiness({
    appSecretConfigured: Boolean(config.whatsapp.appSecret),
    verifyTokenConfigured: Boolean(config.whatsapp.webhookVerifyToken),
    publicApiUrl: config.publicApiUrl,
  });
  const tplSummary = summarizeTemplateRegistry(registry.templates);
  const inboxSummary = summarizeWhatsAppInbox(inboxStore.threads);
  const botSummary = summarizeChatbotStore(chatbotStore);
  const trigSummary = summarizeTransactionalStore(transactionalStore);
  const commerceReadiness = evaluateCatalogCommerceReadiness({
    products,
    config: commerceCfg,
    businessPhone: b.phone,
    storeSlug: b.storeSlug,
  });

  const repliedThreads = inboxStore.threads.filter((t) =>
    t.messages.some((m) => m.direction === "OUTBOUND"),
  ).length;

  return buildCommExecutiveReport({
    businessName: b.name,
    city: b.city,
    windowDays: clampedDays,
    connectionState: pubCloud.connectionState,
    tokenEncrypted: pubCloud.tokenEncryption === "ENCRYPTED",
    webhookScore: webhook.score,
    approvedTemplatesCount: tplSummary.approved,
    totalTemplatesCount: tplSummary.total,
    inboxTotalThreads: inboxSummary.kpis.totalThreads,
    inboxOpenThreads: inboxSummary.kpis.openThreads,
    inboxRepliedThreads: repliedThreads,
    inboxActive24hWindows: inboxSummary.kpis.activeWindow24h,
    complianceScore: computeComplianceScore(complianceStore.policy),
    optOutCount: complianceStore.optOuts.length,
    chatbotEnabled: chatbotStore.settings.enabled,
    activeChatbotFlows: botSummary.enabledFlows,
    activeTransactionalTriggers: trigSummary.enabledCount,
    fallbackEnabled: fallbackPolicy.enabled,
    fallbackMode: fallbackPolicy.mode,
    commerceReadinessScore: commerceReadiness.score,
    commerceUpiConfigured: Boolean(commerceCfg.upiId),
    analytics,
    branding,
  });
}

whatsappCloudRouter.get("/executive-report", async (req, res) => {
  const b = biz(req);
  const days = Number(req.query.days) || 30;
  const report = await buildBusinessCommExecutiveReport(b, days);
  res.json(report);
});

whatsappCloudRouter.post("/executive-report/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      days: z.number().int().optional(),
      format: z.enum(["html", "markdown"]).default("html"),
      branding: z
        .object({
          agencyName: z.string().max(64).optional(),
          accentColor: z.string().max(16).optional(),
          executiveNote: z.string().max(400).optional(),
          hideDepioroBranding: z.boolean().optional(),
        })
        .optional(),
    })
    .parse(req.body ?? {});

  const report = await buildBusinessCommExecutiveReport(b, body.days ?? 30, body.branding);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "COMM_EXECUTIVE_REPORT_EXPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        windowDays: report.windowDays,
        format: body.format,
        overallScore: report.overallScore,
        whiteLabel: report.branding.hideDepioroBranding,
      },
      ip: req.ip ?? null,
    },
  });

  if (body.format === "markdown") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="depioro-comm-executive-report-${report.windowDays}d.md"`,
    );
    return res.send(formatCommExecutiveReportMarkdown(report));
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="depioro-comm-executive-report-${report.windowDays}d.html"`,
  );
  return res.send(renderCommExecutiveReportHtml(report));
});
