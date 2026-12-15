"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, Loader2, RefreshCw, Sparkles } from "lucide-react";

import { useAuth } from "@/lib/auth";
import {
  ensureEqaSurveyTemplate,
  fetchEqaDashboard,
  fetchEqaFields,
  fetchEqaParticipation,
  fetchEqaParticipations,
  groupEqaItemsByParent,
  scopeLabel,
  type EqaDashboard,
  type EqaFieldNode,
  type EqaParticipation,
  type EqaParticipationItem,
} from "@/features/eqa/api";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export default function EqaDashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const yearNow = new Date().getFullYear();
  const [year, setYear] = useState(yearNow);
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [dash, setDash] = useState<EqaDashboard | null>(null);
  const [fields, setFields] = useState<EqaFieldNode[]>([]);
  const [rows, setRows] = useState<EqaParticipation[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [ensuring, setEnsuring] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [scope, setScope] = useState("");
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("all");
  const [limit, setLimit] = useState(30);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const reset = () => {
    setSubject("");
    setScope("");
    setQuery("");
    setOwner("all");
    setLimit(30);
    setExpandedId(null);
  };
  const admin = user?.role === "admin";
  useEffect(() => {
    if (user && !admin) router.replace("/dashboard");
  }, [admin, user, router]);
  useEffect(() => {
    if (!admin) return;
    let active = true;
    setLoading(true);
    setError("");
    setDash(null);
    setFields([]);
    Promise.all([fetchEqaDashboard(year), fetchEqaFields()])
      .then(([d, f]) => {
        if (!active) return;
        setDash(d.data || null);
        setFields(f.data?.items || []);
        setError(d.error || f.error || "");
      })
      .catch(() => {
        if (active) setError("年度概览加载失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [admin, year, revision]);
  useEffect(() => {
    if (!admin) return;
    let active = true;
    async function load() {
      setListLoading(true);
      setListError("");
      setExpandedId(null);
      setLimit(30);
      setRows([]);
      try {
        const all: EqaParticipation[] = [];
        for (let page = 1; active; page++) {
          const result = await fetchEqaParticipations({
            year,
            scope: scope || undefined,
            fieldCode: subject || undefined,
            page,
            pageSize: 200,
          });
          if (!result.data || result.error) throw new Error(result.error || "参评记录加载失败");
          const items = result.data.items || [];
          all.push(...items);
          if (all.length >= result.data.total) break;
          if (!items.length) throw new Error("记录已更新，请刷新后重试");
        }
        if (active) setRows(all);
      } catch (e) {
        if (active) setListError(e instanceof Error ? e.message : "参评记录加载失败");
      } finally {
        if (active) setListLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [year, revision, subject, scope, admin]);
  const onEnsureTemplate = async () => {
    setEnsuring(true);
    setMessage(null);
    try {
      const res = await ensureEqaSurveyTemplate();

      if (res.error) setError(res.error);
      else
        setMessage(
          `已生成/更新问卷模板「${res.data?.template?.title || res.data?.template?.code}」，可在问卷发放中使用。`,
        );
    } catch {
      setError("生成模板失败");
    } finally {
      setEnsuring(false);
    }
  };

  const groups = useMemo(
    () => fields.filter((n) => n.valueType === "group" || !n.parentCode),
    [fields],
  );

  /** Subject chips for hospital-list filter: all leaf subjects with coverage counts. */
  const subjectChips = useMemo(() => {
    const countByCode = new Map<string, number>();
    for (const it of dash?.topItems || []) {
      countByCode.set(it.fieldCode, it.count);
    }
    const chips: {
      code: string;
      name: string;
      parentCode: string;
      parentName: string;
      scope: "national" | "provincial" | "other";
      count: number;
    }[] = [];
    for (const g of groups) {
      const scope: "national" | "provincial" | "other" =
        g.code === "scope.national" || g.name.includes("国家")
          ? "national"
          : g.code === "scope.provincial" || g.name.includes("省")
            ? "provincial"
            : "other";
      for (const c of g.children || []) {
        if (c.valueType === "group") continue;
        chips.push({
          code: c.code,
          name: c.name,
          parentCode: g.code,
          parentName: g.name,
          scope,
          count: countByCode.get(c.code) || 0,
        });
      }
    }
    return chips.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name, "zh");
    });
  }, [groups, dash?.topItems]);

  if (!admin) return null;
  const results = rows.filter(
    (r) =>
      (owner === "all" || String(r.ownerUserId || 0) === owner) &&
      (r.hospitalName || "").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const scopes = [
    ["national", "国家级"],
    ["provincial", "省级"],
  ];
  const metrics = [
    ["参评记录", dash?.totalParticipations],
    ["覆盖医院", dash?.coverageHospitals],
    ...scopes.map(([key, name]) => [
      name + "医院",
      dash?.byScope?.find((s) => s.scope === key)?.count ?? 0,
    ]),
  ];
  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6 [&>*]:shrink-0">
      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <ClipboardList className="size-5" />
        </div>
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">室间质评</h1>
          <p className="text-sm text-muted-foreground">{year} 年参评概览</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(year)}
            onValueChange={(v) => {
              reset();
              setYear(Number(v));
            }}
          >
            <SelectTrigger aria-label="参评年份">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[yearNow, yearNow - 1, yearNow - 2].map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y} 年
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            aria-label="刷新参评数据"
            disabled={loading || listLoading}
            onClick={() => refresh((n) => n + 1)}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
          </Button>
          <Button onClick={onEnsureTemplate} disabled={ensuring}>
            {ensuring ? <Loader2 className="animate-spin" /> : <Sparkles />}生成 EQA 问卷模板
          </Button>
        </div>
      </header>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && <p className="text-sm text-emerald-600">{message}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(([key, value], i) => (
          <div
            key={key}
            className={`rounded-xl border p-4 shadow-sm ${i === 0 ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
          >
            <div className={i === 0 ? "text-sm" : "text-sm text-muted-foreground"}>{key}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : dash ? value : "—"}
            </div>
          </div>
        ))}
      </div>
      <details open className="rounded-xl border bg-card px-4 py-3 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold">
          负责人分布{" "}
          <span className="ml-2 text-xs font-normal text-muted-foreground">年度记录占比</span>
        </summary>
        <ul className="mt-3 max-h-40 space-y-2 overflow-auto">
          {dash?.ownerProgress?.map((o) => (
            <li key={o.ownerUserId || 0}>
              <button
                className="flex w-full items-center gap-3 rounded px-1 py-1 text-left text-sm hover:bg-muted"
                aria-pressed={owner === String(o.ownerUserId || 0)}
                onClick={() => {
                  setOwner(
                    owner === String(o.ownerUserId || 0) ? "all" : String(o.ownerUserId || 0),
                  );
                  setLimit(30);
                }}
              >
                <span className="w-24 truncate">{o.ownerName || "未分配"}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary/70"
                    style={{
                      width: (100 * o.participation) / (dash.totalParticipations || 1) + "%",
                    }}
                  />
                </span>
                <span className="w-36 text-right text-xs tabular-nums text-muted-foreground">
                  {o.participation} 条 · {o.itemCount} 项
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!loading && !dash?.ownerProgress?.length && (
          <p className="text-sm text-muted-foreground">暂无参评记录</p>
        )}
      </details>
      <section className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <h2 className="font-semibold">参评医院</h2>
          <span className="mr-auto text-sm text-muted-foreground">
            {listLoading
              ? "加载中…"
              : listError
                ? "加载失败"
                : `${new Set(results.map((r) => r.hospitalId)).size} 家 · ${results.length} 条记录`}
          </span>
          {(scope || subject || query || owner !== "all") && (
            <Button size="sm" variant="ghost" onClick={reset}>
              清除筛选
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-b px-4 pb-4">
          <Input
            type="search"
            aria-label="搜索参评医院"
            className="min-w-36 flex-1"
            placeholder="搜索医院"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(30);
            }}
          />
          <Select
            value={scope || "all"}
            onValueChange={(v) => {
              setScope(v === "all" ? "" : v);
              setSubject("");
            }}
          >
            <SelectTrigger aria-label="参评范围">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部范围</SelectItem>
              {scopes.map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={subject || "all"} onValueChange={(v) => setSubject(v === "all" ? "" : v)}>
            <SelectTrigger aria-label="参评科目" className="max-w-full sm:max-w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部科目</SelectItem>
              {subjectChips
                .filter((c) => !scope || c.scope === scope || c.scope === "other")
                .map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.name} · {c.parentName}（全年 {c.count} 家）
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Select
            value={owner}
            onValueChange={(v) => {
              setOwner(v);
              setLimit(30);
            }}
          >
            <SelectTrigger aria-label="负责人">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部负责人</SelectItem>
              {dash?.ownerProgress?.map((o) => (
                <SelectItem key={o.ownerUserId || 0} value={String(o.ownerUserId || 0)}>
                  {o.ownerName || "未分配"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {listError ? (
          <p className="p-6 text-destructive" role="alert">
            {listError}
          </p>
        ) : listLoading ? (
          <Loader2 className="mx-auto my-12 animate-spin" />
        ) : !results.length ? (
          <p className="py-12 text-center text-sm text-muted-foreground">没有符合条件的参评记录</p>
        ) : (
          <ul className="divide-y">
            {results.slice(0, limit).map((r) => (
              <li key={r.id}>
                <button
                  className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/50"
                  aria-expanded={expandedId === r.id}
                  onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}
                >
                  <span className="w-full font-medium sm:w-auto sm:flex-1">
                    {r.hospitalName || "未命名医院"}
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      r.scope === "national"
                        ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                        : "bg-teal-500/10 text-teal-700 dark:text-teal-300"
                    }
                  >
                    {scopeLabel(r.scope)}
                  </Badge>
                  <span className="w-24 truncate text-muted-foreground">
                    {r.ownerName || "未分配"}
                  </span>
                  <span className="ml-auto w-14 text-right tabular-nums">{r.itemCount} 项</span>
                  {expandedId === r.id ? "▾" : "▸"}
                </button>
                {expandedId === r.id && <Details id={r.id} fields={fields} />}
              </li>
            ))}
          </ul>
        )}
        {limit < results.length && (
          <div className="border-t p-3 text-center">
            <Button variant="outline" size="sm" onClick={() => setLimit(limit + 30)}>
              加载更多（剩余 {results.length - limit} 条）
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
function Details({ id, fields }: { id: number; fields: EqaFieldNode[] }) {
  const [items, setItems] = useState<EqaParticipationItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetchEqaParticipation(id)
      .then((res) => {
        if (!active) return;
        if (res.error) setError(res.error);
        else setItems(res.data?.participation?.items || []);
      })
      .catch(() => {
        if (active) setError("科目加载失败，请重新展开");
      });
    return () => {
      active = false;
    };
  }, [id]);
  const groups = groupEqaItemsByParent(items || [], fields);
  return (
    <div className="space-y-2 bg-muted/40 px-5 py-4 text-sm">
      {error ||
        (!items
          ? "正在加载…"
          : !groups.length
            ? "暂无勾选科目"
            : groups.map((g) => (
                <div key={g.parentCode} className="flex flex-wrap gap-2">
                  <span>
                    {g.parentName} · {g.items.length} 项
                  </span>
                  {g.items.map((i) => (
                    <Badge variant="outline" key={i.fieldCode}>
                      {i.fieldName || "未命名科目"}
                    </Badge>
                  ))}
                </div>
              )))}
    </div>
  );
}
