import { Building2, Search, Pencil, Plus, RefreshCw, Loader2, Trash2 } from "lucide-react";
import { DesktopTable, MobileCardList, MobileCardItem } from "@/components/mobile-data-list";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CustomerStagePanel } from "./customer-stage-panel";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { kindLabel, kindFromType } from "@/features/customers/formOptions";
import { statusBadge } from "@/features/customers/presentation";
import { Suspense } from "react";
import { useCustomers } from "./useCustomers";
import { CustomerDialog } from "./CustomerDialog";
import { AddDeviceDialog } from "./AddDeviceDialog";

function customerLocation(h: { type: string; province: string; city: string }) {
  const region = [h.province, h.city].filter(Boolean).join(" · ") || "地区待补全";
  return h.type ? `${kindLabel(kindFromType(h.type))} · ${region}` : region;
}

function CustomersPage() {
  const state = useCustomers();
  const {
    tab,
    total,
    keyword,
    setKeyword,
    openCreate,
    setTab,
    setStageNonce,
    load,
    loading,
    stageNonce,
    openEdit,
    error,
    dialogOpen,
    items,
    onDelete,
    page,
    pageSize,
    setPage,
    confirmDlg,
  } = state;
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto [&>div]:shrink-0 p-4 md:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Building2 className="size-5" />
        </div>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">客户管理</h1>
          <p className="text-sm text-muted-foreground">
            {tab === "stages"
              ? "按地区查看客户阶段"
              : loading
                ? "正在加载…"
                : (keyword.trim() ? "匹配 " : "全国共 ") + total + " 家"}
          </p>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label="刷新客户"
          onClick={() => (tab === "stages" ? setStageNonce((n) => n + 1) : void load())}
          disabled={tab === "manage" && loading}
        >
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </Button>
        {tab === "manage" && (
          <Button onClick={openCreate}>
            <Plus />
            新增客户
          </Button>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border bg-muted/60 p-1">
          {(["stages", "manage"] as const).map((t) => (
            <Button
              key={t}
              size="sm"
              aria-pressed={tab === t}
              variant={tab === t ? "outline" : "ghost"}
              className={tab === t ? "bg-background text-primary" : ""}
              onClick={() => setTab(t)}
            >
              {t === "manage" ? "客户信息" : "客户阶段"}
            </Button>
          ))}
        </div>
        {tab === "manage" && (
          <div className="relative ml-auto min-w-48 flex-1 sm:max-w-sm">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              type="search"
              aria-label="搜索客户或城市"
              className="pl-9"
              placeholder="搜索客户或城市"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
        )}
      </div>
      <div className="space-y-4">
        {tab === "stages" ? (
          <CustomerStagePanel refreshNonce={stageNonce} onEditCustomer={(h) => void openEdit(h)} />
        ) : (
          <>
            {error && !dialogOpen ? <p className="text-sm text-destructive">{error}</p> : null}

            <DesktopTable>
              <Table className="table-fixed [&_td]:py-3 [&_td]:align-middle">
                <TableHeader className="bg-muted/60">
                  <TableRow>
                    <TableHead className="w-[35%]">客户</TableHead>
                    <TableHead className="w-[17%]">类别与等级</TableHead>
                    <TableHead>设备</TableHead>
                    <TableHead className="w-20">状态</TableHead>
                    <TableHead className="w-20 text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center">
                        <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      </TableCell>
                    </TableRow>
                  ) : items.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                        暂无客户
                      </TableCell>
                    </TableRow>
                  ) : (
                    items.map((h) => (
                      <TableRow key={h.id} className="cursor-pointer" onClick={() => openEdit(h)}>
                        <TableCell>
                          <div className="break-all font-medium">{h.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {customerLocation(h)}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {kindFromType(h.type) === "hospital" ? h.level || "级别待补全" : "机构"}
                          <br />
                          <span className="text-muted-foreground">{h.type || "类型待补全"}</span>
                        </TableCell>
                        <TableCell className="text-sm">
                          {h.deviceCount} 台
                          <div
                            className="truncate text-xs text-muted-foreground"
                            title={h.deviceModels?.join("、")}
                          >
                            {h.deviceModels?.join("、") || "暂无机型"}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{statusBadge(h.status)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              aria-label={`编辑${h.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void openEdit(h);
                              }}
                            >
                              <Pencil />
                            </Button>
                            <Button
                              size="icon"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              variant="ghost"
                              aria-label={`删除${h.name}`}
                              onClick={(e) => onDelete(h.id, e)}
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

            <MobileCardList>
              {loading ? (
                <li className="flex h-24 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </li>
              ) : items.length === 0 ? (
                <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                  暂无客户
                </li>
              ) : (
                items.map((h) => (
                  <MobileCardItem key={h.id}>
                    <div className="flex w-full items-start gap-2">
                      <button
                        type="button"
                        className="flex min-h-10 min-w-0 flex-1 flex-col gap-1.5 text-left"
                        onClick={() => openEdit(h)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">{h.name}</span>
                          {statusBadge(h.status)}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {customerLocation(h)}
                        </span>
                        <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                          <span>{kindFromType(h.type) === "hospital" ? h.level || "级别待补全" : h.type}</span>
                          <span>{h.deviceCount} 台</span>
                        </div>
                      </button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`删除${h.name}`}
                        className="h-10 w-10 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={(e) => onDelete(h.id, e)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </MobileCardItem>
                ))
              )}
            </MobileCardList>
          </>
        )}
      </div>

      {tab === "manage" && total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            第 {page} / {Math.max(1, Math.ceil(total / pageSize))} 页 · 本页 {items.length} 家
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              上一页
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page * pageSize >= total || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              下一页
            </Button>
          </div>
        </div>
      ) : null}

      <CustomerDialog state={state} />
      <AddDeviceDialog state={state} />
      {confirmDlg.dialog}
    </div>
  );
}

export default function CustomersPageEntry() {
  return (
    <Suspense fallback={null}>
      <CustomersPage />
    </Suspense>
  );
}
