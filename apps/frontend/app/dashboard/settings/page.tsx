"use client";

import { useEffect, useState } from "react";
import { Loader2, UserRound } from "lucide-react";

import { useAuth } from "@/lib/auth";
import {
  useShowUnsetStageCustomers,
  writeShowUnsetStageCustomers,
} from "@/lib/display-prefs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const showUnsetStageCustomers = useShowUnsetStageCustomers();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [avatar, setAvatar] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setAvatar(user.avatar || "");
    }
  }, [user]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    const result = await updateProfile({ name, email, avatar });
    setSaving(false);
    if (!result.success) {
      setError(result.error || "保存失败");
      return;
    }
    setMessage("资料已更新");
  };

  if (!user) {
    return null;
  }

  return (
    <div className="flex flex-1 flex-col overflow-auto p-4 md:p-8">
      <div className="mx-auto w-full max-w-xl flex-1">
      <Card className="w-full border-none shadow-none">
        <CardHeader>
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <UserRound className="h-6 w-6 text-muted-foreground" />
          </div>
          <CardTitle>个人资料</CardTitle>
          <CardDescription>
            管理当前登录账号信息。角色：{user.role}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <div className="space-y-2">
              <Label htmlFor="name">昵称</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">邮箱</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="avatar">头像 URL（可选）</Label>
              <Input
                id="avatar"
                value={avatar}
                onChange={(e) => setAvatar(e.target.value)}
                placeholder="https://..."
              />
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  保存中
                </>
              ) : (
                "保存更改"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6 w-full border-none shadow-none">
        <CardHeader>
          <CardTitle>看板显示</CardTitle>
          <CardDescription>地图上客户阶段卡片的显示内容。</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">显示未填写满意度的客户</p>
              <p className="mt-1 text-sm text-muted-foreground">
                关闭时，阶段卡片不列出尚未填写满意度的客户。
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showUnsetStageCustomers}
              aria-label="显示未填写满意度的客户"
              onClick={() => writeShowUnsetStageCustomers(!showUnsetStageCustomers)}
              className={cn(
                "relative h-6 w-11 shrink-0 rounded-full transition-colors",
                showUnsetStageCustomers ? "bg-primary" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 size-5 rounded-full bg-background shadow-sm transition-[left]",
                  showUnsetStageCustomers ? "left-5" : "left-0.5",
                )}
              />
            </button>
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
