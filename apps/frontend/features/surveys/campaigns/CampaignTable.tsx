import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  CAMPAIGN_STATUS_FILTERS,
  campaignStatusBadge,
  reviewProgressLabel,
  formatCampaignCreatedAt,
} from "@/features/surveys/campaigns/presentation";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { freeCollectionLabel } from "../distribution";
import { CampaignClients } from "./CampaignClients";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Ellipsis, CircleStop, Search, Trash2 } from "lucide-react";
import type { CampaignsState } from "./useCampaigns";

function assignmentLabel(c: CampaignsState["items"][number]) {
  if (c.distributionMode === "hospital") return `专项采集 · ${c.memberIds.length} 人 · ${c.assignmentCount} 家客户`;
  return `${freeCollectionLabel(c) ?? "自由采集"} · ${c.pendingReviewCount + c.approvedCount + c.rejectedCount} 份答卷`;
}

export function CampaignTable({ state }: { state: CampaignsState }) {
  const {
    collectorFilter,
    setCollectorFilter,
    collectorFilterOptions,
    statusFilter,
    setStatusFilter,
    loading,
    items,
    visibleItems,
    pagedItems,
    templateLabel,
    saving,
    onClose,
    onDelete,
    currentPage,
    pageCount,
    setListPage,
  } = state;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&_button]:bg-card">
        <div className="relative col-span-2 min-w-0 sm:min-w-52 sm:flex-1">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input type="search" className="pl-9" value={state.search}
            placeholder="搜索任务、模板、采集员或客户" aria-label="搜索发放记录"
            onChange={(e) => state.setSearch(e.target.value)} />
        </div>
        <Select value={state.modeFilter} onValueChange={state.setModeFilter}>
          <SelectTrigger className="col-span-2 sm:w-32" aria-label="按发放方式筛选">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部方式</SelectItem>
            <SelectItem value="hospital">专项采集</SelectItem>
            <SelectItem value="free">自由采集</SelectItem>
          </SelectContent>
        </Select>
        <Select value={collectorFilter} onValueChange={setCollectorFilter}>
          <SelectTrigger className="w-full sm:w-[160px]" aria-label="按采集员筛选">
            <SelectValue placeholder="采集员" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部采集员</SelectItem>
            {collectorFilterOptions.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[140px]" aria-label="按状态筛选">
            <SelectValue placeholder="状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            {CAMPAIGN_STATUS_FILTERS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading || !visibleItems.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {loading ? "加载中…" : items.length ? "没有符合筛选条件的发放" : "暂无发放"}
        </p>
      ) : (
        <ul className="space-y-3">
          {pagedItems.map((c) => (
            <li key={c.id} className="min-w-0 rounded-xl border bg-card px-4 py-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-semibold [overflow-wrap:anywhere]">{c.title}</h3>
                  <p className="text-xs text-muted-foreground">
                    {templateLabel(c.templateId, c.templateTitle)} · {assignmentLabel(c)}
                  </p>
                </div>
                {campaignStatusBadge(c)}
              </div>
              <div className="my-2">
                <CampaignClients campaign={c} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{reviewProgressLabel(c)}</span>
                  <span>{formatCampaignCreatedAt(c.createdAt)}</span>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {c.distributionMode === "hospital" && (
                    <Button size="sm" variant={c.status === "active" ? "default" : "outline"} disabled={saving}
                      onClick={() => state.manageCampaign(c.id)}>
                      {c.status === "active" ? "管理分配" : "查看分配"}
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" disabled={saving} aria-label={`更多操作：${c.title}`}>
                        <Ellipsis className="size-4" />更多
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {c.status === "active" && (
                        <DropdownMenuItem onSelect={() => onClose(c.id)}><CircleStop />结束采集</DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => onDelete(c)}>
                        <Trash2 />删除任务及答卷
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!loading && visibleItems.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            第 {currentPage} / {pageCount} 页 · 本页 {pagedItems.length} 次
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setListPage(currentPage - 1)}
            >
              上一页
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage >= pageCount}
              onClick={() => setListPage(currentPage + 1)}
            >
              下一页
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
