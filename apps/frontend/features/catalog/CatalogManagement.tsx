"use client";

import { useEffect, useState } from "react";
import { History, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/authorized-api";
import type { Schema } from "@/lib/api";

type Domain = "eqa" | "assay";
type Action = "disable" | "delete" | "restore";
type Impact = Schema["CatalogImpactResponse"];

function focusDialog(event: Event) {
  if (event.currentTarget instanceof HTMLElement) {
    event.preventDefault();
    event.currentTarget.focus();
  }
}

const labels = { disable: "停用", delete: "永久删除", restore: "恢复启用" };
const events: Record<string, string> = { ...labels, create: "新增", edit: "编辑" };
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short",
});

const references: { key: Exclude<keyof Impact, "name" | "status" | "legacy" | "canDelete">; label: string }[] = [
  { key: "children", label: "直接下级" },
  { key: "hospitals", label: "医院" },
  { key: "devices", label: "设备" },
  { key: "participations", label: "EQA 参评记录" },
  { key: "submissions", label: "答卷与草稿" },
  { key: "snapshots", label: "审核快照" },
  { key: "templates", label: "问卷模板" },
  { key: "campaigns", label: "发放任务" },
  { key: "archives", label: "档案记录" },
  { key: "changes", label: "参评变更记录" },
];

export function CatalogManageButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="shrink-0" aria-label={`管理${name}`} onClick={onClick}>
      <ShieldCheck className="size-4" />
      管理
    </Button>
  );
}

export function CatalogVisibility({
  showInactive, onChange, inactiveCount,
}: { showInactive: boolean; onChange: (value: boolean) => void; inactiveCount: number }) {
  return (
    <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border p-0.5" role="group" aria-label="按启用状态筛选">
      <Button size="sm" variant={showInactive ? "ghost" : "secondary"} aria-pressed={!showInactive}
        onClick={() => onChange(false)}>启用中</Button>
      <Button size="sm" variant={showInactive ? "secondary" : "ghost"} aria-pressed={showInactive}
        onClick={() => onChange(true)}>已停用 {inactiveCount}</Button>
    </div>
  );
}

