import { apiFetch } from "@/lib/authorized-api";
import { type Schema } from "@/lib/api";

export interface CollectorProgressCampaign {
  distributionMode: string;
  createdAt: string;
  campaignId: string;
  campaignTitle: string;
  campaignStatus?: string;
  assignedCount: number;
  submittedCount: number;
  pendingReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  inProgressCount: number;
  openSlotCount: number;
}

export interface CollectorProgressItem {
  userId: string;
  name: string;
  email?: string;
  assignedCount: number;
  submittedCount: number;
  pendingReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  inProgressCount: number;
  openSlotCount: number;
  campaigns: CollectorProgressCampaign[];
}

export interface CollectorProgressDetail {
  assignmentId: string;
  addedDeviceCount?: number;
  userId: string;
  name: string;
  email?: string;
  campaignId: string;
  campaignTitle: string;
  templateTitle?: string;
  hospitalName?: string;
  progress: string;
  submittedAt?: string;
  reviewStatus: string;
  reviewedAt?: string;
}

export async function listCollectorProgress() {
  const { data, error } = await apiFetch("ListCollectorProgress", {});
  if (error) return { error, items: [] as CollectorProgressItem[] };
  return { items: (data?.items || []).map(mapCollectorProgress) };
}

export async function listCollectorProgressExport() {
  const { data, error } = await apiFetch("ListCollectorProgressExport", {});
  if (error) {
    return {
      error,
      items: [] as CollectorProgressItem[],
      details: [] as CollectorProgressDetail[],
    };
  }
  return {
    items: (data?.items || []).map(mapCollectorProgress),
    details: (data?.details || []).map(mapCollectorProgressDetail),
  };
}

export function mapCollectorProgressDetail(
  raw: Schema["CollectorProgressDetail"],
): CollectorProgressDetail {
  return {
    assignmentId: String(raw.assignmentId),
    addedDeviceCount: raw.addedDeviceCount ?? undefined,
    userId: String(raw.userId),
    name: raw.name || raw.email || "未知",
    email: raw.email || undefined,
    campaignId: String(raw.campaignId),
    campaignTitle: raw.campaignTitle || "",
    templateTitle: raw.templateTitle || undefined,
    hospitalName: raw.hospitalName || undefined,
    progress: raw.progress || "未提交",
    submittedAt: raw.submittedAt || undefined,
    reviewStatus: raw.reviewStatus || "—",
    reviewedAt: raw.reviewedAt || undefined,
  };
}

export function mapCollectorProgress(raw: Schema["CollectorProgressItem"]): CollectorProgressItem {
  const mapCampaign = (c: Schema["CollectorProgressCampaign"]): CollectorProgressCampaign => ({
    campaignId: String(c.campaignId),
    distributionMode: c.distributionMode,
    createdAt: c.createdAt,
    campaignTitle: c.campaignTitle || "",
    campaignStatus: c.campaignStatus || undefined,
    assignedCount: c.assignedCount ?? 0,
    submittedCount: c.submittedCount ?? 0,
    pendingReviewCount: c.pendingReviewCount ?? 0,
    approvedCount: c.approvedCount ?? 0,
    rejectedCount: c.rejectedCount ?? 0,
    inProgressCount: c.inProgressCount ?? 0,
    openSlotCount: c.openSlotCount ?? 0,
  });
  return {
    userId: String(raw.userId),
    name: raw.name || raw.email || "未知",
    email: raw.email || undefined,
    assignedCount: raw.assignedCount ?? 0,
    submittedCount: raw.submittedCount ?? 0,
    pendingReviewCount: raw.pendingReviewCount ?? 0,
    approvedCount: raw.approvedCount ?? 0,
    rejectedCount: raw.rejectedCount ?? 0,
    inProgressCount: raw.inProgressCount ?? 0,
    openSlotCount: raw.openSlotCount ?? 0,
    campaigns: Array.isArray(raw.campaigns) ? raw.campaigns.map(mapCampaign) : [],
  };
}
