import { useEffect, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { searchHospitalsForSurvey, type HospitalSearchOption } from "@/features/surveys/hospital-prefill";
import type { AllocationState } from "./useAllocation";

function ClientSearch({ plan }: { plan: AllocationState }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<HospitalSearchOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const term = query.trim();
  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(async () => {
      const result = await searchHospitalsForSurvey(term, 40);
      if (cancelled) return;
      setItems(result.items);
      setError(result.error || "");
      setLoading(false);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="搜索客户名称" aria-label="搜索客户名称" autoComplete="off"
          value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      </div>
      {term && (
        <div className="max-h-44 overflow-y-auto rounded-lg border bg-card p-1">
          {loading || error || !items.length ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">{loading ? "搜索中…" : error || "未找到客户"}</p>
          ) : items.map((client) => {
            const owner = plan.owners.get(client.id);
            return (
              <button type="button" key={client.id} disabled={!!owner}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm enabled:hover:bg-muted disabled:text-muted-foreground"
                onClick={() => plan.addClient(client)}>
                <span className="min-w-0 break-words">{client.name}
                  <span className="block text-xs text-muted-foreground">
                    {[client.province, client.city, client.district].filter(Boolean).join(" ")}
                  </span>
                </span>
                {owner ? <span className="shrink-0 text-xs">已分给{plan.nameOf(owner)}</span> :
                  <Plus className="size-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CollectorPicker({ plan }: { plan: AllocationState }) {
  const [keyword, setKeyword] = useState("");
  const matches = plan.collectors.filter((user) =>
    `${user.name} ${user.email}`.toLowerCase().includes(keyword.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <Label htmlFor="collector-query">{plan.single ? "采集员" : `参与采集员 · ${plan.members.length} 人`}</Label>
      <div className="overflow-hidden rounded-lg border">
        <Input id="collector-query" className="rounded-none border-0 border-b shadow-none focus-visible:ring-inset"
          autoComplete="off" placeholder="搜索姓名或邮箱" value={keyword}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          onChange={(e) => setKeyword(e.target.value)} />
        <div className="grid max-h-32 overflow-y-auto p-1 sm:grid-cols-2">
          {!matches.length && <p className="p-2 text-sm text-muted-foreground">未找到采集员</p>}
          {matches.map((user) => {
            const locked = plan.original.includes(user.id) || !!plan.added[user.id]?.length;
            return (
              <label key={user.id}
                className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted has-[:checked]:bg-primary/5 has-[:disabled]:cursor-default">
                <input type={plan.single ? "radio" : "checkbox"} name="collector"
                  checked={plan.members.includes(user.id)} disabled={locked}
                  onChange={() => plan.selectMember(user.id)} />
                <span className="shrink-0">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const statuses: Record<string, string> = {
  todo: "待填写", in_progress: "草稿", submitted: "待审核", approved: "已通过",
  rejected: "已驳回", cancelled: "已取消",
};

export function CampaignAllocation({ plan }: { plan: AllocationState }) {
  const { activeId, nameOf, added, existing, readOnly } = plan;
  const current = existing.filter((item) => item.assigneeId === activeId);
  const pending = added[activeId] || [];
  return (
    <>
      {!readOnly && <CollectorPicker plan={plan} />}
      {!plan.single && activeId && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">客户分配</h3>
            <span className="text-xs text-muted-foreground">共 {existing.length + plan.newCount} 家</span>
          </div>
          <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
            {plan.members.map((id) => {
              const count = existing.filter((item) => item.assigneeId === id).length + (added[id]?.length || 0);
              return (
                <button type="button" key={id} aria-pressed={id === activeId} onClick={() => plan.setActiveId(id)}
                  className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-primary/5 aria-pressed:text-primary">
                  {nameOf(id)}<span className="text-xs tabular-nums">{count} 家</span>
                </button>
              );
            })}
          </div>
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
            <p className="text-sm font-medium">{nameOf(activeId)}负责的客户</p>
            {!readOnly && <ClientSearch key={activeId} plan={plan} />}
            {!pending.length && !current.length && (
              <p className="text-sm text-muted-foreground">尚未分配客户</p>
            )}
            <ul className="max-h-56 divide-y overflow-y-auto text-sm">
              {pending.map((client) => (
                <li key={client.id} className="flex items-center gap-2 py-1">
                  <Check className="size-4 shrink-0 text-emerald-600" />
                  <span className="min-w-0 flex-1 break-words">{client.name}</span>
                  <Badge variant="success">新增</Badge>
                  <button type="button" aria-label={`移除${client.name}`} className="rounded p-2 hover:bg-muted"
                    onClick={() => plan.removeClient(client.id)}><X className="size-4" /></button>
                </li>
              ))}
              {current.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1 break-words">{item.hospitalName || "未命名客户"}</span>
                  <Badge variant={item.status === "approved" ? "success" : item.status === "rejected" ? "destructive" : "secondary"}>
                    {statuses[item.status] || "待填写"}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
