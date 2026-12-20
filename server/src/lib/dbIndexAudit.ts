export type IndexSeverity = "CRITICAL" | "HIGH" | "MEDIUM";

export interface RequiredCompositeIndex {
  model: string;
  fields: string[];
  purpose: string;
  severity: IndexSeverity;
}

export interface ParsedModelIndexes {
  model: string;
  indexes: string[][];
  uniques: string[][];
}

export interface SchemaIndexAuditResult {
  totalRequired: number;
  coveredCount: number;
  coveragePct: number;
  missing: RequiredCompositeIndex[];
  covered: RequiredCompositeIndex[];
  modelsAudited: number;
}

export interface ExplainNode {
  "Node Type"?: string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Total Cost"?: number;
  "Actual Total Time"?: number;
  "Actual Rows"?: number;
  "Plan Rows"?: number;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Plans?: ExplainNode[];
}

export interface ExplainScanFinding {
  nodeType: string;
  relation: string;
  actualTimeMs: number;
  actualRows: number;
  planRows: number;
  sharedReadBlocks: number;
}

export interface ExplainPlanAuditResult {
  planningTimeMs: number;
  executionTimeMs: number;
  totalCost: number;
  sharedHitBlocks: number;
  sharedReadBlocks: number;
  bufferHitRatio: number;
  seqScans: ExplainScanFinding[];
  indexScans: number;
  slowNodes: ExplainScanFinding[];
  warnings: string[];
  grade: "A" | "B" | "C" | "D";
}

export const REQUIRED_COMPOSITE_INDEXES: RequiredCompositeIndex[] = [
  { model: "Customer", fields: ["businessId", "name"], purpose: "Customer directory alpha sort", severity: "HIGH" },
  { model: "Customer", fields: ["businessId", "balance"], purpose: "Khata due list & payment reminders", severity: "CRITICAL" },
  { model: "Customer", fields: ["businessId", "phone"], purpose: "WhatsApp/CRM phone lookup & dedupe", severity: "CRITICAL" },
  { model: "LedgerEntry", fields: ["customerId", "date"], purpose: "Customer Khata statement history", severity: "HIGH" },
  { model: "LedgerEntry", fields: ["businessId", "date"], purpose: "Workspace cashflow timeline", severity: "HIGH" },
  { model: "LedgerEntry", fields: ["businessId", "type", "date"], purpose: "Gave/Got cashflow aggregations", severity: "MEDIUM" },
  { model: "Product", fields: ["businessId", "name"], purpose: "Catalog search & alpha sort", severity: "HIGH" },
  { model: "Product", fields: ["businessId", "active", "showInStore"], purpose: "Public storefront catalog filter", severity: "CRITICAL" },
  { model: "Invoice", fields: ["businessId", "date"], purpose: "Invoice list & monthly GST reports", severity: "HIGH" },
  { model: "Invoice", fields: ["businessId", "status", "date"], purpose: "Unpaid/partial/paid invoice filtering", severity: "CRITICAL" },
  { model: "Invoice", fields: ["businessId", "customerId", "date"], purpose: "Customer billing history (Contact 360)", severity: "HIGH" },
  { model: "Order", fields: ["businessId", "createdAt"], purpose: "Recent storefront orders feed", severity: "HIGH" },
  { model: "Order", fields: ["businessId", "status", "createdAt"], purpose: "Open/accepted/ready order queues", severity: "CRITICAL" },
  { model: "Campaign", fields: ["businessId", "status", "scheduledAt"], purpose: "Scheduled broadcast dispatcher", severity: "CRITICAL" },
  { model: "Campaign", fields: ["businessId", "createdAt"], purpose: "Campaign history listing", severity: "HIGH" },
  { model: "MessageLog", fields: ["businessId", "createdAt"], purpose: "Communication log timeline", severity: "HIGH" },
  { model: "MessageLog", fields: ["businessId", "kind", "createdAt"], purpose: "Trigger & reminder analytics", severity: "HIGH" },
  { model: "MessageLog", fields: ["businessId", "status", "createdAt"], purpose: "Delivery failure monitoring", severity: "HIGH" },
  { model: "SocialPost", fields: ["businessId", "createdAt"], purpose: "Content studio feed", severity: "HIGH" },
  { model: "SocialPost", fields: ["businessId", "status", "scheduledAt"], purpose: "Due social post publisher worker", severity: "CRITICAL" },
  { model: "SocialPost", fields: ["businessId", "approval", "createdAt"], purpose: "Approval queue & client portal", severity: "HIGH" },
  { model: "GoogleReview", fields: ["businessId", "replyStatus"], purpose: "Unreplied review inbox filter", severity: "CRITICAL" },
  { model: "GoogleReview", fields: ["businessId", "rating", "createdAt"], purpose: "Low-rating recovery & sentiment analytics", severity: "HIGH" },
  { model: "GoogleReview", fields: ["businessId", "reviewedAt"], purpose: "Review velocity & chronology", severity: "HIGH" },
  { model: "Payment", fields: ["businessId", "createdAt"], purpose: "Billing payment history", severity: "HIGH" },
  { model: "Payment", fields: ["businessId", "status", "createdAt"], purpose: "Paid/failed payment reconciliation", severity: "HIGH" },
  { model: "AiCreditLedger", fields: ["businessId", "createdAt"], purpose: "Credit ledger timeline", severity: "HIGH" },
  { model: "AiCreditLedger", fields: ["businessId", "reason", "createdAt"], purpose: "AI burn forecast by module/reason", severity: "HIGH" },
  { model: "Notification", fields: ["businessId", "createdAt"], purpose: "Notification center timeline", severity: "HIGH" },
  { model: "Notification", fields: ["businessId", "readAt", "createdAt"], purpose: "Unread badge & inbox filtering", severity: "CRITICAL" },
  { model: "AuditLog", fields: ["businessId", "createdAt"], purpose: "Workspace compliance audit trail", severity: "HIGH" },
  { model: "AuditLog", fields: ["businessId", "action", "createdAt"], purpose: "Filtered security/audit queries", severity: "HIGH" },
  { model: "SupportTicket", fields: ["userId", "createdAt"], purpose: "User support ticket inbox", severity: "HIGH" },
  { model: "SupportTicket", fields: ["status", "createdAt"], purpose: "Admin support SLA queue", severity: "HIGH" },
  { model: "SupportTicket", fields: ["businessId", "status", "createdAt"], purpose: "Workspace-scoped ticket triage", severity: "HIGH" },
  { model: "CrmLead", fields: ["businessId", "status", "updatedAt"], purpose: "CRM active lead list", severity: "CRITICAL" },
  { model: "CrmLead", fields: ["businessId", "stageId", "updatedAt"], purpose: "CRM Kanban stage column fetch", severity: "CRITICAL" },
  { model: "CrmLead", fields: ["businessId", "phone"], purpose: "CRM phone dedupe & webhook capture", severity: "CRITICAL" },
];

