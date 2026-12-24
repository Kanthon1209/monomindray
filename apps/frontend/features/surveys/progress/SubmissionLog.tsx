import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, FileText, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatShanghaiDateTime } from "@/lib/datetime";
import type { CollectorProgressDetail } from "./api";
import { apiFetch } from "@/lib/authorized-api";
import {
  activityLabels, activitySummary, dayLabel, deviceLabel, deviceTotals, shanghaiDay, submissionActivity,
  type ActivityDay, type ActivityMode, type DeviceTotals, type ReviewEvent,
} from "./submission-activity";
import { ReviewDay } from "./ReviewDay";
import { SubmissionHeatmap } from "./SubmissionHeatmap";
import { SubmissionOverview } from "./SubmissionOverview";

function DeviceAdditions({ devices, count }: { devices: DeviceTotals; count: number }) {
  const title = devices.missing
    ? `${devices.missing} 份答卷缺少设备记录，未计入新增数量`
    : `提交时新增 ${devices.added} 条设备信息`;
  return (
    <span title={title} className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums ${
      devices.added ? "text-[#1a7f37] dark:text-[#3fb950]" : "text-muted-foreground"
    }`}>
      {deviceLabel(devices, count)}
    </span>
  );
}

function CollectorEntry({ records, total }: { records: CollectorProgressDetail[]; total: number }) {
  const share = records.length / total;
  const color = share >= 0.5 ? "bg-[#116329] dark:bg-[#39d353]" : share >= 0.25 ? "bg-[#2da44e]" : "bg-[#aceebb] dark:bg-[#006d32]";
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="group flex min-h-6 w-full items-center gap-2 py-1 text-left text-sm leading-[1.25]">
        <span className="truncate text-[#0969da] group-hover:underline group-aria-expanded:underline dark:text-blue-400">{records[0].name}</span>
        <span className="shrink-0 text-xs text-[#59636e] underline decoration-[#d1d9e0] underline-offset-2 dark:text-muted-foreground">{records.length} 份</span>
        <DeviceAdditions devices={deviceTotals(records)} count={records.length} />
        <span role="img" aria-label={`占当天提交量的 ${Math.round(share * 100)}%`} className="ml-auto w-1/6 shrink-0 @lg/log:w-1/4">
          <span className={`block h-2 min-w-px rounded-full ${color}`} style={{ width: `${100 * share}%` }} />
        </span>
      </button>
      {open && (
        <ul className="my-2 divide-y rounded-md border bg-card px-3 text-xs">
          {[...records].sort((a, b) => Date.parse(b.submittedAt!) - Date.parse(a.submittedAt!)).map((row) => (
            <li key={row.assignmentId} className="flex items-start gap-3 py-2.5">
              <time dateTime={row.submittedAt} className="pt-0.5 text-muted-foreground">{formatShanghaiDateTime(row.submittedAt).slice(11, 16)}</time>
              <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                <p className="font-medium">{row.hospitalName || "未填写客户名称"}</p>
                <p className="text-muted-foreground">{row.campaignTitle || row.templateTitle}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5 @lg/log:flex-row @lg/log:items-center @lg/log:gap-3">
                <DeviceAdditions devices={deviceTotals([row])} count={1} />
                <Badge variant={row.reviewStatus === "已通过" ? "success" : row.reviewStatus === "已驳回" ? "destructive" : "warning"}>
                  {row.reviewStatus}
                </Badge>
              </div>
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
    <div className="relative ml-4 border-l-2 border-[#d8dee4] py-4 pl-[23px] dark:border-border">
      <button type="button" className="flex w-full items-center gap-2 text-left text-[#59636e] hover:text-foreground dark:text-muted-foreground"
        aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="absolute -left-[15px] grid size-7 place-items-center rounded-full bg-[#f6f8fa] ring-2 ring-background dark:bg-muted">
          <FileText className="size-4" />
        </span>
        <span className="flex flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 leading-5">
          <time dateTime={day}>{dayLabel(day)}</time>
          <span>{people.size} 人提交 {count} 份答卷</span>
          <DeviceAdditions devices={entry.devices} count={count} />
          <span className="flex basis-full flex-wrap gap-x-2 text-xs @lg/log:ml-auto @lg/log:basis-auto">
            <span>当前已通过 {approved}</span>
            {pending > 0 && <span className="text-amber-700 dark:text-amber-400">待审核 {pending}</span>}
            {rejected > 0 && <span className="text-destructive">已驳回 {rejected}</span>}
          </span>
        </span>
        {open ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
      </button>
      {open && (
        <>
          <ul className="mt-1">
            {(all ? collectors : collectors.slice(0, 4)).map(([id, records]) => (
              <CollectorEntry key={id} records={records} total={count} />
            ))}
          </ul>
          {people.size > 4 && <Button variant="link" size="sm" className="h-7 px-0 text-xs text-[#0969da] dark:text-blue-400" onClick={() => setAll(!all)}>
            {all ? "收起采集员" : `查看全部 ${people.size} 位采集员`}
          </Button>}
        </>
      )}
    </div>
  );
}

export function SubmissionLog({ details, refreshNonce }: { details: CollectorProgressDetail[]; refreshNonce: number }) {
  const graph = useRef<HTMLElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const [year, setYear] = useState("");
  const [selected, setSelected] = useState("");
  const [limit, setLimit] = useState(14);
  const [mode, setMode] = useState<ActivityMode>("all");
  const [reviews, setReviews] = useState<ReviewEvent[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void apiFetch("ListSurveyReviewEvents", {}).then(({ data }) => {
      if (!active) return;
      setFailed(!data);
      setReviews(data?.items ?? []);
    });
    return () => { active = false; };
  }, [refreshNonce, retry]);
  const today = shanghaiDay(new Date().toISOString());
  const activity = useMemo(() => submissionActivity(details, today, year, reviews ?? [], failed ? "submission" : mode),
    [details, today, year, reviews, failed, mode]);
  const { days, months, years, label } = activity;
  const visible = selected ? days.filter((d) => d.day === selected) : days.slice(0, limit);

  function selectDate(day: string) {
    setSelected(day);
    const log = timeline.current;
    if (day && log && log.getBoundingClientRect().top > window.innerHeight - 160) {
      log.scrollIntoView({ block: "start" });
    }
  }

  function changeYear(value: string) {
    if (graph.current && graph.current.getBoundingClientRect().top < 60) {
      graph.current.scrollIntoView({ block: "start" });
    }
    setYear(value);
    setSelected("");
    setLimit(14);
  }

  if (!reviews) return <p role="status" className="py-6 text-center text-sm text-muted-foreground">正在加载日志…</p>;
  return (
    <div className="@container/log grid min-w-0 grid-cols-1 text-[#1f2328] @min-[680px]/survey:grid-cols-[minmax(0,5fr)_minmax(0,1fr)] dark:text-foreground">
      <div className="min-w-0">
        <section ref={graph} aria-label={label + "热力图"} className="scroll-mt-4">
          {failed && <p role="alert" className="mb-2 flex items-center gap-2 text-sm text-destructive">
            审核记录加载失败，暂时只显示提交记录。
            <Button size="sm" variant="outline" onClick={() => setRetry(retry + 1)}>重试</Button>
          </p>}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base leading-6 font-normal">{year ? `${year} 年` : "近一年"}{activitySummary(activity, activity.mode)}</h2>
            <div role="group" aria-label="日志类型" className="flex gap-0.5 rounded-md border bg-card p-0.5 @min-[680px]/survey:ml-auto">
              {(Object.keys(activityLabels) as ActivityMode[]).map((key) => (
                <button key={key} type="button" className="rounded px-2.5 py-1 text-xs hover:bg-muted aria-pressed:bg-[#0969da] aria-pressed:text-white disabled:opacity-40"
                  disabled={failed && key !== "submission"} aria-pressed={activity.mode === key}
                  onClick={() => { setMode(key); setLimit(14); }}>{activityLabels[key]}</button>
              ))}
            </div>
            <select aria-label="日志时间范围" value={year} className="h-8 rounded-md border bg-card px-2 text-xs @min-[680px]/survey:hidden"
              onChange={(e) => changeYear(e.target.value)}>
              <option value="">近一年</option>
              {years.map((y) => <option key={y} value={y}>{y} 年</option>)}
            </select>
          </div>
          <div className="rounded-md border border-[#d1d9e0] bg-card dark:border-border">
            <div className="px-2 pt-3 pb-2">
              <SubmissionHeatmap key={activity.mode} activity={activity} today={today} selected={selected} onSelect={selectDate} />
            </div>
            <SubmissionOverview activity={activity} onSelect={selectDate} />
          </div>
        </section>
        <section ref={timeline} aria-labelledby="activity-heading" className="mt-8 scroll-mt-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="activity-heading" className="text-base leading-6 font-normal">{activity.mode === "all" ? "提交与审核" : label}日志</h2>
            {selected && (
              <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => setSelected("")}>
                {dayLabel(selected)}<X className="size-3" /><span className="sr-only">清除日期</span>
              </Button>
            )}
          </div>
          {activity.mode !== "review" && activity.count > 0 && (
            <p className="mb-3 text-xs leading-5 text-muted-foreground">
              新增设备按每份答卷最后提交时的记录统计，含待审核和已驳回的答卷。
              {activity.devices.missing > 0 && "「—」表示缺少历史记录，带 * 的合计仅含可统计的答卷。"}
            </p>
          )}
          {!visible.length && <p className="py-8 text-center text-sm text-muted-foreground">
            {selected ? "当天没有" : "所选范围内暂无"}{activity.mode === "all" ? "动态" : label + "记录"}
          </p>}
          {visible.map((entry, i) => {
            const month = entry.day.slice(0, 7);
            return (
              <Fragment key={`${activity.mode}-${year}-${selected}-${entry.day}`}>
                {month !== visible[i - 1]?.day.slice(0, 7) && (
                  <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-2 text-xs font-semibold">
                    {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
                    <span className="h-px flex-1 bg-[#d1d9e0] dark:bg-border" />
                    {!selected && <span className="font-normal text-muted-foreground">{activitySummary(months.get(month)!, activity.mode)}</span>}
                  </h3>
                )}
                {entry.count > 0 && <DailyEntry entry={entry} expanded={i === 0} />}
                {entry.reviewCount > 0 && <ReviewDay day={entry.day} reviews={entry.reviews} expanded={i === 0} />}
              </Fragment>
            );
          })}
          {!selected && days.length > limit && (
            <Button variant="outline" className="mt-3 h-[38px] w-full rounded-md border-[#d1d9e0] bg-card text-xs text-[#0969da] shadow-none dark:border-border dark:text-blue-400" onClick={() => setLimit(limit + 14)}>查看更多日期</Button>
          )}
        </section>
      </div>
      <nav aria-label="日志年份" className="sticky top-4 hidden self-start pl-8 @min-[680px]/survey:block">
        {["", ...years].map((y) => (
          <button key={y} type="button" aria-pressed={year === y} onClick={() => changeYear(y)}
            className="mb-2 block w-full rounded-md px-4 py-2 text-left text-xs leading-[18px] whitespace-nowrap text-[#59636e] hover:bg-muted aria-pressed:bg-[#0969da] aria-pressed:text-white dark:text-muted-foreground dark:aria-pressed:text-white">
            {y || "近一年"}
          </button>
        ))}
      </nav>
    </div>
  );
}
