"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound } from "lucide-react";

import { useAuth } from "@/lib/auth";

import {
  buildResetLink,
  listPasswordResetRequests,
  reviewPasswordReset,
  type PasswordResetItem,
} from "@/lib/password-reset";
import { Button } from "@/components/ui/button";
import { AccountList } from "./AccountList";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function PasswordResetsPage() {
  const { user } = useAuth();
  const confirm = useConfirmDialog();
  const router = useRouter();
  const [tab, setTab] = useState<"pending" | "all">("pending");
  const [items, setItems] = useState<PasswordResetItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [linkById, setLinkById] = useState<Record<number, string>>({});
  const [issuedLink, setIssuedLink] = useState<{ email: string; link: string } | null>(null);
  const [issuedCopied, setIssuedCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows: PasswordResetItem[] = [];
      for (let page = 1; ; page++) {
        const res = await listPasswordResetRequests({
          page,
          pageSize: 100,
          status: tab === "pending" ? "pending" : undefined,
        });
        if (!res.ok) throw new Error(res.error);
        rows.push(...res.items);
        if (!res.items.length || rows.length >= res.total) break;
      }
      setItems(rows);
      setTotal(rows.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载重置申请失败");
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [user, router]);

  useEffect(() => {
    if (user?.role === "admin") void load();
  }, [user, load]);

  const decide = async (item: PasswordResetItem, action: "approve" | "reject") => {
    if (
      action === "reject" &&
      !(await confirm.ask({
        title: "拒绝重置申请",
        description: `确定拒绝 ${item.email} 的密码重置申请吗？`,
        confirmLabel: "拒绝",
      }))
    )
      return;
    const id = item.id;
    setActingId(id);
    setError(null);
    try {
      const res = await reviewPasswordReset(id, action);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (action === "approve" && res.item.resetPath) {
        const link = buildResetLink(res.item.resetPath);
        setLinkById((prev) => ({ ...prev, [id]: link }));
        setIssuedLink({ email: item.email, link });
        setIssuedCopied(false);
        try {
          await navigator.clipboard.writeText(link);
          setIssuedCopied(true);
          setCopiedId(id);
        } catch {
          /* 用户可以手动复制 */
        }
      }
      await load();
    } catch {
      setError("操作失败，请刷新后重试");
    } finally {
      setActingId(null);
    }
  };
  const onCopy = async (id: number, link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(id);
    } catch {
      setIssuedCopied(false);
      setError("复制失败，请手动选中链接复制");
    }
  };

  if (!user || user.role !== "admin") return null;

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <AccountList
        items={items}
        title="密码重置"
        icon={KeyRound}
        subtitle={tab === "pending" ? `待审核 ${total} 条` : `全部申请 ${total} 条`}
        empty={tab === "pending" ? "暂无待审核的重置申请" : "暂无密码重置申请"}
        error={error}
        busy={actingId !== null}
        loading={loading}
        reload={load}
        filters={
          <div className="flex rounded-lg bg-muted p-1">
            {(["pending", "all"] as const).map((t) => (
              <Button
                size="sm"
                key={t}
                variant={tab === t ? "outline" : "ghost"}
                aria-pressed={tab === t}
                disabled={loading || actingId !== null}
                onClick={() => setTab(t)}
              >
                {t === "pending" ? "待审核" : "全部申请"}
              </Button>
            ))}
          </div>
        }
        time={(item) => item.requestedAt}
        actions={(item) =>
          item.status === "pending" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={actingId !== null}
                onClick={() => decide(item, "approve")}
              >
                通过并生成链接
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={actingId !== null}
                onClick={() => decide(item, "reject")}
              >
                拒绝
              </Button>
            </>
          ) : item.status === "approved" && linkById[item.id] ? (
            <Button size="sm" variant="outline" onClick={() => onCopy(item.id, linkById[item.id])}>
              {copiedId === item.id ? "已复制" : "复制链接"}
            </Button>
          ) : null
        }
      />
      {confirm.dialog}
      <Dialog
        open={Boolean(issuedLink)}
        onOpenChange={(open) => {
          if (!open) setIssuedLink(null);
        }}
      >
        <DialogContent className="gap-5 p-5 sm:max-w-md sm:p-6">
          <DialogHeader>
            <DialogTitle>重置链接已生成</DialogTitle>
            <DialogDescription>
              请复制链接发给 {issuedLink?.email || "用户"}（微信/钉钉均可）。链接一次性有效，约 24
              小时后过期。
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-40 overflow-auto break-all rounded-md bg-muted px-3 py-2 text-sm">
            {issuedLink?.link}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="secondary"
              onClick={async () => {
                if (!issuedLink) return;
                try {
                  await navigator.clipboard.writeText(issuedLink.link);
                  setIssuedCopied(true);
                } catch {
                  setIssuedCopied(false);
                  setError("复制失败，请手动选中链接复制");
                }
              }}
            >
              {issuedCopied ? (
                <>
                  <Check className="h-4 w-4" />
                  已复制
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  复制链接
                </>
              )}
            </Button>
            <Button onClick={() => setIssuedLink(null)}>完成</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
