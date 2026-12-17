"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Loader2, RefreshCw } from "lucide-react";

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
import { FillGuide } from "./FillGuide";
import { canFill, groupTasks, type TaskGroup } from "./taskGroups";

function assignmentStatusBadge(status: string) {
  switch (status) {
    case "todo":
      return <Badge variant="outline">待填写</Badge>;
    case "in_progress":
      return <Badge variant="warning">草稿</Badge>;
    case "submitted":
      return <Badge variant="success">待审核</Badge>;
    case "rejected":
      return <Badge variant="destructive">已驳回</Badge>;
    case "approved":
      return <Badge variant="success">已通过</Badge>;
    case "cancelled":
      return <Badge variant="secondary">已取消</Badge>;
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function RecordRow({ item }: { item: SurveyAssignment }) {
  const editable = canFill(item);
  const action = !editable ? "查看" : item.status === "rejected" ? "修改重提"
    : item.status === "in_progress" ? "继续填写" : "填写";
  return (
    <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
      <span className="min-w-24 flex-1 text-sm font-medium break-words">
        {item.hospitalName || "未填写医院"}
      </span>
      {item.campaignStatus === "closed" && ["todo", "in_progress"].includes(item.status)
        ? <Badge variant="secondary">已结束</Badge>
        : assignmentStatusBadge(item.status)}
      <Button asChild size="sm" variant={editable ? "default" : "outline"}>
        <Link href={`/dashboard/surveys/tasks/${item.id}`}>{action}</Link>
      </Button>
    </div>
  );
}

function TaskCard({ group }: { group: TaskGroup }) {
  const { task, blank, pending, history } = group;
  const first = !pending.length && !history.length;
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-44 flex-1 space-y-1.5">
          <CardTitle className="break-words">{task.campaignTitle || task.templateTitle}</CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-2 text-xs">
            <span>{task.hospitalOpen ? "自选医院" : "指定医院"}</span>
            {task.templateTitle !== task.campaignTitle && <span>{task.templateTitle || task.templateCode}</span>}
            {task.campaignStatus === "closed" ? <span>已关闭</span> :
              task.dueAt && <span>截止 {formatTime(task.dueAt)}</span>}
          </CardDescription>
        </div>
        {blank && (
          <Button asChild size="sm" variant={first ? "default" : "outline"}>
            <Link href={`/dashboard/surveys/tasks/${blank.id}`}>
              <Plus className="size-4" />{first ? "开始采集" : "采集下一家"}
            </Link>
          </Button>
        )}
      </CardHeader>
      {pending.map((item) => <RecordRow key={item.id} item={item} />)}
      {history.length > 2 ? (
        <details>
          <summary className="cursor-pointer border-t bg-muted/30 px-4 py-3 text-sm">
            填报记录（{history.length}）
          </summary>
          {history.map((item) => <RecordRow key={item.id} item={item} />)}
        </details>
      ) : history.map((item) => <RecordRow key={item.id} item={item} />)}
    </Card>
  );
}

export default function SurveyTasksPage() {
  const [items, setItems] = useState<SurveyAssignment[]>([]);
  const groups = groupTasks(items);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await listMySurveyAssignments();
    if (res.error) setError(res.error);
    setItems(res.items);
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
                  共 {groups.length} 个任务
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <FillGuide />
              <Button variant="outline" size="icon" aria-label="刷新列表" onClick={load} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
          {loading ? (
            <Loader2 className="mx-auto my-8 size-5 animate-spin text-muted-foreground" />
          ) : groups.length === 0 && !error ? (
            <p className="py-8 text-center text-sm text-muted-foreground">暂无任务</p>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => <TaskCard key={group.task.id} group={group} />)}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
