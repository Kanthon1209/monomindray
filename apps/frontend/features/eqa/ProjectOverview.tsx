import { ChevronDown, LayoutGrid, Users } from "lucide-react";
import type { EqaDashboard } from "./api";

type Subject = {
  code: string;
  name: string;
  parentName: string;
  parentCode: string;
  scope: string;
  count: number;
};

export function ProjectOverview({
  dashboard,
  chips,
  subject,
  owner,
  onSubject,
  onOwner,
}: {
  dashboard: EqaDashboard;
  chips: Subject[];
  subject: string;
  owner: string;
  onSubject: (code: string, level: string) => void;
  onOwner: (id: string) => void;
}) {
  const groups = new Map<string, Subject[]>();
  for (const chip of chips) {
    const list = groups.get(chip.parentCode) || [];
    list.push(chip);
    groups.set(chip.parentCode, list);
  }
  const rank = (s: Subject) => (s.scope === "national" ? 0 : s.scope === "provincial" ? 1 : 2);
  return (
    <>
      <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <LayoutGrid className="size-4 text-primary" />
          <h2 className="font-semibold">参评项目</h2>
          <span className="ml-auto text-xs text-muted-foreground">全年参评医院数 · 家</span>
        </div>
        {[...groups.values()]
          .sort((a, b) => rank(a[0]) - rank(b[0]))
          .map((list) => {
            const first = list[0];
            const national = first.scope === "national";
            return (
              <div key={first.parentCode}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <span
                    className={`h-3.5 w-1 rounded-full ${national ? "bg-sky-500" : "bg-teal-500"}`}
                  />
                  {national ? "国家级" : first.scope === "provincial" ? "省级" : first.parentName}
                  <span className="text-xs font-normal text-muted-foreground">
                    {list.length} 项
                  </span>
                </h3>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-1.5">
                  {list.map((c) => (
                    <button
                      type="button"
                      key={c.code}
                      title={`${c.name} · ${c.count} 家`}
                      aria-pressed={c.code === subject}
                      onClick={() => onSubject(c.code, c.scope)}
                      className={`flex min-h-11 items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground ${national ? "border-sky-500/10 bg-sky-500/5 hover:border-sky-500/50" : "border-teal-500/10 bg-teal-500/5 hover:border-teal-500/50"}`}
                    >
                      <span className="leading-4 wrap-anywhere">{c.name}</span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{c.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        {!chips.length && <p className="text-sm text-muted-foreground">暂无参评项目</p>}
        {subject && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm text-primary">
            <span>{chips.find((c) => c.code === subject)?.name}</span>
            <button
              type="button"
              className="shrink-0 font-medium hover:underline"
              onClick={() =>
                document
                  .getElementById("participating-hospitals")
                  ?.scrollIntoView({ block: "start" })
              }
            >
              查看参评医院 ↓
            </button>
          </div>
        )}
      </section>
      <details open className="group rounded-2xl border bg-card p-4 shadow-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2">
          <Users className="size-4 text-primary" />
          <span className="font-semibold">负责人分布</span>
          <span className="ml-auto text-xs text-muted-foreground">年度记录占比</span>
          <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" />
        </summary>
        <div className="mt-3 grid max-h-52 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2 overflow-auto">
          {dashboard.ownerProgress?.map((o) => {
            const id = String(o.ownerUserId || 0);
            const pct = (100 * o.participation) / (dashboard.totalParticipations || 1);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={owner === id}
                onClick={() => onOwner(id)}
                className="rounded-xl border bg-muted/20 p-3 text-left tabular-nums hover:border-primary/40 aria-pressed:border-primary aria-pressed:bg-primary/5"
              >
                <span className="flex items-center gap-3 text-sm font-medium">
                  <span className="truncate">
                    {o.ownerUserId ? o.ownerName || "未命名" : "未分配"}
                  </span>
                  <span className="ml-auto text-primary">{pct.toFixed(1)}%</span>
                </span>
                <span className="my-2 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full min-w-px rounded-full bg-primary/75"
                    style={{ width: pct + "%" }}
                  />
                </span>
                <span className="text-xs text-muted-foreground">
                  {o.participation} 条记录 · {o.itemCount} 项
                </span>
              </button>
            );
          })}
          {!dashboard.ownerProgress?.length && (
            <p className="text-sm text-muted-foreground">暂无参评记录</p>
          )}
        </div>
      </details>
    </>
  );
}
