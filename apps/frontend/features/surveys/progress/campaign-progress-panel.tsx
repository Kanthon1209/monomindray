"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SubmissionLog } from "./SubmissionLog";
import { ArrowUpRight, CheckCircle2, CircleDashed, FileCheck2, Hospital, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShanghaiDateTime } from "@/lib/datetime";
import { useAuth } from "@/lib/auth";
import { useDisplayPreferences } from "@/lib/display-prefs";
import { listCollectorProgressExport, type CollectorProgressItem, type CollectorProgressDetail } from "./api";
import { CollectorProgressDialog } from "./CollectorProgressDialog";
import { breakdown, filterProgress, initialFilters, modeName, needsFollowUp, type ProgressFilters } from "./progress";
import { ProgressReport } from "./progress-report";
import { buildProgressExportReport } from "./survey-progress-export";

type Props = {
  refreshNonce: number;
  filters: ProgressFilters;
  onFilter: (filters: ProgressFilters) => void;
};

function Overview({ items }: { items: CollectorProgressItem[] }) {
  const campaigns = items.flatMap((item) => item.campaigns);
  const icons = { hospital: Hospital, collector_open: Users, collector_single: FileCheck2 };
  return (
    <section aria-label="按采集方式汇总" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
      {breakdown(campaigns).map(({ id, label, rule, ratio, unit, met, target, forms }) => {
        if (!target) return null;
        const Icon = icons[id];
        return (
          <div key={id} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-xl border bg-card px-4 py-3 shadow-xs @xl/survey:block">
            <div className="flex items-center justify-between gap-2 text-sm font-medium">
              <span className="flex items-center gap-2"><Icon className="size-4 text-muted-foreground" />{label}</span>
              <span className="hidden text-xs font-normal text-muted-foreground @3xl/survey:inline">{id === "collector_open" ? "已达成" : "已提交"}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1 @xl/survey:my-2">
              <strong className="text-xl tracking-tight @xl/survey:text-2xl">{ratio}</strong>
              {!!target && <span className="text-xs text-muted-foreground">{unit}</span>}
            </div>
            <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: target ? `${met / target * 100}%` : 0 }} />
            </div>
            <p className="col-span-2 mt-1 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground @xl/survey:mt-2">
              <span>{rule}</span>
              {id === "collector_open" && <span>有效提交 {forms} 份</span>}
            </p>
          </div>
        );
      })}
    </section>
  );
}

function CollectorCard({ item, onOpen }: { item: CollectorProgressItem; onOpen: (item: CollectorProgressItem) => void }) {
  const follow = item.campaigns.some(needsFollowUp);
  const done = !item.inProgressCount;
  const Icon = done ? CheckCircle2 : CircleDashed;
  const modes = breakdown(item.campaigns).filter((m) => m.target);
  return (
    <button type="button" onClick={() => onOpen(item)} aria-haspopup="dialog"
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-left text-sm shadow-xs transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex w-full items-center gap-2">
        <strong className="min-w-0 flex-1 truncate">{item.name}</strong>
        <span className={`flex items-center gap-1 text-xs ${follow ? "text-amber-700 dark:text-amber-400" : done ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
          <Icon className="size-3.5" />{follow ? "需跟进" : done ? "已达成" : "已结束未达成"}
        </span>
        <ArrowUpRight className="size-4 text-muted-foreground" />
      </div>
      <span className="-mt-2 block w-full truncate text-xs text-muted-foreground">{item.email}</span>
      <div className="grid w-full flex-1 content-start gap-2">
        {modes.map((m) => (
          <div key={m.id} className="flex items-center gap-3">
            <span className="min-w-20 text-xs">{m.label}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${m.met / m.target * 100}%` }} />
            </span>
            <span className="min-w-12 text-right text-xs font-medium">{m.ratio} {m.unit}</span>
          </div>
        ))}
      </div>
      <div className="flex w-full flex-wrap gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
        <span>已通过 {item.approvedCount}</span>
        <span>待审核 {item.pendingReviewCount}</span>
        {!!item.rejectedCount && <span className="text-destructive">待重提 {item.rejectedCount}</span>}
        {!done && <span className="ml-auto font-medium text-foreground">未达成 {item.inProgressCount}</span>}
      </div>
    </button>
  );
}

const views = { cards: "卡片", pdf: "PDF 报表", log: "日志" };
type View = keyof typeof views;

function isView(value: string | null): value is View {
  return value !== null && Object.hasOwn(views, value);
}

