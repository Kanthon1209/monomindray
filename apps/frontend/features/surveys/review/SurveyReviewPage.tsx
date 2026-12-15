import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Inbox, RefreshCw, Loader2, Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DesktopTable, MobileCardList, MobileCardItem } from "@/components/mobile-data-list";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Fragment } from "react";
import { formatAlignedDateTime } from "@/lib/users-admin";
import { Badge } from "@/components/ui/badge";
import { ReviewEditor } from "@/features/surveys/review/ReviewEditor";
import { useReview } from "./useReview";

export default function SurveyReviewPage() {
  const state = useReview();
  const {
    user,
    tab,
    total,
    setTab,
    load,
    loading,
    error,
    expandedId,
    panelMessage,
    items,
    toggleExpand,
    actingId,
    onApprove,
    onUnapprove,
    rejectNotes,
    setRejectNotes,
    drafts,
    initDraft,
    setDrafts,
    onSave,
    onReject,
    confirm,
    overwriteConfirm,
  } = state;
  if (!user || user.role !== "admin") return null;

  const isPending = tab === "pending";
  const emptyLabel = isPending ? "暂无待审答卷" : "暂无已通过记录";

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="border-none shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                <Inbox className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <CardTitle>答卷审核</CardTitle>
                <CardDescription>
                  {isPending
                    ? `审核采集员提交的问卷，可直接修改后再通过。待审 ${total} 份。`
                    : `已通过答卷保留审核记录，共 ${total} 份。`}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={isPending ? "secondary" : "ghost"}
                  className="h-8"
                  onClick={() => setTab("pending")}
                >
                  待审核
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={!isPending ? "secondary" : "ghost"}
                  className="h-8"
                  onClick={() => setTab("approved")}
                >
                  已通过
                </Button>
              </div>
              <Button variant="outline" size="icon" onClick={load} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {error && !expandedId ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
          {panelMessage && !expandedId ? (
            <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {panelMessage}
            </p>
          ) : null}
          <DesktopTable>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>客户</TableHead>
                  <TableHead>发放</TableHead>
                  <TableHead>采集员</TableHead>
                  <TableHead>提交时间</TableHead>
                  {isPending ? null : <TableHead>审核时间</TableHead>}
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={isPending ? 6 : 7}
                      className="text-center text-muted-foreground"
                    >
                      加载中…
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isPending ? 6 : 7}
                      className="text-center text-muted-foreground"
                    >
                      {emptyLabel}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <Fragment key={item.id}>
                      <TableRow>
                        <TableCell className="font-medium">{item.hospitalName || "—"}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {item.campaignTitle || "—"}
                        </TableCell>
                        <TableCell>
                          <div>{item.assigneeName || item.collectorName || "—"}</div>
                          <div className="text-xs text-muted-foreground">{item.assigneeEmail}</div>
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {formatAlignedDateTime(item.submittedAt)}
                        </TableCell>
                        {isPending ? null : (
                          <TableCell className="font-mono tabular-nums">
                            {formatAlignedDateTime(item.reviewedAt)}
                          </TableCell>
                        )}
                        <TableCell>
                          {isPending ? (
                            <Badge variant="warning">待审核</Badge>
                          ) : (
                            <Badge variant="success">已通过</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => toggleExpand(item)}>
                              {expandedId === item.id ? "收起" : isPending ? "查看 / 修改" : "查看"}
                            </Button>
                            {isPending ? (
                              <Button
                                size="sm"
                                disabled={actingId === item.id}
                                onClick={() => onApprove(item, expandedId === item.id)}
                              >
                                {actingId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <>
                                    <Check className="mr-1 h-4 w-4" />
                                    通过
                                  </>
                                )}
                              </Button>
                            ) : (
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={actingId === item.id}
                                onClick={() => onUnapprove(item)}
                              >
                                {actingId === item.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <>
                                    <Undo2 className="mr-1 h-4 w-4" />
                                    撤销
                                  </>
                                )}
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {expandedId === item.id ? (
                        <TableRow>
                          <TableCell colSpan={isPending ? 6 : 7} className="bg-muted/30">
                            <ReviewEditor
                              item={item}
                              isPending={isPending}
                              acting={actingId === item.id}
                              rejectNote={rejectNotes[item.id] || ""}
                              onRejectNoteChange={(value) =>
                                setRejectNotes((prev) => ({ ...prev, [item.id]: value }))
                              }
                              draft={drafts[item.id] || initDraft(item)}
                              onDraftChange={(update) =>
                                setDrafts((prev) => {
                                  const cur = prev[item.id] || initDraft(item);
                                  const next = typeof update === "function" ? update(cur) : update;
                                  return { ...prev, [item.id]: next };
                                })
                              }
                              error={error}
                              message={panelMessage}
                              onSave={() => onSave(item)}
                              onApprove={() => onApprove(item, true)}
                              onReject={() => onReject(item)}
                              onUnapprove={() => onUnapprove(item)}
                            />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  ))
                )}
              </TableBody>
            </Table>
          </DesktopTable>

          <MobileCardList>
            {loading ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                加载中…
              </li>
            ) : items.length === 0 ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                {emptyLabel}
              </li>
            ) : (
              items.map((item) => {
                const open = expandedId === item.id;
                return (
                  <MobileCardItem key={item.id}>
                    <div className="font-medium">{item.hospitalName || "—"}</div>
                    <div className="text-sm text-muted-foreground">{item.campaignTitle || "—"}</div>
                    <div className="text-sm">{item.assigneeName || item.collectorName || "—"}</div>
                    <div className="text-xs text-muted-foreground">{item.assigneeEmail}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {isPending ? (
                        <Badge variant="warning">待审核</Badge>
                      ) : (
                        <Badge variant="success">已通过</Badge>
                      )}
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {formatAlignedDateTime(
                          isPending ? item.submittedAt : item.reviewedAt || item.submittedAt,
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        className="min-h-10 w-full"
                        onClick={() => toggleExpand(item)}
                      >
                        {open ? "收起" : isPending ? "查看 / 修改" : "查看"}
                      </Button>
                      {isPending ? (
                        <Button
                          className="min-h-10 w-full"
                          disabled={actingId === item.id}
                          onClick={() => onApprove(item, open)}
                        >
                          {actingId === item.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <Check className="mr-1 h-4 w-4" />
                              通过
                            </>
                          )}
                        </Button>
                      ) : (
                        <Button
                          variant="destructive"
                          className="min-h-10 w-full"
                          disabled={actingId === item.id}
                          onClick={() => onUnapprove(item)}
                        >
                          {actingId === item.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <Undo2 className="mr-1 h-4 w-4" />
                              撤销
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                    {open ? (
                      <div className="rounded-md bg-muted/30 p-3">
                        <ReviewEditor
                          item={item}
                          isPending={isPending}
                          acting={actingId === item.id}
                          rejectNote={rejectNotes[item.id] || ""}
                          onRejectNoteChange={(value) =>
                            setRejectNotes((prev) => ({ ...prev, [item.id]: value }))
                          }
                          draft={drafts[item.id] || initDraft(item)}
                          onDraftChange={(update) =>
                            setDrafts((prev) => {
                              const cur = prev[item.id] || initDraft(item);
                              const next = typeof update === "function" ? update(cur) : update;
                              return { ...prev, [item.id]: next };
                            })
                          }
                          error={error}
                          message={panelMessage}
                          onSave={() => onSave(item)}
                          onApprove={() => onApprove(item, true)}
                          onReject={() => onReject(item)}
                          onUnapprove={() => onUnapprove(item)}
                        />
                      </div>
                    ) : null}
                  </MobileCardItem>
                );
              })
            )}
          </MobileCardList>
        </CardContent>
      </Card>
      {confirm.dialog}
      {overwriteConfirm.dialog}
    </div>
  );
}