export function CatalogImpactDialog({ domain, code, onClose, onSaved }: {
  domain: Domain; code: string; onClose: () => void; onSaved: () => void;
}) {
  const [impact, setImpact] = useState<Impact>();
  const [error, setError] = useState("");
  const [action, setAction] = useState<Action>();
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiFetch("GetCatalogImpact", { query: { domain, code } }).then((res) => {
      if (cancelled) return;
      setImpact(res.data ?? undefined);
      setError(res.error || "");
    });
    return () => { cancelled = true; };
  }, [domain, code]);

  function choose(next?: Action) {
    setAction(next);
    setConfirmation("");
    setError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!action || !impact || busy || (action !== "restore" && confirmation !== impact.name)) return;
    setBusy(true);
    const res = await apiFetch("ChangeCatalog", { body: { domain, code, action, confirmation } });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved();
  }

  const counts = impact ? references.filter(({ key }) => impact[key] > 0) : [];
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent onOpenAutoFocus={focusDialog} className="flex flex-col gap-0 overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-14">
          <div className="flex min-w-0 items-center gap-2.5">
            <DialogTitle className="min-w-0 max-h-[22dvh] overflow-y-auto break-all leading-6">{impact?.name ?? "引用与管理"}</DialogTitle>
            {impact && (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                impact.status === "active"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-muted text-muted-foreground"
              }`}>
                {impact.status === "active" ? "启用中" : "已停用"}
              </span>
            )}
          </div>
          <DialogDescription className="sr-only">查看当前引用，管理条目的启用状态。</DialogDescription>
        </DialogHeader>
        {impact ? (
          <form className="flex min-h-0 flex-col" onSubmit={submit}>
            <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 text-sm">
              <section className="space-y-2.5">
                <h3 className="font-medium">引用详情</h3>
                {counts.length ? (
                  <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
                    {counts.map(({ key, label }) => (
                      <div key={key} className="flex items-center justify-between gap-3 bg-muted px-3.5 py-2.5 sm:py-3 sm:last:odd:col-span-2">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="text-base font-semibold tabular-nums">{impact[key].toLocaleString("zh-CN")}</dd>
                      </div>
                    ))}
                  </dl>
                ) : <p className="rounded-xl bg-muted px-4 py-3 text-muted-foreground">暂无引用</p>}
              </section>
              {!action && !impact.canDelete && (
                <p className="flex items-start gap-2 text-sm leading-5 text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                  {impact.children ? "有下级条目时不能停用或永久删除。"
                    : impact.legacy ? "可停用或恢复，不能永久删除。"
                    : "有使用记录，无法永久删除。"}
                </p>
              )}
              {action && (
                <p className="leading-6">
                  {action === "disable" ? "停用后，填报时不能再新增选择。已有答卷、档案和统计保留。"
                    : action === "delete" ? "删除后无法恢复，原编码也不再使用。"
                    : "恢复后可在新填报中选择此条目。"}
                </p>
              )}
              {action && action !== "restore" && (
                <div className="space-y-2">
                  <Label htmlFor="catalog-confirmation">输入完整名称确认</Label>
                  <Input id="catalog-confirmation" value={confirmation} autoComplete="off" autoFocus
                    disabled={busy} onChange={(e) => setConfirmation(e.target.value)} />
                </div>
              )}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter key={action ?? "overview"} className="shrink-0 flex-row flex-wrap justify-end border-t px-5 py-4">
              {action ? (
                <>
                  <Button variant="outline" type="button" disabled={busy} onClick={() => choose()}>返回</Button>
                  <Button type="submit" variant={action === "delete" ? "destructive" : "default"}
                    disabled={busy || (action !== "restore" && confirmation !== impact.name)}>
                    {busy && <Loader2 className="animate-spin" />} 确认{labels[action]}
                  </Button>
                </>
              ) : (
                <>
                  {impact.canDelete && <Button type="button" variant="ghost" className="mr-auto px-1 text-destructive" onClick={() => choose("delete")}>永久删除</Button>}
                  <Button type="button" variant="outline" onClick={onClose}>关闭</Button>
                  {impact.status === "active"
                    ? <Button type="button" disabled={impact.children > 0} onClick={() => choose("disable")}>停用</Button>
                    : <Button type="button" onClick={() => choose("restore")}>恢复启用</Button>}
                </>
              )}
            </DialogFooter>
          </form>
        ) : error ? <p role="alert" className="p-5 text-sm text-destructive">{error}</p>
          : <p role="status" className="p-5 text-sm text-muted-foreground">正在检查引用…</p>}
      </DialogContent>
    </Dialog>
  );
}

export function CatalogHistoryButton({ domain }: { domain: Domain }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><History className="size-4" /> 操作日志</Button>
      {open && <CatalogHistoryDialog domain={domain} onClose={() => setOpen(false)} />}
    </>
  );
}

function CatalogHistoryDialog({ domain, onClose }: { domain: Domain; onClose: () => void }) {
  const [items, setItems] = useState<Schema["CatalogEventInfo"][]>([]);
  const [next, setNext] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void apiFetch("ListCatalogHistory", { query: { domain } }).then((res) => {
      if (cancelled) return;
      setItems(res.data?.items ?? []);
      setNext(res.data?.next ?? 0);
      setError(res.error || "");
      setBusy(false);
    });
    return () => { cancelled = true; };
  }, [domain]);

  async function more() {
    setBusy(true);
    setError("");
    const res = await apiFetch("ListCatalogHistory", { query: { domain, before: next } });
    if (res.data) {
      setItems((prev) => [...prev, ...res.data!.items]);
      setNext(res.data.next);
    }
    setError(res.error || "");
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent onOpenAutoFocus={focusDialog} className="flex flex-col gap-0 overflow-hidden sm:max-w-xl">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-14">
          <DialogTitle>目录操作日志</DialogTitle>
          <DialogDescription>记录条目创建、编辑、停用、恢复和删除。时间为北京时间。</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!items.length && !error && <p role="status" className="py-4 text-center text-sm text-muted-foreground">
            {busy ? "正在加载…" : "暂无操作记录"}
          </p>}
          <ol className="divide-y">
            {items.map((item) => (
              <li key={item.id} className="space-y-1 py-3 text-sm">
                <p className="break-all font-medium">{events[item.action] ?? "更新"} · {item.newName || item.oldName}</p>
                <p className="break-all text-xs text-muted-foreground">
                  {item.actor} · <time dateTime={item.at}>{dateFormat.format(new Date(item.at))}</time> · {item.code}
                </p>
                {item.action === "edit" && <div className="space-y-0.5 text-xs">
                  {item.oldName !== item.newName && <p className="break-all">{item.oldName} → {item.newName}</p>}
                  {item.oldSort !== item.newSort && <p>排序 {item.oldSort} → {item.newSort}</p>}
                </div>}
              </li>
            ))}
          </ol>
          {next > 0 && <Button variant="outline" className="mb-3 w-full" disabled={busy} onClick={more}>查看更多</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
