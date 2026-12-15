import { useState, type ReactNode } from "react";
import { type LucideIcon, RefreshCw, Search, CheckCircle2, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent,
} from "@/components/ui/select";
import { roleLabel, formatAlignedDateTime, statusBadge } from "@/lib/users-admin";

export function AccountList<
  T extends { id: number | string; name: string; email: string; role?: string; status?: string },
>({
  items,
  title,
  icon: Icon,
  subtitle,
  empty,
  error,
  busy,
  loading,
  reload,
  filters,
  time,
  actions,
}: {
  items: T[];
  title: string;
  icon: LucideIcon;
  subtitle: string;
  empty: string;
  error: string | null;
  busy: boolean;
  loading: boolean;
  reload: () => void;
  filters?: ReactNode;
  time: (item: T) => string | undefined;
  actions: (item: T) => ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("all");
  const [limit, setLimit] = useState(25);
  const term = search.trim().toLowerCase();
  const rows = items.filter(
    (i) =>
      (role === "all" || i.role === role) &&
      [i.name, i.email].some((v) => v?.toLowerCase().includes(term)),
  );
  const filtered = !!term || role !== "all";
  return (
    <div className="@container space-y-5">
      <header className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" />
        </div>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{loading ? "正在加载…" : subtitle}</p>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label="刷新列表"
          disabled={busy || loading}
          onClick={reload}
        >
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </Button>
      </header>
      <section className="overflow-hidden rounded-xl border bg-card shadow-sm" aria-busy={loading}>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-40 flex-1">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              type="search"
              aria-label="搜索姓名或邮箱"
              placeholder="搜索姓名或邮箱"
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(25);
              }}
            />
          </div>
          <Select
            value={role}
            onValueChange={(v) => {
              setRole(v);
              setLimit(25);
            }}
          >
            <SelectTrigger aria-label="筛选角色">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部角色</SelectItem>
              <SelectItem value="collector">采集员</SelectItem>
              <SelectItem value="admin">管理员</SelectItem>
            </SelectContent>
          </Select>
          {filters}
        </div>
        {error && (
          <p role="alert" className="bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {loading ? (
          <Loader2 className="mx-auto my-16 size-5 animate-spin" />
        ) : !rows.length ? (
          !error && (
            <div className="grid justify-items-center gap-3 py-16 text-sm text-muted-foreground">
              {filtered ? <Search /> : <CheckCircle2 className="size-9 text-emerald-600" />}
              {filtered ? "未找到匹配的用户" : empty}
              {filtered && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setRole("all");
                  }}
                >
                  清除搜索和角色筛选
                </Button>
              )}
            </div>
          )
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_4rem_5rem_7rem_12rem] items-center gap-2 bg-muted/50 px-4 py-2 text-xs text-muted-foreground @[42rem]:grid">
              <span>用户</span>
              <span>角色</span>
              <span>状态</span>
              <span>{title === "用户列表" ? "注册时间" : "申请时间"}</span>
              <span className="text-right">操作</span>
            </div>
            <ul className="divide-y">
              {rows.slice(0, limit).map((item) => {
                const [date, hour] = formatAlignedDateTime(time(item)).split(" ");
                return (
                  <li
                    key={item.id}
                    className="grid grid-cols-[auto_auto_1fr] items-center gap-2 px-4 py-3 text-sm hover:bg-muted/30 @[42rem]:grid-cols-[minmax(0,1fr)_4rem_5rem_7rem_12rem]"
                  >
                    <div className="col-span-full flex min-w-0 items-center gap-2.5 @[42rem]:col-span-1">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/5 font-semibold text-primary">
                        {item.name?.slice(0, 1) || "?"}
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium break-all">{item.name || "—"}</div>
                        <div className="break-all text-xs text-muted-foreground">{item.email}</div>
                      </div>
                    </div>
                    <span className="whitespace-nowrap text-xs">{roleLabel(item.role)}</span>
                    <div className="whitespace-nowrap">{statusBadge(item.status)}</div>
                    <div className="text-right text-xs tabular-nums text-muted-foreground @[42rem]:text-left">
                      {date} <span className="@[42rem]:block">{hour}</span>
                    </div>
                    <div className="col-span-full flex items-center justify-end gap-1 [&_button]:px-2 @[42rem]:col-span-1">
                      {actions(item)}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
              已显示 {Math.min(limit, rows.length)} / {rows.length} 条
              {limit < rows.length && (
                <Button size="sm" variant="outline" onClick={() => setLimit(limit + 25)}>
                  加载更多
                </Button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
