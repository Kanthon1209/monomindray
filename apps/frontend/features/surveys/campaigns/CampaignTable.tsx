import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  CAMPAIGN_STATUS_FILTERS,
  campaignAssigneeLabel,
  campaignStatusBadge,
  reviewProgressLabel,
  formatCampaignCreatedAt,
} from "@/features/surveys/campaigns/presentation";
import { DesktopTable, MobileCardList, MobileCardItem } from "@/components/mobile-data-list";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Trash2 } from "lucide-react";
import type { CampaignsState } from "./useCampaigns";

function assignmentLabel(c: CampaignsState["items"][number]) {
  if (c.distributionMode !== "collector_open") return `${c.memberIds.length} 人 · ${c.assignmentCount} 家客户`;
  return `${c.pendingReviewCount + c.approvedCount + c.rejectedCount} 份答卷`;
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
            placeholder="搜索任务、模板或采集员" aria-label="搜索发放记录"
            onChange={(e) => state.setSearch(e.target.value)} />
        </div>
        <Select value={state.modeFilter} onValueChange={state.setModeFilter}>
          <SelectTrigger className="col-span-2 sm:w-32" aria-label="按发放方式筛选">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部方式</SelectItem>
            <SelectItem value="hospital">专项采集</SelectItem>
            <SelectItem value="collector_open">自由采集</SelectItem>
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

      <DesktopTable className="rounded-2xl bg-card shadow-sm @max-[720px]/survey:!hidden">
        <Table className="[&>thead>tr>th]:whitespace-nowrap [&>thead>tr>th]:bg-muted/60 [&>thead>tr>th]:text-xs [&>tbody>tr>td]:py-3.5 [&>*>tr>*:first-child]:pl-4 [&>*>tr>*:last-child]:pr-4">
          <TableHeader>
            <TableRow>
              <TableHead>发放信息</TableHead>
              <TableHead>采集员</TableHead>
              <TableHead>状态</TableHead>
              <TableHead className="text-center">答卷审核</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  加载中…
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  暂无发放
                </TableCell>
              </TableRow>
            ) : visibleItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  没有符合筛选条件的发放
                </TableCell>
              </TableRow>
            ) : (
              pagedItems.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">
                    <div className="leading-snug [overflow-wrap:anywhere]">{c.title}</div>
                    <div className="mt-1 text-xs font-normal text-muted-foreground">
                      {templateLabel(c.templateId, c.templateTitle)} · {formatCampaignCreatedAt(c.createdAt)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {c.distributionMode === "collector_open"
                        ? "自由采集"
                        : "专项采集"}
                    </div>
                  </TableCell>
                  <TableCell className="w-[16%]">
                    <div className="text-pretty [overflow-wrap:anywhere]">{campaignAssigneeLabel(c)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{assignmentLabel(c)}</div>
                  </TableCell>
                  <TableCell className="w-px whitespace-nowrap">{campaignStatusBadge(c)}</TableCell>
                  <TableCell className="w-px">
                    <div className="flex gap-3 whitespace-nowrap text-center text-xs text-muted-foreground">
                      <div>待审<strong className="mt-1 block text-sm tabular-nums text-amber-700 dark:text-amber-400">{c.pendingReviewCount ?? 0}</strong></div>
                      <div>通过<strong className="mt-1 block text-sm tabular-nums text-emerald-700 dark:text-emerald-400">{c.approvedCount ?? 0}</strong></div>
                      <div>驳回<strong className="mt-1 block text-sm tabular-nums text-foreground">{c.rejectedCount ?? 0}</strong></div>
                    </div>
                  </TableCell>
                  <TableCell className="w-px">
                    <div className="flex items-center justify-end gap-1">
                      {c.distributionMode === "hospital" && (
                        <Button size="sm" variant="outline" disabled={saving} onClick={() => state.manageCampaign(c.id)}>
                          {c.status === "active" ? "管理分配" : "查看分配"}
                        </Button>
                      )}
                      {c.status === "active" ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={saving}
                          onClick={() => onClose(c.id)}
                        >
                          关闭
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`删除发放：${c.title}`}
                        title="删除发放"
                        className="text-destructive hover:bg-destructive/10"
                        disabled={saving}
                        onClick={() => onDelete(c)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DesktopTable>

      <MobileCardList className="rounded-2xl bg-card shadow-sm @max-[720px]/survey:!block">
        {loading ? (
          <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
            加载中…
          </li>
        ) : items.length === 0 ? (
          <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
            暂无发放
          </li>
        ) : visibleItems.length === 0 ? (
          <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
            没有符合筛选条件的发放
          </li>
        ) : (
          pagedItems.map((c) => (
            <MobileCardItem key={c.id}>
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium break-words">{c.title}</span>
                <span className="shrink-0">{campaignStatusBadge(c)}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                {c.distributionMode === "collector_open" ? "自由采集" : "专项采集"}
                {" · "}{templateLabel(c.templateId, c.templateTitle)} · {assignmentLabel(c)}
              </div>
              <div className="text-sm break-words">{campaignAssigneeLabel(c)}</div>
              <div className="text-xs text-muted-foreground">{reviewProgressLabel(c)}</div>
              <div className="text-xs tabular-nums text-muted-foreground">
                {formatCampaignCreatedAt(c.createdAt)}
              </div>
              <div className="flex flex-wrap gap-2">
                {c.distributionMode === "hospital" && (
                  <Button className="min-h-10 flex-1" disabled={saving} onClick={() => state.manageCampaign(c.id)}>
                    {c.status === "active" ? "管理分配" : "查看分配"}
                  </Button>
                )}
                {c.status === "active" ? (
                  <Button
                    variant="outline"
                    className="min-h-10 flex-1"
                    disabled={saving}
                    onClick={() => onClose(c.id)}
                  >
                    关闭
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  className="min-h-10 flex-1 text-destructive hover:bg-destructive/10"
                  disabled={saving}
                  onClick={() => onDelete(c)}
                >
                  <Trash2 className="mr-1 h-4 w-4" />
                  删除
                </Button>
              </div>
            </MobileCardItem>
          ))
        )}
      </MobileCardList>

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
