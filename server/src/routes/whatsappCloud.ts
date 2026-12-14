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
  sendWhatsAppTemplateMessage,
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
