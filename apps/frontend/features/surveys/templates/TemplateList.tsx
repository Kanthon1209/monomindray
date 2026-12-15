"use client";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  LayoutTemplate,
  RefreshCw,
  Plus,
  Loader2,
  ChevronDown,
  ChevronRight,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  PageToolbar,
  DesktopTable,
  MobileCardList,
  MobileCardItem,
} from "@/components/mobile-data-list";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { normalizeSchema } from "@/features/surveys/templates/schemaRules";
import { Fragment } from "react";
import { statusBadge } from "@/features/surveys/templates/statusBadge";
import { useTemplateManager } from "./useTemplateManager";
import { TemplateEditor } from "./TemplateEditor";
import { TemplateDialogs } from "./TemplateDialogs";
import { FieldDialog } from "./FieldDialog";
import { BlockDialog } from "./BlockDialog";
import { SectionDialog } from "./SectionDialog";

export default function TemplateList() {
  const manager = useTemplateManager();
  const {
    user,
    items,
    load,
    loading,
    saving,
    creating,
    openCreateTemplate,
    error,
    expanded,
    setExpanded,
    openEditMeta,
    deletingId,
    onDeleteTemplate,
    confirmDlg,
  } = manager;
  if (!user || user.role !== "admin") return null;
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="@container/list gap-5 border-none bg-transparent py-0 shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <LayoutTemplate className="size-5 text-primary" />
              </div>
              <div>
                <CardTitle>模板管理</CardTitle>
                <CardDescription>共 {items.length} 个模板</CardDescription>
              </div>
            </div>
            <PageToolbar>
              <Button
                variant="outline"
                size="icon" aria-label="刷新列表"
                className="h-10 w-10 shrink-0"
                onClick={load}
                disabled={loading || saving || creating}
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading || saving || creating ? "animate-spin" : ""}`}
                />
              </Button>
              <Button
                className="min-h-10 w-full sm:w-auto"
                onClick={openCreateTemplate}
                disabled={creating}
              >
                <Plus className="mr-1 h-4 w-4" />
                新建模板
              </Button>
            </PageToolbar>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <DesktopTable className="@max-[700px]/list:!hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>标题</TableHead>
                  <TableHead>编码</TableHead>
                  <TableHead>版本</TableHead>
                  <TableHead>字段数</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="w-36 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground">
                      <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground">
                      暂无模板
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => {
                    const open = expanded === item.id;
                    const schema = normalizeSchema(item.schema);
                    return (
                      <Fragment key={item.id}>
                        <TableRow
                          className="cursor-pointer"
                          onClick={() => setExpanded((prev) => (prev === item.id ? null : item.id))}
                        >
                          <TableCell>
                            {open ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            )}
                          </TableCell>
                          <TableCell className="font-medium">{item.title}</TableCell>
                          <TableCell className="font-mono text-xs">{item.code}</TableCell>
                          <TableCell>v{item.version}</TableCell>
                          <TableCell>{schema.fields.length}</TableCell>
                          <TableCell>{statusBadge(item.status)}</TableCell>
                          <TableCell className="text-right" onClick={(ev) => ev.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8"
                                disabled={saving}
                                onClick={(ev) => openEditMeta(item, ev)}
                                title="修改模板名称"
                              >
                                <Pencil className="h-4 w-4" />
                                <span className="ml-1">改名</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 text-destructive hover:text-destructive"
                                disabled={deletingId === item.id || saving}
                                onClick={(ev) => onDeleteTemplate(item, ev)}
                              >
                                {deletingId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                                <span className="ml-1">删除</span>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        {open ? (
                          <TableRow>
                            <TableCell colSpan={7} className="bg-muted/30 p-4">
                              <TemplateEditor manager={manager} item={item} />
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </DesktopTable>

          <MobileCardList className="@max-[700px]/list:!block">
            {loading ? (
              <li className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </li>
            ) : items.length === 0 ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                暂无模板
              </li>
            ) : (
              items.map((item) => {
                const open = expanded === item.id;
                const schema = normalizeSchema(item.schema);
                return (
                  <MobileCardItem key={item.id}>
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        className="flex min-h-10 min-w-0 flex-1 flex-col gap-2 text-left"
                        onClick={() => setExpanded((prev) => (prev === item.id ? null : item.id))}
                      >
                        <div className="flex items-start gap-2">
                          {open ? (
                            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-medium">{item.title}</div>
                            <div className="font-mono text-xs text-muted-foreground">
                              {item.code} · v{item.version} · {schema.fields.length} 字段
                            </div>
                          </div>
                          {statusBadge(item.status)}
                        </div>
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 shrink-0"
                        disabled={saving}
                        onClick={(ev) => openEditMeta(item, ev)}
                        title="修改模板名称"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 shrink-0 text-destructive hover:text-destructive"
                        disabled={deletingId === item.id || saving}
                        onClick={(ev) => onDeleteTemplate(item, ev)}
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                    {open ? (
                      <div className="rounded-xl bg-muted/30 p-3">
                        <TemplateEditor manager={manager} item={item} />
                      </div>
                    ) : null}
                  </MobileCardItem>
                );
              })
            )}
          </MobileCardList>
        </CardContent>
      </Card>

      <TemplateDialogs manager={manager} />
      <FieldDialog manager={manager} />
      <BlockDialog manager={manager} />
      <SectionDialog manager={manager} />
      {confirmDlg.dialog}
    </div>
  );
}
