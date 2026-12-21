import { ChevronDown, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatShanghaiDateTime } from "@/lib/datetime";
import type { CollectorProgressCampaign as Campaign, CollectorProgressDetail as Detail, CollectorProgressItem } from "./api";
import { modeName, needsFollowUp, progressOrder } from "./progress";

function ClientRow({ row, campaign }: { row: Detail; campaign: Campaign }) {
  const status = row.progress;
  const variant = status === "待重提" ? "destructive" : status === "已通过" ? "success"
    : status === "待审核" ? "warning" : "secondary";
  const name = row.hospitalName || (campaign.distributionMode === "hospital" ? "未命名客户" :
    status === "未填写" ? "尚未选择客户" : "未填写客户名称");
  const date = row.reviewedAt || row.submittedAt;
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <div className="min-w-0">
        <div className="wrap-anywhere">{name}</div>
        {date && <div className="mt-0.5 text-xs text-muted-foreground">
          {row.reviewedAt ? "审核" : "提交"}于 {formatShanghaiDateTime(date).slice(0, 16)}
        </div>}
      </div>
      <Badge variant={variant} className="shrink-0">{status}</Badge>
    </li>
  );
}

function CampaignDetail({ campaign: c, rows }: { campaign: Campaign; rows: Detail[] }) {
  const free = c.distributionMode === "collector_open";
  const closed = c.campaignStatus === "closed";
  const done = c.inProgressCount === 0;
  const forms = c.approvedCount + c.pendingReviewCount;
  const drafts = rows.filter((r) => r.progress === "草稿").length;
  const remaining = c.assignedCount - forms - drafts - c.rejectedCount;
  const headline = free ? (done ? "已达成" : "未达成") :
    c.distributionMode === "collector_single" ? (done ? "已提交" : "未完成") :
      `已交 ${c.submittedCount}/${c.assignedCount} 家`;
  const stats = [
    free && `有效提交 ${forms} 份`,
    c.rejectedCount > 0 && `待重提 ${c.rejectedCount}`,
    !free && remaining > 0 && `未填写 ${remaining}`,
    drafts > 0 && `草稿 ${drafts}`,
    c.pendingReviewCount > 0 && `待审核 ${c.pendingReviewCount}`,
    c.approvedCount > 0 && `已通过 ${c.approvedCount}`,
    free && done && !closed && "可继续采集",
    free && !done && "至少交一次",
  ].filter(Boolean);
  return (
    <details open={(!free && !done) || c.rejectedCount > 0 || (!free && rows.length === 1)} className="group overflow-hidden rounded-xl border bg-card">
      <summary className="cursor-pointer list-none p-4 hover:bg-muted/30 [&::-webkit-details-marker]:hidden">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="mb-1 text-xs text-muted-foreground">{modeName(c)}{c.createdAt && " · " + formatShanghaiDateTime(c.createdAt).slice(0, 16)}{closed && " · 已结束"}</div>
            <h3 className="wrap-anywhere text-sm font-semibold">{c.campaignTitle}</h3>
          </div>
          <Badge className="shrink-0" variant={done ? "success" : c.rejectedCount ? "destructive" : "secondary"}>{headline}</Badge>
          <ChevronDown className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {stats.map((label) => <span key={String(label)} className={String(label).startsWith("待重提") ? "text-destructive" : ""}>{label}</span>)}
        </div>
      </summary>
      <ul className="divide-y border-t bg-muted/20">
        {rows.map((d) => <ClientRow key={d.assignmentId} row={d} campaign={c} />)}
      </ul>
    </details>
  );
}

export function CollectorProgressDialog({ item, details, close }: {
  item?: CollectorProgressItem;
  details: Detail[];
  close: () => void;
}) {
  const records = new Map<string, Detail[]>();
  if (item) for (const row of details) {
    if (row.userId !== item.userId) continue;
    if (!records.has(row.campaignId)) records.set(row.campaignId, []);
    records.get(row.campaignId)!.push(row);
  }
  for (const rows of records.values()) rows.sort((a, b) => progressOrder[a.progress] - progressOrder[b.progress]);
  const priority = (c: Campaign) => c.campaignStatus === "closed" ? 4 :
    c.rejectedCount ? 0 : needsFollowUp(c) ? 1 : c.pendingReviewCount ? 2 : 3;
  const campaigns = [...(item?.campaigns ?? [])].sort((a, b) => priority(a) - priority(b));
  return (
    <Dialog open={!!item} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden sm:max-w-[640px]">
        <DialogHeader className="border-b p-5">
          <div className="flex items-center gap-3 pr-7">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><UserRound className="size-5" /></div>
            <div className="min-w-0">
              <DialogTitle className="wrap-anywhere">{item?.name ?? "填报详情"}</DialogTitle>
              <DialogDescription className="mt-1 wrap-anywhere text-xs">{item?.email || "填报详情"}</DialogDescription>
            </div>
          </div>
          {item && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
            <span>{campaigns.length} 项任务</span>
            <span>目标达成 <strong>{item.submittedCount}/{item.assignedCount}</strong></span>
            <span>待审核 {item.pendingReviewCount} 份</span>
            {!!item.rejectedCount && <span className="text-destructive">待重提 {item.rejectedCount} 份</span>}
          </div>}
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain bg-muted/40 p-3 sm:p-5">
          {campaigns.map((c) => <CampaignDetail key={c.campaignId} campaign={c} rows={records.get(c.campaignId) ?? []} />)}
        </div>
      </DialogContent>
    </Dialog>
  );
}
