"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Eye, LockKeyhole } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth, getAuthToken } from "@/lib/auth";
import { apiFetch } from "@/lib/authorized-api";
import type { Schema } from "@/lib/api";
import { CollectorTasks } from "./CollectorTasks";

type Collector = Schema["SurveyPreviewCollector"];

export default function SurveyPreviewPage() {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) return <AuthShell><LoginForm stayOnPage /></AuthShell>;
  if (user.role !== "admin" || user.status !== "approved") {
    return <main className="grid min-h-svh place-items-center">
      <Link className="underline" href="/dashboard">返回工作台</Link>
    </main>;
  }
  return <PreviewSession key={user.id} />;
}

function PreviewSession() {
  const { token, logout } = useAuth();
  const [collectors, setCollectors] = useState<Collector[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const close = useCallback((message: string) => {
    setCollectors(null);
    setError(message);
  }, []);

  const expire = useCallback((status?: number) => {
    if (status === 401) logout();
    if (status === 403) close("查看已结束，请重新验证");
  }, [close, logout]);

  useEffect(() => {
    if (!collectors) return;
    const deadline = Date.now() + 20 * 60_000;
    const timeout = () => close("查看已结束，请重新验证");
    const timer = window.setTimeout(timeout, deadline - Date.now());
    const check = () => {
      if (getAuthToken() !== token) window.location.reload();
      else if (Date.now() >= deadline) timeout();
    };
    window.addEventListener("storage", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [collectors, close, token]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password"));
    form.reset();
    setBusy(true);
    setError("");
    const result = await apiFetch("UnlockSurveyPreview", { body: { password } });
    setBusy(false);
    if (result.status === 401) logout();
    else if (result.data) setCollectors(result.data.items);
    else setError(result.error || "验证失败");
  }

  if (!collectors) return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-4" />问卷查看</CardTitle>
          <CardDescription>验证后可只读查看采集员的问卷，有效期 20 分钟。</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={unlock} className="space-y-4">
            <label className="block space-y-2 text-sm font-medium">
              查看密码
              <Input type="password" name="password" autoComplete="off" required disabled={busy} />
            </label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" disabled={busy}>{busy ? "验证中…" : "进入查看"}</Button>
          </form>
        </CardContent>
      </Card>
    </AuthShell>
  );

  return (
    <main className="min-h-svh bg-muted/30">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3 md:px-6">
          <Eye className="size-5 text-primary" />
          <h1 className="font-semibold">问卷查看</h1>
          <span className="rounded-md bg-muted px-2 py-1 text-xs">只读</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => {
            close("");
            void apiFetch("LockSurveyPreview", {});
          }}>退出查看</Button>
        </div>
      </header>
      <CollectorPicker collectors={collectors} expire={expire} />
    </main>
  );
}

function CollectorPicker({ collectors, expire }: { collectors: Collector[]; expire: (status?: number) => void }) {
  const [selected, setSelected] = useState<Collector>();
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = collectors.filter((c) => (c.name + " " + c.email).toLowerCase().includes(search));
  return (
    <div className="mx-auto grid max-w-7xl gap-4 p-4 md:grid-cols-[16rem_minmax(0,1fr)] md:p-6">
      <aside className="self-start rounded-xl border bg-card p-3 md:sticky md:top-20">
        <h2 className="mb-3 text-sm font-medium">采集员 · {collectors.length} 人</h2>
        <Input type="search" aria-label="搜索采集员" placeholder="搜索姓名或邮箱"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="mt-2 max-h-36 space-y-1 overflow-y-auto md:max-h-[calc(100svh-13rem)]">
          {matches.map((c) => (
            <button type="button" key={c.id} aria-pressed={selected?.id === c.id}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary"
              onClick={() => setSelected(c)}>
              <span className="block truncate font-medium">{c.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{c.email}</span>
            </button>
          ))}
          {!matches.length && <p className="p-3 text-sm text-muted-foreground">{collectors.length ? "没有匹配的采集员" : "暂无采集员"}</p>}
        </div>
      </aside>
      {selected ? (
        <section className="min-w-0">
          <h2 className="mb-4 break-all font-semibold">{selected.name} <span className="text-sm font-normal text-muted-foreground">{selected.email}</span></h2>
          <CollectorTasks key={selected.id} collectorId={selected.id} expire={expire} />
        </section>
      ) : (
        <p className="grid min-h-48 place-items-center rounded-xl border border-dashed text-sm text-muted-foreground">选择采集员，查看任务和填报记录</p>
      )}
    </div>
  );
}