export function parsePrismaSchemaIndexes(schemaText: string): Record<string, ParsedModelIndexes> {
  const result: Record<string, ParsedModelIndexes> = {};
  const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let match: RegExpExecArray | null;

  while ((match = modelRegex.exec(schemaText)) !== null) {
    const model = match[1];
    const body = match[2];
    const indexes: string[][] = [];
    const uniques: string[][] = [];

    const idxRegex = /@@index\(\s*\[([^\]]+)\]/g;
    let idxMatch: RegExpExecArray | null;
    while ((idxMatch = idxRegex.exec(body)) !== null) {
      const fields = idxMatch[1]
        .split(",")
        .map((f) => f.trim().split(/[\s(]/)[0])
        .filter(Boolean);
      if (fields.length > 0) indexes.push(fields);
    }

    const uniqRegex = /@@unique\(\s*\[([^\]]+)\]/g;
    let uniqMatch: RegExpExecArray | null;
    while ((uniqMatch = uniqRegex.exec(body)) !== null) {
      const fields = uniqMatch[1]
        .split(",")
        .map((f) => f.trim().split(/[\s(]/)[0])
        .filter(Boolean);
      if (fields.length > 0) uniques.push(fields);
    }

    result[model] = { model, indexes, uniques };
  }

  return result;
}

function indexCoversPrefix(candidate: string[], required: string[]): boolean {
  if (candidate.length < required.length) return false;
  for (let i = 0; i < required.length; i += 1) {
    if (candidate[i] !== required[i]) return false;
  }
  return true;
}

export function auditPrismaSchemaIndexes(
  schemaText: string,
  required: RequiredCompositeIndex[] = REQUIRED_COMPOSITE_INDEXES,
): SchemaIndexAuditResult {
  const parsed = parsePrismaSchemaIndexes(schemaText);
  const covered: RequiredCompositeIndex[] = [];
  const missing: RequiredCompositeIndex[] = [];
  const modelSet = new Set<string>();

  for (const req of required) {
    modelSet.add(req.model);
    const modelInfo = parsed[req.model];
    const candidates = modelInfo ? [...modelInfo.indexes, ...modelInfo.uniques] : [];
    const isCovered = candidates.some((c) => indexCoversPrefix(c, req.fields));
    if (isCovered) {
      covered.push(req);
    } else {
      missing.push(req);
    }
  }

  const totalRequired = required.length;
  const coveredCount = covered.length;
  const coveragePct = totalRequired === 0 ? 100 : Math.round((coveredCount / totalRequired) * 100);

  return {
    totalRequired,
    coveredCount,
    coveragePct,
    missing,
    covered,
    modelsAudited: modelSet.size,
  };
}

export function parseExplainJsonPlan(
  planInput: unknown,
  options?: { slowNodeMs?: number; seqScanRowThreshold?: number },
): ExplainPlanAuditResult {
  const slowNodeMs = options?.slowNodeMs ?? 50;
  const seqScanRowThreshold = options?.seqScanRowThreshold ?? 500;

  const rootArr = Array.isArray(planInput) ? planInput : [planInput];
  const top = (rootArr[0] ?? {}) as {
    Plan?: ExplainNode;
    "Planning Time"?: number;
    "Execution Time"?: number;
  };
  const rootPlan = top.Plan ?? ({} as ExplainNode);

  let sharedHitBlocks = 0;
  let sharedReadBlocks = 0;
  let indexScans = 0;
  const seqScans: ExplainScanFinding[] = [];
  const slowNodes: ExplainScanFinding[] = [];

  const visit = (node: ExplainNode) => {
    const nodeType = String(node["Node Type"] ?? "Unknown");
    const relation = String(node["Relation Name"] ?? "-");
    const actualTimeMs = Number(node["Actual Total Time"] ?? 0);
    const actualRows = Number(node["Actual Rows"] ?? 0);
    const planRows = Number(node["Plan Rows"] ?? 0);
    const hit = Number(node["Shared Hit Blocks"] ?? 0);
    const read = Number(node["Shared Read Blocks"] ?? 0);

    sharedHitBlocks += hit;
    sharedReadBlocks += read;

    if (nodeType === "Seq Scan") {
      seqScans.push({ nodeType, relation, actualTimeMs, actualRows, planRows, sharedReadBlocks: read });
    } else if (nodeType.includes("Index")) {
      indexScans += 1;
    }

    if (actualTimeMs >= slowNodeMs) {
      slowNodes.push({ nodeType, relation, actualTimeMs, actualRows, planRows, sharedReadBlocks: read });
    }

    if (Array.isArray(node.Plans)) {
      for (const child of node.Plans) {
        visit(child);
      }
    }
  };

  visit(rootPlan);

  const totalBlocks = sharedHitBlocks + sharedReadBlocks;
  const bufferHitRatio =
    totalBlocks === 0 ? 100 : Math.round((sharedHitBlocks / totalBlocks) * 1000) / 10;
  const executionTimeMs = Number(top["Execution Time"] ?? rootPlan["Actual Total Time"] ?? 0);
  const planningTimeMs = Number(top["Planning Time"] ?? 0);
  const totalCost = Number(rootPlan["Total Cost"] ?? 0);

  const warnings: string[] = [];
  for (const s of seqScans) {
    if (s.actualRows >= seqScanRowThreshold || s.actualTimeMs >= slowNodeMs) {
      warnings.push(
        `Seq Scan on "${s.relation}" read ${s.actualRows} rows in ${s.actualTimeMs.toFixed(1)}ms — add a composite index.`,
      );
    }
  }
  if (bufferHitRatio < 95 && totalBlocks >= 100) {
    warnings.push(`Low shared buffer hit ratio (${bufferHitRatio}%) across ${totalBlocks} blocks.`);
  }
  if (executionTimeMs >= 200) {
    warnings.push(`Slow query execution time (${executionTimeMs.toFixed(1)}ms >= 200ms budget).`);
  }

  let grade: "A" | "B" | "C" | "D" = "A";
  if (warnings.length >= 2 || executionTimeMs >= 500) {
    grade = "D";
  } else if (warnings.length === 1 || executionTimeMs >= 150) {
    grade = "C";
  } else if (seqScans.length > 0 || executionTimeMs >= 50) {
    grade = "B";
  }

  return {
    planningTimeMs,
    executionTimeMs,
    totalCost,
    sharedHitBlocks,
    sharedReadBlocks,
    bufferHitRatio,
    seqScans,
    indexScans,
    slowNodes,
    warnings,
    grade,
  };
}

export function generateCreateIndexSql(
  items: RequiredCompositeIndex[] = REQUIRED_COMPOSITE_INDEXES,
): string[] {
  return items.map((item) => {
    const idxName = `${item.model}_${item.fields.join("_")}_idx`;
    const cols = item.fields.map((f) => `"${f}"`).join(", ");
    return `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${idxName}" ON "${item.model}" (${cols});`;
  });
}
