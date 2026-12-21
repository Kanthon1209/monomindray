import { Fragment, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, FileText, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatShanghaiDateTime } from "@/lib/datetime";
import type { CollectorProgressDetail } from "./api";
import { type ActivityDay, dayLabel, shanghaiDay, submissionActivity } from "./submission-activity";
import { SubmissionHeatmap } from "./SubmissionHeatmap";

function CollectorEntry({ records, peak }: { records: CollectorProgressDetail[]; peak: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
        <ChevronRight className={`size-3.5 shrink-0 text-muted-foreground ${open ? "rotate-90" : ""}`} />
        <span className="truncate font-medium">{records[0].name}</span>
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{records.length} 份</span>
        <span aria-hidden className="w-1/4 shrink-0 rounded-full bg-muted">
          <span className="block h-1.5 rounded-full bg-[#30a14e] dark:bg-[#40c463]" style={{ width: `${100 * records.length / peak}%` }} />
        </span>
      </button>
      {open && (
        <ul className="my-1 divide-y rounded-lg bg-muted/50 px-3 text-xs @xl/survey:ml-7">
          {[...records].sort((a, b) => Date.parse(b.submittedAt!) - Date.parse(a.submittedAt!)).map((row) => (
            <li key={row.assignmentId} className="flex items-start gap-3 py-2.5">
              <time dateTime={row.submittedAt} className="pt-0.5 text-muted-foreground">{formatShanghaiDateTime(row.submittedAt).slice(11, 16)}</time>
              <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                <p className="font-medium">{row.hospitalName || "未填写客户名称"}</p>
                <p className="text-muted-foreground">{row.campaignTitle || row.templateTitle}</p>
              </div>
              <Badge variant={row.reviewStatus === "已通过" ? "success" : row.reviewStatus === "已驳回" ? "destructive" : "warning"}>
                {row.reviewStatus}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function DailyEntry({ entry, expanded }: { entry: ActivityDay; expanded: boolean }) {
  const { day, count, approved, pending, rejected, people } = entry;
  const [open, setOpen] = useState(expanded);
  const [all, setAll] = useState(false);
  const collectors = [...people.entries()].sort((a, b) => b[1].length - a[1].length);
  return (
    <div className="relative ml-3 border-l pb-2 pl-5 last:border-transparent">
      <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted/60"
        aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="absolute -left-3.5 grid size-7 place-items-center rounded-full bg-muted text-muted-foreground ring-4 ring-card">
          <FileText className="size-3.5" />
        </span>
        <span className="flex flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
          <time dateTime={day} className="text-sm font-medium">{dayLabel(day)}</time>
          <span className="text-sm">{people.size} 人提交 <strong>{count}</strong> 份</span>
          <span className="flex basis-full flex-wrap gap-x-3 text-xs text-muted-foreground @xl/survey:ml-auto @xl/survey:basis-auto">
            <span>已通过 {approved}</span>
            {pending > 0 && <span className="text-amber-700 dark:text-amber-400">待审核 {pending}</span>}
            {rejected > 0 && <span className="text-destructive">已驳回 {rejected}</span>}
          </span>
        </span>
        <ChevronDown className={`size-4 text-muted-foreground ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <ul>
            {(all ? collectors : collectors.slice(0, 4)).map(([id, records]) => (
              <CollectorEntry key={id} records={records} peak={collectors[0][1].length} />
            ))}
          </ul>
          {people.size > 4 && <Button variant="link" size="sm" className="text-xs" onClick={() => setAll(!all)}>
            {all ? "收起采集员" : `查看全部 ${people.size} 位采集员`}
          </Button>}
        </>
      )}
    </div>
  );
}

export function SubmissionLog({ details }: { details: CollectorProgressDetail[] }) {
  const [year, setYear] = useState("");
  const [selected, setSelected] = useState("");
  const [limit, setLimit] = useState(14);
  const today = shanghaiDay(new Date().toISOString());
  const activity = useMemo(() => submissionActivity(details, today, year), [details, today, year]);
  const { count, people, days, months, years } = activity;
  const visible = selected ? days.filter((d) => d.day === selected) : days.slice(0, limit);
  return (
    <div className="min-w-0 space-y-4">
      <section aria-label="提交热力图" className="min-w-0 space-y-3 rounded-xl border bg-card p-4 shadow-xs @xl/survey:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-semibold">提交 <span className="text-xl">{count}</span> 份答卷</h2>
            <span className="text-xs text-muted-foreground">{people} 位采集员 · {days.length} 天有提交</span>
          </div>
          <select aria-label="日志时间范围" value={year} className="h-8 rounded-lg border bg-background px-2 text-sm"
            onChange={(e) => { setYear(e.target.value); setSelected(""); setLimit(14); }}>
            <option value="">近一年</option>
            {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
          </select>
        </div>
        <SubmissionHeatmap activity={activity} today={today} selected={selected} onSelect={setSelected} />
      </section>
      <section aria-label="提交日志" className="rounded-xl border bg-card p-4 shadow-xs @xl/survey:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" />
          <h2 className="font-semibold">提交日志</h2>
          {selected ? (
            <Button size="sm" variant="secondary" className="ml-auto h-7 text-xs" onClick={() => setSelected("")}>
              {dayLabel(selected)}<X className="size-3" /><span className="sr-only">清除日期</span>
            </Button>
          ) : <span className="ml-auto text-xs text-muted-foreground">点击热力图查看当天记录</span>}
        </div>
        {!visible.length && <p className="py-8 text-center text-sm text-muted-foreground">
          {selected ? "当天没有提交记录" : "所选范围内暂无提交记录"}
        </p>}
        {visible.map((entry, i) => {
          const month = entry.day.slice(0, 7);
          return (
            <Fragment key={`${year}-${selected}-${entry.day}`}>
              {month !== visible[i - 1]?.day.slice(0, 7) && (
                <h3 className="mb-2 flex items-center gap-3 text-xs font-medium">
                  {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
                  <span className="h-px flex-1 bg-border" />
                  {!selected && <span className="font-normal text-muted-foreground">{months.get(month)} 份</span>}
                </h3>
              )}
              <DailyEntry entry={entry} expanded={i === 0} />
            </Fragment>
          );
        })}
        {!selected && days.length > limit && (
          <Button variant="outline" className="mt-3 w-full" onClick={() => setLimit(limit + 14)}>查看更多日期</Button>
        )}
      </section>
    </div>
  );
}
