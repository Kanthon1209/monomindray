import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

export interface SurveyCampaign {
  id: string;
  templateId: string;
  templateCode?: string;
  templateTitle?: string;
  title: string;
  description?: string;
  dueAt?: string;
  status: string;
  defaults?: Record<string, string>;
  lockedKeys?: string[];
  /** hospital = pin hospitals; collector_open = assignee picks hospital, multi-fill */
  distributionMode?: "hospital" | "collector_open" | string;
  assignmentCount: number;
  /** Submissions already approved for this campaign. */
  approvedCount: number;
  /** Submissions waiting for review (status=submitted). */
  pendingReviewCount: number;
  /** Submissions already rejected for this campaign. */
  rejectedCount: number;
  /** collector_open leftover empty todos spawned after a completed submit. */
  openSlotCount: number;
  /** Derived list badge: active | pending_review | approved | rejected | closed | draft */
  progressStatus?: string;
  createdAt?: string;
  /** Distinct collector names for this campaign's assignments. */
  assigneeNames?: string[];
  assignments?: {
    id: string;
    assigneeId: string;
    assigneeName?: string;
    assigneeEmail?: string;
    status: string;
    submissionId?: string;
    submissionStatus?: string;
  }[];
}

export function mapCampaign(raw: Schema["SurveyCampaignInfo"]): SurveyCampaign {
  return {
    id: String(raw.id),
    templateId: String(raw.templateId),
    templateCode: raw.templateCode || undefined,
    templateTitle: raw.templateTitle || undefined,
    title: raw.title,
    description: raw.description || undefined,
    dueAt: raw.dueAt || undefined,
    status: raw.status,
    defaults: raw.defaults || undefined,
    lockedKeys: Array.isArray(raw.lockedKeys) ? raw.lockedKeys : undefined,
    distributionMode: raw.distributionMode || "hospital",
    assignmentCount: raw.assignmentCount ?? 0,
    approvedCount: raw.approvedCount ?? 0,
    pendingReviewCount: raw.pendingReviewCount ?? 0,
    rejectedCount: raw.rejectedCount ?? 0,
    openSlotCount: raw.openSlotCount ?? 0,
    progressStatus: raw.progressStatus || undefined,
    createdAt: raw.createdAt || undefined,
    assigneeNames: Array.isArray(raw.assigneeNames)
      ? raw.assigneeNames.filter((n: unknown) => typeof n === "string" && n.trim())
      : undefined,
    assignments: (raw.assignments || []).map((a) => ({
      id: String(a.id),
      assigneeId: String(a.assigneeId),
      assigneeName: a.assigneeName || undefined,
      assigneeEmail: a.assigneeEmail || undefined,
      status: a.status,
      submissionId: a.submissionId != null ? String(a.submissionId) : undefined,
      submissionStatus: a.submissionStatus || undefined,
    })),
  };
}

export async function listSurveyCampaigns(params?: { status?: string }) {
  const pageSize = 100;
  const items: SurveyCampaign[] = [];
  let total = 0;
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await apiFetch("ListSurveyCampaigns", {
      omitAll: true,
      query: { status: params?.status, page, pageSize },
    });
    if (error) return { error, items: [] as SurveyCampaign[], total: 0 };
    const batch = (data?.items || []).map(mapCampaign);
    total = data?.total || 0;
    items.push(...batch);
    if (batch.length === 0 || items.length >= total) break;
  }
  return { items, total };
}

export async function getSurveyCampaign(id: string) {
  const { data, error } = await apiFetch("GetSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function createSurveyCampaign(
  payload: Schema["CreateSurveyCampaignRequest"] & {
    distributionMode?: "hospital" | "collector_open";
  },
) {
  const mode = payload.distributionMode || "hospital";
  const body: Schema["CreateSurveyCampaignRequest"] = {
    templateId: payload.templateId,
    title: payload.title,
    distributionMode: mode,
  };
  if (payload.assigneeId) body.assigneeId = payload.assigneeId;
  if (payload.assigneeIds && payload.assigneeIds.length > 0) {
    body.assigneeIds = payload.assigneeIds;
  }
  if (mode === "hospital") {
    body.hospitalIds = payload.hospitalIds || [];
  }
  if (payload.description) body.description = payload.description;
  if (payload.dueAt) body.dueAt = payload.dueAt;
  if (payload.defaults && Object.keys(payload.defaults).length > 0) {
    body.defaults = payload.defaults;
  }
  if (payload.lockedKeys && payload.lockedKeys.length > 0) {
    body.lockedKeys = payload.lockedKeys;
  }
  const { data, error } = await apiFetch("CreateSurveyCampaign", { body });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function closeSurveyCampaign(id: string) {
  const { data, error } = await apiFetch("CloseSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { campaign: mapCampaign(data!.campaign) };
}

export async function deleteSurveyCampaign(id: string) {
  const { error } = await apiFetch("DeleteSurveyCampaign", { path: { id } });
  if (error) return { error };
  return { ok: true as const };
}
