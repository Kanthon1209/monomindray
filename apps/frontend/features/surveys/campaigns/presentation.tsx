import { formatShanghaiDateTime } from "@/lib/datetime";
import { type SurveyCampaign } from "@/features/surveys/campaigns/api";
import { Badge } from "@/components/ui/badge";

export function formatCampaignCreatedAt(value?: string) {
  return formatShanghaiDateTime(value);
}

export function campaignCollectorNames(c: SurveyCampaign) {
  const fromSummary = (c.assigneeNames || []).map((n) => n.trim()).filter(Boolean);
  if (fromSummary.length > 0) return fromSummary;
  return [
    ...new Set(
      (c.assignments || [])
        .map((a) => (a.assigneeName || a.assigneeEmail || "").trim())
        .filter(Boolean),
    ),
  ];
}

export function campaignAssigneeLabel(c: SurveyCampaign) {
  const names = campaignCollectorNames(c);
  return names.length > 0 ? names.join("、") : "—";
}

export const CAMPAIGN_PAGE_SIZE = 20;

export const CAMPAIGN_STATUS_FILTERS = [
  { value: "pending_review", label: "待审核" },
  { value: "approved", label: "已通过" },
  { value: "rejected", label: "有驳回" },
  { value: "active", label: "进行中" },
  { value: "closed", label: "已关闭" },
] as const;

export function reviewProgressLabel(c: SurveyCampaign) {
  const approved = c.approvedCount ?? 0;
  const pending = c.pendingReviewCount ?? 0;
  const rejected = c.rejectedCount ?? 0;
  return `待审核 ${pending} · 已通过 ${approved} · 驳回 ${rejected}`;
}

export function campaignProgressStatus(c: SurveyCampaign) {
  if (c.progressStatus) return c.progressStatus;
  if (c.status === "closed") return "closed";
  if (c.status === "draft") return "draft";
  const pending = c.pendingReviewCount ?? 0;
  const approved = c.approvedCount ?? 0;
  const rejected = c.rejectedCount ?? 0;
  const openSlots = c.openSlotCount ?? 0;
  if (pending > 0) return "pending_review";
  const unfinished = (c.assignmentCount ?? 0) - approved - rejected - pending - openSlots;
  if (unfinished <= 0 && approved > 0 && rejected === 0) return "approved";
  if (unfinished <= 0 && rejected > 0) return "rejected";
  return "active";
}

export function campaignStatusBadge(c: SurveyCampaign) {
  switch (campaignProgressStatus(c)) {
    case "pending_review":
      return <Badge variant="warning">待审核</Badge>;
    case "approved":
      return <Badge variant="success">已通过</Badge>;
    case "rejected":
      return <Badge variant="destructive">有驳回</Badge>;
    case "closed":
      return <Badge variant="outline">已关闭</Badge>;
    case "draft":
      return <Badge variant="secondary">草稿</Badge>;
    case "active":
      return <Badge variant="secondary">进行中</Badge>;
    default:
      return <Badge variant="secondary">{c.status}</Badge>;
  }
}
