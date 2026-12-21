import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchHospitalsForSurvey, type HospitalSearchOption } from "../hospital-prefill";
import type { AllocationState } from "./useAllocation";
import { NewClientDialog } from "./NewClientDialog";

export function ClientSearch({ plan, name }: { plan: AllocationState; name: string }) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<{ term: string; items: HospitalSearchOption[]; error?: string }>();
  const term = query.trim();
  useEffect(() => {
    if (!term) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const res = await searchHospitalsForSurvey(term, 40);
      if (!cancelled) setResult({ term, ...res });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term]);

  const matches = result?.term === term ? result : undefined;
  const next = plan.unassigned.find((id) => id !== plan.activeId);
  const pending = plan.added[plan.activeId] || [];
  const canCreate = term && matches && !matches.error;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-36 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input className="bg-card pl-9" type="search" placeholder="搜索客户，可用空格分隔关键词"
            aria-label="搜索客户名称" autoComplete="off" maxLength={200}
            value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        </div>
        <Button type="button" variant="outline" size="sm" disabled={!name} onClick={() => setQuery(name)}>
          用任务名搜索
        </Button>
      </div>
      {term && (
        <div className="rounded-lg border bg-card p-1">
          <div className="max-h-48 overflow-y-auto">
            {!matches || matches.error || !matches.items.length ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                {!matches ? "搜索中…" : matches.error || "未找到客户"}
              </p>
            ) : matches.items.map((client) => {
              const owner = plan.owners.get(client.id);
              const selected = pending.some((item) => item.id === client.id);
              return (
                <label key={client.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted has-[:disabled]:cursor-default has-[:disabled]:text-muted-foreground">
                  <input type="checkbox" className="size-4 shrink-0" disabled={!!owner && !selected}
                    checked={selected || owner === plan.activeId}
                    onChange={() => selected ? plan.removeClient(client.id) : plan.addClient(client)} />
                  <span className="min-w-0 flex-1 break-words">{client.name}
                    <span className="block text-xs text-muted-foreground">
                      {[client.province, client.city, client.district].filter(Boolean).join(" ")}
                    </span>
                  </span>
                  {owner && !selected && <span className="text-xs">已分给{plan.nameOf(owner)}</span>}
                </label>
              );
            })}
          </div>
          {canCreate && (
            <div className="flex flex-wrap items-center justify-between gap-1 border-t px-2 pt-1">
              <span className="text-xs text-muted-foreground">{matches.items.length ? "请先核对名称和所在城市" : "没有对应客户？"}</span>
              <Button size="sm" type="button" variant="ghost" onClick={() => setCreating(true)}>
                <Plus className="size-4" />新建客户
              </Button>
            </div>
          )}
        </div>
      )}
      {next && !plan.unassigned.includes(plan.activeId) && (
        <Button type="button" size="sm" variant="outline" onClick={() => plan.setActiveId(next)}>
          继续分配给{plan.nameOf(next)}
        </Button>
      )}
      {creating && <NewClientDialog name={term} collector={plan.nameOf(plan.activeId)}
        onCancel={() => setCreating(false)} onCreated={(client) => {
          plan.addClient(client);
          setCreating(false);
          setResult(undefined);
          setQuery("");
        }} />}
    </div>
  );
}
