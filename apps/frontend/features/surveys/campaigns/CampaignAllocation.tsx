import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { ClientSearch } from "./ClientSearch";
import type { AllocationState } from "./useAllocation";

function CollectorPicker({ plan }: { plan: AllocationState }) {
  const [keyword, setKeyword] = useState("");
  const matches = plan.collectors.filter((user) =>
    `${user.name} ${user.email}`.toLowerCase().includes(keyword.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <Label htmlFor="collector-query">{plan.free ? "采集员" : `参与采集员 · ${plan.members.length} 人`}</Label>
      <div className="overflow-hidden rounded-lg border">
        <Input id="collector-query" className="rounded-none border-0 border-b shadow-none focus-visible:ring-inset"
          autoComplete="off" placeholder="搜索姓名或邮箱" value={keyword}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          onChange={(e) => setKeyword(e.target.value)} />
        <div className="grid max-h-32 overflow-y-auto p-1 sm:grid-cols-2">
          {!matches.length && <p className="p-2 text-sm text-muted-foreground">未找到采集员</p>}
          {matches.map((user) => {
            const locked = !!plan.clients[user.id]?.length;
            return (
              <label key={user.id}
                className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted has-[:checked]:bg-primary/5 has-[:disabled]:cursor-default">
                <input type={plan.free ? "radio" : "checkbox"} name="collector"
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
  const { activeId, nameOf, clients, readOnly } = plan;
  const current = clients[activeId] || [];
  return (
    <>
      {!readOnly && <CollectorPicker plan={plan} />}
      {!plan.free && activeId && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">客户分配</h3>
            <span className="text-xs text-muted-foreground">共 {plan.total} 家</span>
          </div>
          <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
            {plan.members.map((id) => {
              const count = plan.counts.get(id) || 0;
              return (
                <button type="button" key={id} aria-pressed={id === activeId} onClick={() => plan.setActiveId(id)}
                  className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-primary/5 aria-pressed:text-primary">
                  {nameOf(id)}<span className={count ? "text-xs tabular-nums" : "text-xs text-destructive"}>{count ? `${count} 家` : plan.incomplete.includes(id) ? "待分配" : "0 家"}</span>
                </button>
              );
            })}
          </div>
          <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
            <p className="text-sm font-medium">{nameOf(activeId)}负责的客户</p>
            {!readOnly && <ClientSearch key={activeId} plan={plan} />}
            {!plan.counts.has(activeId) && (
              <p className="text-sm text-muted-foreground">
                {plan.unassigned.includes(activeId) && !plan.incomplete.includes(activeId)
                  ? "保存后，该采集员将退出本任务。也可继续分配客户。" : "尚未分配客户"}
              </p>
            )}
            <ul className="max-h-56 divide-y overflow-y-auto text-sm">
              {current.map((client) => {
                const row = client.original;
                const editable = !readOnly && plan.canEdit(client);
                const deleting = row && plan.marked.has(row.id);
                const status = !row ? "新增" : row.assigneeId !== activeId ? "转入" : statuses[row.status] || "待填写";
                return (
                  <li key={row ? `assignment-${row.id}` : client.id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 break-words">
                      {client.name}
                      {deleting && <span className="ml-2 text-xs text-destructive">待删除</span>}
                    </span>
                    <Badge variant={!row || row.status === "approved" ? "success" : row.status === "rejected" ? "destructive" : "secondary"}>
                      {status}
                    </Badge>
                    {!readOnly && row?.deletionRevision && (
                      <button type="button" aria-label={`${deleting ? "撤销删除" : "删除"}${client.name}的分配和答卷`}
                        className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => plan.toggleDeletion(row)}>
                        {deleting ? "撤销删除" : <><Trash2 className="size-3.5" />删除</>}
                      </button>
                    )}
                    {editable && plan.members.length > 1 && (
                      <select aria-label={`调整${client.name}的采集员`} value={activeId}
                        className="max-w-24 rounded-md border bg-background px-1 py-1.5 text-xs"
                        onChange={(e) => plan.moveClient(client, e.target.value)}>
                        {plan.members.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                      </select>
                    )}
                    {editable && (
                      <button type="button" aria-label={`移除${client.name}`} title="移除分配"
                        className="rounded p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => plan.moveClient(client)}><X className="size-4" /></button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
