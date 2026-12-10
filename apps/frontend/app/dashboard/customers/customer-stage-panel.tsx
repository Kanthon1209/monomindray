"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil } from "lucide-react";

import { listHospitals } from "@/lib/business";
import { CUSTOMER_STAGE_OPTIONS } from "@/lib/hospital-archive";
import type { Hospital } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";

const FETCH_PAGE_SIZE = 5000;
const MAX_PAGES = 50;

const UNSET_KEY = "__unset__";
const OTHER_KEY = "__other__";
const ALL_KEY = "__all__";

/** Ordinal palette for the four preset stages (progresses from early to late stage). */
const STAGE_BAR_CLASS: Record<string, string> = {
  覆盖不满足: "bg-rose-400",
  覆盖满足: "bg-amber-400",
  客户满意: "bg-sky-500",
  客户认可: "bg-emerald-500",
  [UNSET_KEY]: "bg-muted-foreground/30",
  [OTHER_KEY]: "bg-violet-400",
};

type StageBucket = {
  key: string;
  label: string;
  items: Hospital[];
};

function stageOf(h: Hospital): string {
  return (h.attributes?.customer_stage || "").trim();
}

function bucketKeyOf(h: Hospital): string {
  const stage = stageOf(h);
  if (!stage) return UNSET_KEY;
  if ((CUSTOMER_STAGE_OPTIONS as readonly string[]).includes(stage)) return stage;
  return OTHER_KEY;
}

async function fetchAllHospitals(): Promise<{
  items: Hospital[];
  total: number;
  error?: string;
}> {
  const all: Hospital[] = [];
  let total = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await listHospitals({ page, pageSize: FETCH_PAGE_SIZE });
    if (res.error) return { items: all, total, error: res.error };
    all.push(...res.items);
    total = res.total;
    if (res.items.length < FETCH_PAGE_SIZE || all.length >= total) break;
  }
  // Guard against duplicates if rows shift between pages.
  const seen = new Set<string>();
  const items = all.filter((h) => {
    if (seen.has(h.id)) return false;
    seen.add(h.id);
    return true;
  });
  return { items, total: Math.max(total, items.length) };
}

function percent(n: number, total: number): string {
  if (total <= 0) return "0%";
  const p = (n / total) * 100;
  return `${p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1)}%`;
}

function stageBadge(h: Hospital) {
  const stage = stageOf(h);
  if (!stage) return <Badge variant="outline">未填写</Badge>;
  return <Badge variant="secondary">{stage}</Badge>;
}

