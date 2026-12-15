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
import { Trash2 } from "lucide-react";
import type { CampaignsState } from "./useCampaigns";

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
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap [&_button]:bg-card">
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
                        ? "自选医院 · 可重复填"
                        : "按医院锁定"}
                    </div>
                  </TableCell>
                  <TableCell className="w-[16%]">
                    <div className="text-pretty [overflow-wrap:anywhere]">{campaignAssigneeLabel(c)}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{c.assignmentCount} 项任务</div>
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
              <div className="font-medium">{c.title}</div>
              <div className="text-xs text-muted-foreground">
                {c.distributionMode === "collector_open" ? "自选医院 · 可重复填" : "按医院锁定"}
              </div>
              <div className="text-sm text-muted-foreground">
                {templateLabel(c.templateId, c.templateTitle)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">{c.assignmentCount} 条任务</span>
                {campaignStatusBadge(c)}
              </div>
              <div className="text-sm text-muted-foreground">
                采集员：{campaignAssigneeLabel(c)}
              </div>
              <div className="text-sm text-muted-foreground">{reviewProgressLabel(c)}</div>
              <div className="font-mono text-xs tabular-nums text-muted-foreground">
                {formatCampaignCreatedAt(c.createdAt)}
              </div>
              <div className="flex flex-col gap-2">
                {c.status === "active" ? (
                  <Button
                    variant="outline"
                    className="min-h-10 w-full"
                    disabled={saving}
                    onClick={() => onClose(c.id)}
                  >
                    关闭
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  className="min-h-10 w-full text-destructive hover:bg-destructive/10"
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
