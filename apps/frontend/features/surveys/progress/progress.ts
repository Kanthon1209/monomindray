import type { CollectorProgressCampaign as Campaign, CollectorProgressDetail, CollectorProgressItem } from "./api";

export const modes = [
  { id: "hospital", label: "专项采集", unit: "家", rule: "每家指定客户交一份" },
  { id: "collector_open", label: "自由采集 · 持续", unit: "项", rule: "可多次提交" },
  { id: "collector_single", label: "自由采集 · 单次", unit: "项", rule: "每人限交一份" },
] as const;

export const progressNote = "专项采集按客户计，自由采集每人每项计一次，首次有效提交即达成。待审核和已通过计入达成，驳回需重提。";

export const progressOrder: Record<string, number> = { 待重提: 0, 草稿: 1, 未填写: 2, 待审核: 3, 已通过: 4 };

export function modeName(c: Campaign) {
  return modes.find((m) => m.id === c.distributionMode)?.label ?? "专项采集";
}

export function needsFollowUp(c: Campaign) {
  return c.campaignStatus !== "closed" && (c.inProgressCount > 0 || c.rejectedCount > 0);
}

export function breakdown(campaigns: Campaign[]) {
  return modes.map((mode) => {
    let met = 0, target = 0, forms = 0;
    for (const c of campaigns) {
      if (c.distributionMode !== mode.id) continue;
      met += c.submittedCount;
      target += c.assignedCount;
      forms += c.pendingReviewCount + c.approvedCount;
    }
    return { ...mode, met, target, forms, ratio: target ? `${met}/${target}` : "—" };
  });
}

export const initialFilters = { search: "", campaign: "", followUp: false };
export type ProgressFilters = typeof initialFilters;

export function filterProgress(items: CollectorProgressItem[], details: CollectorProgressDetail[], filters: ProgressFilters) {
  const query = filters.search.trim().toLowerCase();
  const people: CollectorProgressItem[] = [];
  for (const item of items) {
    if (query && !`${item.name} ${item.email ?? ""}`.toLowerCase().includes(query)) continue;
    const campaigns = filters.campaign ? item.campaigns.filter((c) => c.campaignId === filters.campaign) : item.campaigns;
    if (!campaigns.length || (filters.followUp && !campaigns.some(needsFollowUp))) continue;
    // With one task selected its counters replace the collector's overall totals.
    if (filters.campaign) {
      const c = campaigns[0];
      people.push({ ...item, campaigns, assignedCount: c.assignedCount, submittedCount: c.submittedCount,
        pendingReviewCount: c.pendingReviewCount, approvedCount: c.approvedCount, rejectedCount: c.rejectedCount,
        inProgressCount: c.inProgressCount, openSlotCount: c.openSlotCount });
    } else people.push(item);
  }
  const users = new Set(people.map((p) => p.userId));
  return {
    items: people,
    details: details.filter((d) => users.has(d.userId) && (!filters.campaign || d.campaignId === filters.campaign)),
  };
}