export function CustomerStagePanel({
  refreshNonce,
  onEditCustomer,
}: {
  refreshNonce: number;
  onEditCustomer: (h: Hospital) => void;
}) {
  const [items, setItems] = useState<Hospital[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(ALL_KEY);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAllHospitals();
    if (res.error) setError(res.error);
    setItems(res.items);
    setTotal(res.total);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const buckets = useMemo<StageBucket[]>(() => {
    const byKey = new Map<string, Hospital[]>();
    for (const h of items) {
      const key = bucketKeyOf(h);
      const list = byKey.get(key);
      if (list) list.push(h);
      else byKey.set(key, [h]);
    }
    const out: StageBucket[] = CUSTOMER_STAGE_OPTIONS.map((stage) => ({
      key: stage,
      label: stage,
      items: byKey.get(stage) || [],
    }));
    out.push({ key: UNSET_KEY, label: "未填写", items: byKey.get(UNSET_KEY) || [] });
    const other = byKey.get(OTHER_KEY);
    if (other && other.length > 0) {
      out.push({ key: OTHER_KEY, label: "其他（非预设值）", items: other });
    }
    return out;
  }, [items]);

  const loadedTotal = items.length;

  const listItems = useMemo(() => {
    if (selected === ALL_KEY) {
      const order = new Map(buckets.map((b, i) => [b.key, i]));
      return [...items].sort((a, b) => {
        const d = (order.get(bucketKeyOf(a)) ?? 99) - (order.get(bucketKeyOf(b)) ?? 99);
        if (d !== 0) return d;
        return (
          a.province.localeCompare(b.province, "zh") ||
          a.city.localeCompare(b.city, "zh") ||
          a.name.localeCompare(b.name, "zh")
        );
      });
    }
    return buckets.find((b) => b.key === selected)?.items || [];
  }, [selected, buckets, items]);

  const selectedLabel =
    selected === ALL_KEY
      ? "全部客户"
      : buckets.find((b) => b.key === selected)?.label || "全部客户";

  if (loading && items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
        <span>
          共 <span className="font-medium text-foreground">{loadedTotal}</span> 家客户
        </span>
        {total > loadedTotal ? <span>（另有 {total - loadedTotal} 家未能加载）</span> : null}
        <span>· 阶段取自客户档案「客户所在阶段」</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {buckets.map((b) => {
          const active = selected === b.key;
          return (
            <button
              key={b.key}
              type="button"
              aria-pressed={active}
              onClick={() => setSelected(active ? ALL_KEY : b.key)}
              className={cn(
                "flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors hover:bg-muted/50",
                active && "border-foreground/40 bg-muted/60 ring-1 ring-foreground/20",
              )}
            >
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <span
                  className={cn("h-2.5 w-2.5 shrink-0 rounded-full", STAGE_BAR_CLASS[b.key])}
                />
                {b.label}
              </span>
              <span className="text-2xl font-semibold tabular-nums">
                {b.items.length}
                <span className="ml-1 text-sm font-normal text-muted-foreground">家</span>
              </span>
              <span className="text-xs text-muted-foreground">
                占比 {percent(b.items.length, loadedTotal)}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label="客户阶段分布"
      >
        {loadedTotal > 0
          ? buckets
              .filter((b) => b.items.length > 0)
              .map((b) => (
                <div
                  key={b.key}
                  className={cn("h-full", STAGE_BAR_CLASS[b.key])}
                  style={{ width: `${(b.items.length / loadedTotal) * 100}%` }}
                  title={`${b.label}：${b.items.length} 家`}
                />
              ))
          : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">
          {selectedLabel}
          <span className="ml-2 font-normal text-muted-foreground">
            {listItems.length} 家
          </span>
        </div>
        {selected !== ALL_KEY ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(ALL_KEY)}>
            显示全部
          </Button>
        ) : null}
      </div>

      <DesktopTable>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>客户</TableHead>
              <TableHead>省份 / 城市</TableHead>
              <TableHead>客户所在阶段</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  {loadedTotal === 0 ? "暂无客户" : "该阶段暂无客户"}
                </TableCell>
              </TableRow>
            ) : (
              listItems.map((h) => (
                <TableRow
                  key={h.id}
                  className="cursor-pointer"
                  onClick={() => onEditCustomer(h)}
                >
                  <TableCell>
                    <div className="font-medium">{h.name}</div>
                    <div className="text-xs text-muted-foreground">{h.type}</div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {h.province} · {h.city}
                  </TableCell>
                  <TableCell>{stageBadge(h)}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditCustomer(h);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                      编辑
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DesktopTable>

      <MobileCardList>
        {listItems.length === 0 ? (
          <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
            {loadedTotal === 0 ? "暂无客户" : "该阶段暂无客户"}
          </li>
        ) : (
          listItems.map((h) => (
            <MobileCardItem key={h.id}>
              <button
                type="button"
                className="flex min-h-10 w-full flex-col gap-1.5 text-left"
                onClick={() => onEditCustomer(h)}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{h.name}</span>
                  {stageBadge(h)}
                </div>
                <span className="text-xs text-muted-foreground">
                  {h.province} · {h.city}
                </span>
              </button>
            </MobileCardItem>
          ))
        )}
      </MobileCardList>
    </div>
  );
}
