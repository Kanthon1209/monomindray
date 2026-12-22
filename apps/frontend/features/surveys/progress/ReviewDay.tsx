import { useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatShanghaiDateTime } from "@/lib/datetime";
import { dayLabel, type ReviewRecord } from "./submission-activity";

const decisions = {
  approved: { label: "通过", variant: "success" },
  rejected: { label: "驳回", variant: "destructive" },
  unapproved: { label: "撤销通过", variant: "warning" },
} as const;

export function ReviewDay({ day, reviews, expanded }: { day: string; reviews: ReviewRecord[]; expanded: boolean }) {
  const [open, setOpen] = useState(expanded);
  const [limit, setLimit] = useState(5);
  const totals = { approved: 0, rejected: 0, unapproved: 0 };
  for (const review of reviews) {
    if (Object.hasOwn(decisions, review.action)) totals[review.action as keyof typeof decisions]++;
  }
  return (
    <div className="relative ml-4 border-l-2 border-[#d8dee4] py-4 pl-[23px] dark:border-border">
      <button type="button" className="flex w-full items-center gap-2 text-left text-[#59636e] hover:text-foreground dark:text-muted-foreground"
        aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="absolute -left-[15px] grid size-7 place-items-center rounded-full bg-blue-50 text-blue-700 ring-2 ring-background dark:bg-blue-950 dark:text-blue-300">
          <ClipboardCheck className="size-4" />
        </span>
        <span className="flex flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 leading-5">
          <time dateTime={day}>{dayLabel(day)}</time>
          <span>审核 {reviews.length} 次</span>
          <span className="flex basis-full flex-wrap gap-x-2 text-xs @lg/log:ml-auto @lg/log:basis-auto">
            {totals.approved > 0 && <span className="text-emerald-700 dark:text-emerald-400">通过 {totals.approved}</span>}
            {totals.rejected > 0 && <span className="text-destructive">驳回 {totals.rejected}</span>}
            {totals.unapproved > 0 && <span className="text-amber-700 dark:text-amber-400">撤销通过 {totals.unapproved}</span>}
          </span>
        </span>
        {open ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
      </button>
      {open && <>
        <ul className="mt-1 divide-y text-xs">
          {reviews.slice(0, limit).map(({ id, occurredAt, action, reviewer, detail, note }) => {
            const decision = decisions[action as keyof typeof decisions];
            return (
              <li key={id} className="flex items-start gap-3 py-2.5">
                <time dateTime={occurredAt} className="pt-0.5 text-muted-foreground">{formatShanghaiDateTime(occurredAt).slice(11, 16)}</time>
                <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium">{reviewer}</span>
                    <Badge variant={decision?.variant ?? "secondary"}>{decision?.label ?? "审核"}</Badge>
                    <span>{detail.hospitalName || "未填写客户名称"}</span>
                  </div>
                  <p className="text-muted-foreground">采集员 {detail.name} · {detail.campaignTitle || detail.templateTitle}</p>
                  {note && <p className="border-l-2 pl-2 whitespace-pre-wrap text-muted-foreground">{note}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        {reviews.length > limit && <Button variant="link" size="sm" className="h-7 px-0 text-xs text-[#0969da] dark:text-blue-400"
          onClick={() => setLimit(limit + 20)}>查看更多审核记录（还剩 {reviews.length - limit} 条）</Button>}
      </>}
    </div>
  );
}
