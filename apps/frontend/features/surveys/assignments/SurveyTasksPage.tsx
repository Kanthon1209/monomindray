"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Loader2, RefreshCw } from "lucide-react";

import { listMySurveyAssignments, type SurveyAssignment } from "@/features/surveys/assignments/api";
import { formatTime } from "@/lib/users-admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DesktopTable,
  MobileCardItem,
  MobileCardList,
} from "@/components/mobile-data-list";

function assignmentStatusBadge(status: string) {
  switch (status) {
    case "todo":
      return <Badge variant="outline">待填写</Badge>;
    case "in_progress":
      return <Badge variant="warning">填写中</Badge>;
    case "submitted":
      return <Badge variant="success">已提交</Badge>;
    case "rejected":
      return <Badge variant="destructive">驳回</Badge>;
    case "approved":
      return <Badge variant="success">已通过</Badge>;
    case "cancelled":
      return <Badge variant="secondary">已取消</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

export default function SurveyTasksPage() {
  const [items, setItems] = useState<SurveyAssignment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await listMySurveyAssignments();
    if (res.error) setError(res.error);
    setItems(res.items);
    setTotal(res.total);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="@container/list gap-5 border-none bg-transparent py-0 shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <ClipboardList className="size-5 text-primary" />
              </div>
              <div>
                <CardTitle>我的问卷</CardTitle>
                <CardDescription>
                  共 {total} 条采集任务
                </CardDescription>
              </div>
            </div>
            <Button variant="outline" size="icon" aria-label="刷新列表" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
          <DesktopTable className="@max-[700px]/list:!hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>发放标题</TableHead>
                  <TableHead>医院</TableHead>
                  <TableHead>模板</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>截止</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      暂无任务
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">
                        {item.campaignTitle || "—"}
                      </TableCell>
                      <TableCell>{item.hospitalName || (item.hospitalOpen ? "自选医院" : "—")}</TableCell>
                      <TableCell>{item.templateTitle || item.templateCode}</TableCell>
                      <TableCell>{assignmentStatusBadge(item.status)}</TableCell>
                      <TableCell>{formatTime(item.dueAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/dashboard/surveys/tasks/${item.id}`}>
                            {item.status === "submitted" ? "查看" : item.status === "rejected" ? "修改" : "填写"}
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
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
                暂无任务
              </li>
            ) : (
              items.map((item) => (
                <MobileCardItem key={item.id}>
                  <div className="font-medium">{item.campaignTitle || "—"}</div>
                  <div className="text-sm text-muted-foreground">
                    {item.hospitalName || (item.hospitalOpen ? "自选医院" : "—")}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {item.templateTitle || item.templateCode}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {assignmentStatusBadge(item.status)}
                    <span className="text-xs text-muted-foreground">
                      截止 {formatTime(item.dueAt)}
                    </span>
                  </div>
                  <Button asChild className="min-h-10 w-full" variant="outline">
                    <Link href={`/dashboard/surveys/tasks/${item.id}`}>
                      {item.status === "submitted" ? "查看" : item.status === "rejected" ? "修改" : "填写"}
                    </Link>
                  </Button>
                </MobileCardItem>
              ))
            )}
          </MobileCardList>
        </CardContent>
      </Card>
    </div>
  );
}
