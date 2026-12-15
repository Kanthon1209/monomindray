"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Pencil, ClipboardCheck, Trash2, Users } from "lucide-react";
import type { User } from "@/lib/auth";

import { useAuth } from "@/lib/auth";
import { useAdminUsers, type StatusFilter } from "@/lib/users-admin";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AccountList } from "./AccountList";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
export function UsersPage({ reviewOnly = false }: { reviewOnly?: boolean }) {
  const confirm = useConfirmDialog();
  const { user } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<StatusFilter>("all");
  const { items, total, loading, actingId, error, loadUsers, review, updateUser, deleteUser } =
    useAdminUsers(reviewOnly ? "pending" : "all", user?.role === "admin");
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState({ name: "", email: "", role: "collector", status: "pending" });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openEdit = (u: User) => {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      role: u.role || "collector",
      status: u.status || "pending",
    });
    setFormError(null);
  };
  const isSelf = (u: User | null) => !!u && !!user && String(u.id) === String(user.id);

  const saveEdit = async () => {
    if (!editing) return;
    if (!form.name.trim()) return setFormError("姓名不能为空");
    if (!form.email.trim()) return setFormError("邮箱不能为空");
    setSaving(true);
    const err = await updateUser(editing.id, {
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role,
      status: form.status,
    });
    setSaving(false);
    if (err) setFormError(err);
    else setEditing(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const err = await deleteUser(deleting.id);
    if (err) setDeleteError(err);
    else setDeleting(null);
  };

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [user, router]);

  if (!user || user.role !== "admin") {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <AccountList
        items={status === "all" ? items : items.filter((i) => i.status === status)}
        title={reviewOnly ? "用户审核" : "用户列表"}
        icon={reviewOnly ? ClipboardCheck : Users}
        subtitle={
          reviewOnly
            ? `待审核 ${total} 人`
            : `共 ${total} 人 · 待审核 ${items.filter((i) => i.status === "pending").length} 人`
        }
        empty={reviewOnly ? "所有注册申请已处理" : "当前状态下暂无用户"}
        error={error}
        busy={actingId !== null}
        loading={loading}
        reload={loadUsers}
        filters={
          !reviewOnly && (
            <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
              <SelectTrigger aria-label="筛选状态">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="pending">待审核</SelectItem>
                <SelectItem value="approved">已通过</SelectItem>
                <SelectItem value="rejected">已拒绝</SelectItem>
              </SelectContent>
            </Select>
          )
        }
        time={(item) => item.createdAt}
        actions={(item) => (
          <>
            {item.status === "pending" &&
              !isSelf(item) &&
              (reviewOnly || item.role !== "admin") && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-emerald-700 dark:text-emerald-400"
                    disabled={!!actingId}
                    onClick={() => review(item.id, "approve")}
                  >
                    <Check />
                    通过
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={!!actingId}
                    onClick={async () => {
                      if (
                        await confirm.ask({
                          title: "拒绝注册申请",
                          description: `确定拒绝 ${item.name}（${item.email}）的申请吗？`,
                          confirmLabel: "拒绝",
                        })
                      )
                        await review(item.id, "reject");
                    }}
                  >
                    拒绝
                  </Button>
                </>
              )}
            {!reviewOnly && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`编辑${item.name}`}
                  disabled={!!actingId}
                  onClick={() => openEdit(item)}
                >
                  <Pencil />
                  {item.status !== "pending" && "编辑"}
                </Button>
                {!isSelf(item) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`删除${item.name}`}
                    className="text-muted-foreground hover:text-destructive"
                    disabled={!!actingId}
                    onClick={() => {
                      setDeleteError(null);
                      setDeleting(item);
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </>
            )}
          </>
        )}
      />
      {confirm.dialog}
      <Dialog open={!!editing} onOpenChange={(o) => !o && !saving && setEditing(null)}>
        <DialogContent className="gap-5 p-5 sm:max-w-md sm:p-6">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>编辑用户</DialogTitle>
            <DialogDescription>修改用户资料、角色与状态。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label className="text-sm" htmlFor="eu-name">
                姓名
              </Label>
              <Input
                id="eu-name"
                value={form.name}
                maxLength={64}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-sm" htmlFor="eu-email">
                邮箱
              </Label>
              <Input
                id="eu-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>角色</Label>
              <Select
                value={form.role}
                disabled={isSelf(editing)}
                onValueChange={(v) => setForm({ ...form, role: v })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="collector">采集员</SelectItem>
                  <SelectItem value="admin">管理员</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>状态</Label>
              <Select
                value={form.status}
                disabled={isSelf(editing)}
                onValueChange={(v) => setForm({ ...form, status: v })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">待审核</SelectItem>
                  <SelectItem value="approved">已通过</SelectItem>
                  <SelectItem value="rejected">已拒绝</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isSelf(editing) ? (
              <p className="text-xs text-muted-foreground">不能修改自己的角色和状态。</p>
            ) : null}
            {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
          </div>
          <DialogFooter className="gap-2 pt-1 [&>button]:w-full sm:[&>button]:w-auto">
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
              取消
            </Button>
            <Button onClick={saveEdit} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && !actingId && setDeleting(null)}>
        <DialogContent className="gap-5 p-5 sm:max-w-md sm:p-6">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>确认删除用户</DialogTitle>
            <DialogDescription>
              确定要删除用户「{deleting?.name}」（{deleting?.email}）吗？此操作不可恢复，
              该用户的问卷分配会一并删除，其创建/采集的数据保留但创建人显示为空。
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <p className="text-sm text-destructive">{deleteError}</p> : null}
          <DialogFooter className="gap-2 pt-1 [&>button]:w-full sm:[&>button]:w-auto">
            <Button variant="outline" disabled={!!actingId} onClick={() => setDeleting(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={!!deleting && actingId === deleting.id}
            >
              {deleting && actingId === deleting.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
