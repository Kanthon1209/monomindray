import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { SurveyCampaign } from "./api";

type Client = NonNullable<SurveyCampaign["assignments"]>[number];
const colors = [
  "bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  "bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100",
  "bg-violet-100 text-violet-900 dark:bg-violet-900 dark:text-violet-100",
  "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
  "bg-rose-100 text-rose-900 dark:bg-rose-900 dark:text-rose-100",
];
const statuses: Record<string, string> = {
  todo: "待填写", in_progress: "草稿", submitted: "待审核", approved: "已通过",
  rejected: "已驳回", cancelled: "已取消",
};

function ClientAvatar({ item }: { item: Client }) {
  const [open, setOpen] = useState(false);
  const name = item.hospitalName || "未命名客户";
  const color = colors[Number(item.hospitalId || item.id) % colors.length];
  const initial = Array.from(name.replace(/^.+?[省市县区](?=.{3})/, ""))[0];
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button type="button" aria-label={name} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
          className={`relative grid size-8 shrink-0 place-items-center rounded-full border-2 border-card text-xs font-medium transition-transform hover:z-20 hover:-translate-y-0.5 focus-visible:z-10 data-[state=instant-open]:z-10 ${color}`}>
          {initial}
        </button>
      </TooltipTrigger>
      <TooltipContent sideOffset={5} className="max-w-64 break-words">{name}</TooltipContent>
    </Tooltip>
  );
}

function CollectorRow({ name, clients, empty }: { name: string; clients: Client[]; empty: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li className="py-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="w-20 break-words text-sm font-medium">{name}</span>
        {!clients.length ? <span className="text-xs text-muted-foreground">{empty}</span> : (
          <div className="flex flex-wrap items-center gap-1">
            <div className="flex -space-x-2">
              {clients.slice(0, 5).map((item) => <ClientAvatar key={item.id} item={item} />)}
            </div>
            <button type="button" aria-expanded={expanded}
              aria-label={`${expanded ? "收起" : "展开"}${name}的全部 ${clients.length} 家客户`}
              className="flex min-h-9 items-center gap-1 rounded-md px-2 text-xs tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => setExpanded(!expanded)}>
              {clients.length > 5 && !expanded ? `+${clients.length - 5}` : `${clients.length} 家`}
              <ChevronDown className={expanded ? "size-4 rotate-180" : "size-4"} />
            </button>
          </div>
        )}
      </div>
      {expanded && (
        <ul className="my-1 divide-y rounded-lg bg-muted/50 px-3 text-sm">
          {clients.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 break-words">{item.hospitalName || "未命名客户"}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{statuses[item.status] || "待填写"}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function CampaignClients({ campaign }: { campaign: SurveyCampaign }) {
  const [all, setAll] = useState(false);
  const grouped = new Map<string, Client[]>();
  const targeted = campaign.distributionMode === "hospital";
  for (const item of campaign.assignments || []) {
    if (!targeted && (!item.hospitalName || item.status === "todo")) continue;
    const clients = grouped.get(item.assigneeId) || [];
    clients.push(item);
    grouped.set(item.assigneeId, clients);
  }
  const ids = campaign.memberIds;
  const empty = campaign.status === "closed" ? "未采集" : targeted ? "待补充分配" : "待自选客户";
  return (
    <TooltipProvider delayDuration={80}>
      <ul>
        {(all ? ids : ids.slice(0, 3)).map((id, index) => (
          <CollectorRow key={id} name={campaign.assigneeNames?.[index] || "采集员"}
            clients={grouped.get(id) || []} empty={empty} />
        ))}
      </ul>
      {ids.length > 3 && (
        <button type="button" className="py-1 text-xs text-primary" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "收起采集员" : `查看全部 ${ids.length} 名采集员`}
        </button>
      )}
    </TooltipProvider>
  );
}
