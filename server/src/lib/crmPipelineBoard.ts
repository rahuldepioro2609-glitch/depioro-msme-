/**
 * Phase 102 — Visual Kanban Deal Pipeline & List View Engine
 *
 * Zero-dependency domain engine for:
 * - Multi-criteria lead filtering & sorting (Kanban + List View)
 * - Kanban column grouping with per-stage value, weighted forecast, hot count & overdue follow-ups
 * - Bulk stage-move validation (max 50 leads per batch)
 * - Pipeline stage reorder permutation validator
 */

import {
  resolveLeadStatusFromStage,
  type CrmLeadStatus,
  type CrmStageSummaryInput,
} from "./crmFoundation.js";

export const CRM_LEAD_SORT_OPTIONS = [
  "UPDATED_DESC",
  "VALUE_DESC",
  "SCORE_DESC",
  "FOLLOWUP_ASC",
  "CREATED_DESC",
] as const;
export type CrmLeadSortOption = (typeof CRM_LEAD_SORT_OPTIONS)[number];

export interface CrmBoardLeadInput {
  id: string;
  pipelineId: string;
  stageId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  source: string;
  status: string;
  temperature: string;
  estimatedValuePaise: number;
  score: number;
  tags: string[];
  nextFollowUpAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface CrmLeadFilterOptions {
  q?: string;
  stageId?: string;
  status?: string;
  temperature?: string;
  source?: string;
  tag?: string;
  sortBy?: CrmLeadSortOption;
}

function toMs(d: Date | string | null | undefined): number {
  if (!d) return 0;
  const t = d instanceof Date ? d.getTime() : Date.parse(String(d));
  return Number.isFinite(t) ? t : 0;
}

export function filterAndSortLeads<T extends CrmBoardLeadInput>(
  leads: readonly T[],
  filters: CrmLeadFilterOptions = {},
): T[] {
  const needle = filters.q?.trim().toLowerCase() ?? "";
  const tagNeedle = filters.tag?.trim().toLowerCase() ?? "";

  const filtered = leads.filter((lead) => {
    if (filters.stageId && lead.stageId !== filters.stageId) return false;
    if (filters.status && lead.status !== filters.status) return false;
    if (filters.temperature && lead.temperature !== filters.temperature) return false;
    if (filters.source && lead.source !== filters.source) return false;
    if (tagNeedle && !lead.tags.some((t) => t.toLowerCase() === tagNeedle)) return false;
    if (needle) {
      const hay = `${lead.name} ${lead.phone ?? ""} ${lead.email ?? ""} ${lead.company ?? ""} ${lead.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const sortBy = filters.sortBy ?? "UPDATED_DESC";
  return [...filtered].sort((a, b) => {
    if (sortBy === "VALUE_DESC") {
      return (b.estimatedValuePaise || 0) - (a.estimatedValuePaise || 0);
    }
    if (sortBy === "SCORE_DESC") {
      return (b.score || 0) - (a.score || 0);
    }
    if (sortBy === "FOLLOWUP_ASC") {
      const fa = toMs(a.nextFollowUpAt) || Number.MAX_SAFE_INTEGER;
      const fb = toMs(b.nextFollowUpAt) || Number.MAX_SAFE_INTEGER;
      return fa - fb;
    }
    if (sortBy === "CREATED_DESC") {
      return toMs(b.createdAt) - toMs(a.createdAt);
    }
    return toMs(b.updatedAt) - toMs(a.updatedAt);
  });
}

export interface KanbanColumn<T extends CrmBoardLeadInput = CrmBoardLeadInput> {
  stageId: string;
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
  count: number;
  totalValuePaise: number;
  weightedValuePaise: number;
  hotCount: number;
  overdueCount: number;
  leads: T[];
}

export function buildKanbanBoard<T extends CrmBoardLeadInput>(
  stages: readonly CrmStageSummaryInput[],
  leads: readonly T[],
  now: Date = new Date(),
): KanbanColumn<T>[] {
  const sortedStages = [...stages].sort((a, b) => a.position - b.position);
  const nowMs = now.getTime();
  const byStage = new Map<string, T[]>();
  for (const s of sortedStages) {
    byStage.set(s.id, []);
  }

  for (const lead of leads) {
    const bucket = byStage.get(lead.stageId);
    if (bucket) bucket.push(lead);
  }

  return sortedStages.map((s) => {
    const colLeads = byStage.get(s.id) ?? [];
    let totalValuePaise = 0;
    let weightedValuePaise = 0;
    let hotCount = 0;
    let overdueCount = 0;

    for (const l of colLeads) {
      const val = Math.max(0, l.estimatedValuePaise || 0);
      totalValuePaise += val;
      weightedValuePaise += Math.round((val * s.winProbability) / 100);
      if (l.temperature === "HOT") hotCount += 1;
      if (l.status === "OPEN" && l.nextFollowUpAt && toMs(l.nextFollowUpAt) < nowMs) {
        overdueCount += 1;
      }
    }

    return {
      stageId: s.id,
      name: s.name,
      slug: s.slug,
      position: s.position,
      color: s.color,
      winProbability: s.winProbability,
      isWon: s.isWon,
      isLost: s.isLost,
      count: colLeads.length,
      totalValuePaise,
      weightedValuePaise,
      hotCount,
      overdueCount,
      leads: colLeads,
    };
  });
}

export interface BulkMoveValidationResult {
  validLeadIds: string[];
  changedLeadIds: string[];
  skippedAlreadyInTarget: number;
  targetStatus: CrmLeadStatus;
}

export function validateBulkStageMove(
  requestedLeadIds: readonly string[],
  targetStage: CrmStageSummaryInput,
  existingLeads: ReadonlyArray<{ id: string; stageId: string; pipelineId: string }>,
  pipelineId: string,
): BulkMoveValidationResult {
  const uniqueIds = Array.from(new Set(requestedLeadIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error("Select at least one lead to move");
  }
  if (uniqueIds.length > 50) {
    throw new Error("Bulk move is capped at 50 leads per request");
  }

  const byId = new Map(existingLeads.map((l) => [l.id, l]));
  const changedLeadIds: string[] = [];
  let skippedAlreadyInTarget = 0;

  for (const id of uniqueIds) {
    const found = byId.get(id);
    if (!found || found.pipelineId !== pipelineId) {
      throw new Error(`Lead ${id} does not belong to this pipeline`);
    }
    if (found.stageId === targetStage.id) {
      skippedAlreadyInTarget += 1;
    } else {
      changedLeadIds.push(id);
    }
  }

  return {
    validLeadIds: uniqueIds,
    changedLeadIds,
    skippedAlreadyInTarget,
    targetStatus: resolveLeadStatusFromStage(targetStage),
  };
}

export function buildStageReorderPlan(
  existingStages: ReadonlyArray<{ id: string }>,
  orderedStageIds: readonly string[],
): Array<{ id: string; position: number }> {
  const cleanOrder = orderedStageIds.map((id) => id.trim()).filter(Boolean);
  const existingSet = new Set(existingStages.map((s) => s.id));
  const orderSet = new Set(cleanOrder);

  if (cleanOrder.length !== existingStages.length || orderSet.size !== existingStages.length) {
    throw new Error("orderedStageIds must include every stage in the pipeline exactly once");
  }
  for (const id of cleanOrder) {
    if (!existingSet.has(id)) {
      throw new Error(`Unknown stageId ${id} in reorder request`);
    }
  }

  return cleanOrder.map((id, idx) => ({ id, position: idx + 1 }));
}
