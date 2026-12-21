"use client";

import { useEffect, useState } from "react";
import { Loader2, UserRound, Settings2 } from "lucide-react";

import { useAuth } from "@/lib/auth";
import { isAdmin } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminDisplaySettings } from "./AdminDisplaySettings";

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const admin = isAdmin(user);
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
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4 md:p-6">
      <header className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Settings2 className="size-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">系统设置</h1>
          <p className="text-sm text-muted-foreground">{admin ? "个人资料与显示设置" : "个人资料"}</p>
        </div>
      </header>
      <div className={admin ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : "w-full max-w-2xl"}>
        <Card className="gap-4 py-5">
          <CardHeader className="border-b [.border-b]:pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="size-4 text-primary" />
              个人资料
            </CardTitle>
            <CardDescription>{user.role === "admin" ? "管理员" : "采集员"}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2 [&>div:last-of-type]:col-span-full [&>p]:col-span-full"
              onSubmit={onSubmit}
            >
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
              <Button className="col-span-full sm:justify-self-end" type="submit" disabled={saving}>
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

        {admin && <AdminDisplaySettings />}
      </div>
      <footer className="mt-auto flex shrink-0 flex-wrap items-center justify-center gap-2 border-t py-4 text-xs text-muted-foreground">
        <span>迈瑞客户信息平台</span>
        <span className="rounded-md bg-primary/10 px-2 py-1 font-medium tabular-nums text-primary">
          v{process.env.NEXT_PUBLIC_APP_VERSION}
        </span>
        {process.env.NEXT_PUBLIC_BUILD_REVISION && (
          <span className="font-mono" title="构建版本">
            {process.env.NEXT_PUBLIC_BUILD_REVISION}
          </span>
        )}
      </footer>
    </div>
  );
}
