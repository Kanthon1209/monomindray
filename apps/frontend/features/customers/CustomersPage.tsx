import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Building2, Plus, RefreshCw, Loader2, Trash2 } from "lucide-react";
import {
  PageToolbar,
  DesktopTable,
  MobileCardList,
  MobileCardItem,
} from "@/components/mobile-data-list";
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
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="border-none shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                <Building2 className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <CardTitle>客户管理</CardTitle>
                <CardDescription>
                  {tab === "stages"
                    ? "按地区查看客户阶段与明细，点击星标可设置默认视图。"
                    : `维护医院与机构客户，以及装机设备。全国共 ${total} 家（数据看板默认仅安徽省，数量会少于此处属正常）。`}
                </CardDescription>
              </div>
            </div>
            <PageToolbar>
              {tab === "manage" ? (
                <Input
                  placeholder="搜索客户/城市"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  className="w-full sm:w-[180px]"
                />
              ) : null}
              {tab === "manage" ? (
                <Button className="min-h-10 w-full sm:w-auto" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  新增客户
                </Button>
              ) : null}
              <div
                className="flex rounded-lg border p-0.5"
                role="tablist"
                aria-label="客户管理视图"
              >
                <Button
                  type="button"
                  role="tab"
                  aria-selected={tab === "stages"}
                  size="sm"
                  variant={tab === "stages" ? "secondary" : "ghost"}
                  className="h-8 flex-1 sm:flex-none"
                  onClick={() => setTab("stages")}
                >
                  客户阶段
                </Button>
                <Button
                  type="button"
                  role="tab"
                  aria-selected={tab === "manage"}
                  size="sm"
                  variant={tab === "manage" ? "secondary" : "ghost"}
                  className="h-8 flex-1 sm:flex-none"
                  onClick={() => setTab("manage")}
                >
                  客户信息
                </Button>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 shrink-0"
                onClick={() => {
                  if (tab === "stages") setStageNonce((n) => n + 1);
                  else void load();
                }}
                disabled={tab === "manage" && loading}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </PageToolbar>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          {tab === "stages" ? (
            <CustomerStagePanel
              refreshNonce={stageNonce}
              onEditCustomer={(h) => void openEdit(h)}
            />
          ) : (
            <>
              {error && !dialogOpen ? <p className="text-sm text-destructive">{error}</p> : null}

              <DesktopTable>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>客户</TableHead>
                      <TableHead>类别/类型</TableHead>
                      <TableHead>设备</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">操作</TableHead>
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
                            <div className="font-medium">{h.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {kindLabel(kindFromType(h.type))} · {h.province} · {h.city}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">
                            {kindFromType(h.type) === "hospital" ? h.level : "机构"}
                            <br />
                            <span className="text-muted-foreground">{h.type}</span>
                          </TableCell>
                          <TableCell className="text-sm">
                            {h.deviceCount} 台
                            <div className="text-xs text-muted-foreground">
                              {(h.deviceModels || []).slice(0, 3).join("、") || "-"}
                            </div>
                          </TableCell>
                          <TableCell>{statusBadge(h.status)}</TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={(e) => onDelete(h.id, e)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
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
                            {kindLabel(kindFromType(h.type))} · {h.province} · {h.city}
                          </span>
                          <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                            <span>{kindFromType(h.type) === "hospital" ? h.level : h.type}</span>
                            <span>{h.deviceCount} 台</span>
                          </div>
                        </button>
                        <Button
                          size="icon"
                          variant="destructive"
                          className="h-10 w-10 shrink-0"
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
        </CardContent>
      </Card>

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