export function CampaignProgressPanel({ refreshNonce, filters, onFilter }: Props) {
  const { user } = useAuth();
  const storageKey = `survey-progress:view:${user?.id}`;
  const [preferred, setPreferred] = useState<View | null>(null);
  const requested = useSearchParams().get("view");
  const display = useDisplayPreferences();
  const logEnabled = display?.preferences?.showSubmissionLog === true;
  const defaultView = preferred === "log" && !logEnabled ? "cards" : preferred ?? "cards";
  const view = isView(requested) && (requested !== "log" || logEnabled) ? requested : defaultView;
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let saved: View = "cards";
    try {
      const value = localStorage.getItem(storageKey);
      if (isView(value)) saved = value;
    } catch {
      // Browsers may block local storage.
    }
    setPreferred(saved);
  }, [storageKey]);

  useEffect(() => {
    if (preferred && requested === "log" && display?.preferences?.showSubmissionLog === false) {
      const url = new URL(window.location.href);
      url.searchParams.set("view", defaultView);
      window.history.replaceState(null, "", url);
    }
  }, [preferred, requested, display?.preferences?.showSubmissionLog, defaultView]);

  function switchView(mode: View) {
    const url = new URL(window.location.href);
    url.searchParams.set("view", mode);
    window.history.replaceState(null, "", url);
    setSaveFailed(false);
  }

  function saveDefault() {
    try {
      localStorage.setItem(storageKey, view);
      setPreferred(view);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  const [data, setData] = useState<{ items: CollectorProgressItem[]; details: CollectorProgressDetail[] }>();
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  useEffect(() => {
    let active = true;
    void listCollectorProgressExport().then((result) => {
      if (!active) return;
      setError(result.error || "");
      setData(result);
    });
    return () => { active = false; };
  }, [refreshNonce]);

  const campaigns = useMemo(() => {
    const map = new Map((data?.items ?? []).flatMap((item) => item.campaigns.map((c) => {
      const who = c.distributionMode === "hospital" ? "" : " · " + item.name;
      const date = c.createdAt ? " · " + formatShanghaiDateTime(c.createdAt).slice(0, 16) : "";
      return [c.campaignId, { ...c, suffix: who + date }] as const;
    })));
    return Array.from(map.values()).sort((a, b) => Number(b.campaignId) - Number(a.campaignId));
  }, [data]);
  const { items, details } = useMemo(() => filterProgress(data?.items ?? [], data?.details ?? [], filters), [data, filters]);
  const report = useMemo(() => view === "pdf" ? buildProgressExportReport(items, details) : null, [view, items, details]);
  const onOpen = (item: CollectorProgressItem) => setSelectedId(item.userId);
  const follow = items.filter((item) => item.campaigns.some(needsFollowUp));
  const sorted = [...follow, ...items.filter((item) => !item.campaigns.some(needsFollowUp))];
  if (!data || !preferred || (display && !display.preferences && !display.error)) return <p className="py-8 text-center text-sm text-muted-foreground">加载中…</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!data.items.length) return <p className="text-sm text-muted-foreground">暂无采集任务</p>;
  return (
    <div className={view === "log" ? "mx-auto w-[clamp(min(100%,640px),calc(100%_-_95px),896px)] min-w-0 space-y-6 tabular-nums" : "min-w-0 space-y-3 tabular-nums"}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="显示风格">
          {(Object.keys(views) as View[]).filter((mode) => mode !== "log" || logEnabled).map((mode) => (
            <Button key={mode} size="sm" variant="ghost" aria-pressed={view === mode}
              className="h-7 aria-pressed:bg-card aria-pressed:shadow-sm"
              onClick={() => switchView(mode)}>
              {views[mode]}
            </Button>
          ))}
        </div>
        {defaultView !== view && <Button size="sm" variant="ghost" onClick={saveDefault}>设为默认</Button>}
        {display?.error && <Button size="sm" variant="ghost" onClick={display.refresh}>重试同步显示设置</Button>}
        {saveFailed && <span role="alert" className="text-xs text-destructive">无法保存默认风格</span>}
        <div className={`ml-auto flex min-w-0 flex-1 flex-wrap items-center gap-2 basis-full ${view === "log" ? "@5xl/survey:basis-auto" : "@3xl/survey:basis-auto"}`}>
          <select aria-label="按任务筛选" className="h-9 min-w-0 flex-1 basis-full truncate @lg/survey:basis-44 rounded-lg border bg-background px-2 text-sm"
            value={filters.campaign} onChange={(e) => onFilter({ ...filters, campaign: e.target.value })}>
            <option value="">全部任务</option>
            {filters.campaign && !campaigns.some((c) => c.campaignId === filters.campaign) && <option value={filters.campaign}>任务已移除</option>}
            {campaigns.map((c) => <option key={c.campaignId} value={c.campaignId}>{c.campaignTitle} · {modeName(c)}{c.suffix}{c.campaignStatus === "closed" ? " · 已结束" : ""}</option>)}
          </select>
          <div className="relative min-w-32 flex-1 basis-36">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input type="search" aria-label="搜索采集员" placeholder="姓名或邮箱" className="pl-9"
              value={filters.search} onChange={(e) => onFilter({ ...filters, search: e.target.value })} />
          </div>
          <Button size="sm" variant={filters.followUp ? "secondary" : "outline"} aria-pressed={filters.followUp} title="仅显示有未达成目标或待重提答卷的采集员"
            className="h-9 aria-pressed:border-primary/40 aria-pressed:text-primary"
            onClick={() => onFilter({ ...filters, followUp: !filters.followUp })}>仅看需跟进</Button>
        </div>
      </div>
      {items.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          <p>没有符合条件的采集员</p>
          <Button variant="outline" size="sm" onClick={() => onFilter(initialFilters)}>清空筛选</Button>
        </div>
      ) : view === "log" ? (
        <SubmissionLog details={details} refreshNonce={refreshNonce} />
      ) : (
        <>
          <Overview items={items} />
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-semibold">采集员 · {items.length} 人</h2>
            <span className="text-sm text-muted-foreground">需跟进 {follow.length} 人</span>
            <span className="ml-auto text-xs text-muted-foreground">待审核和已通过计入达成，驳回需重提</span>
          </div>
          {report ? <ProgressReport report={report} items={items} onOpen={onOpen} /> : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3">
              {sorted.map((item) => <CollectorCard key={item.userId} item={item} onOpen={onOpen} />)}
            </div>
          )}
        </>
      )}
      <CollectorProgressDialog item={items.find((item) => item.userId === selectedId)} details={details} close={() => setSelectedId("")} />
    </div>
  );
}
