"use client";

import { memo, useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChartNoAxesColumnIncreasing,
  CircleCheck,
  Grid3x3,
  Orbit,
  Search,
  Star,
  X,
  ArrowUpRight,
  RefreshCw,
  Layers3,
  Heart,
  Award,
  MapPin,
} from "lucide-react";
import { listHospitals } from "@/features/hospitals/api";
import { CUSTOMER_STAGE_OPTIONS } from "@/lib/hospital-archive";
import type { Hospital } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import "./customer-stages.css";
import { matchesStageSettings, StageSettings, useStageSettings } from "./StageSettings";

const stages = [...CUSTOMER_STAGE_OPTIONS, "未填写", "其他"];
const hues = ["#e36351", "#d68a12", "#088db5", "#079779", "#8190a6", "#9261cd"];
const icons = [Building2, Layers3, Heart, Award];
const views = ["成长阶梯", "客户粒子", "区域矩阵"];
const viewIcons = [ChartNoAxesColumnIncreasing, Orbit, Grid3x3];
const stage = (h: Hospital) => {
  const v = h.attributes?.customer_stage?.trim();
  if (!v) return 4;
  const i = stages.indexOf(v);
  return i < 0 ? 5 : i;
};
const percent = (n: number, total: number) =>
  (total ? (100 * n) / total : 0).toFixed(1) + "%";
const distinct = (values: string[]) =>
  Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, "zh"));

const provinceOf = (h: Hospital) => h.province?.trim() || "未填写省份";
const cityOf = (h: Hospital) => h.city?.trim() || "未填写城市";
const regionOf = (h: Hospital) => provinceOf(h) + " · " + cityOf(h);

function groupCustomers(customers: Hospital[]) {
  const groups = stages.map((): Hospital[] => []);
  const rows = new Map<string, number[]>();
  let maximum = 1;
  for (const h of customers) {
    const index = stage(h);
    groups[index].push(h);
    const key = regionOf(h);
    const row = rows.get(key) ?? stages.map(() => 0);
    row[index]++;
    maximum = Math.max(maximum, row[index]);
    rows.set(key, row);
  }
  return {
    groups,
    maximum,
    regions: [...rows].sort(([a], [b]) => a.localeCompare(b, "zh")),
  };
}

const ParticleCloud = memo(function ParticleCloud({
  g,
  i,
  setHover,
  onEditCustomer,
}: {
  g: Hospital[];
  i: number;
  setHover: (h: Hospital | null) => void;
  onEditCustomer: (h: Hospital) => void;
}) {
  return (
    <svg viewBox="-105 -105 210 210" aria-label={stages[i]}>
      <circle
        r="97"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".32"
        strokeDasharray="2 5"
      />
      {g.map((h, k) => {
        // Golden angle keeps neighbouring dots apart as each group grows.
        const a = k * Math.PI * (3 - Math.sqrt(5)),
          r = Math.sqrt((k + 0.5) / Math.max(55, g.length)) * 88;
        return (
          <circle
            key={h.id}
            className="particle"
            cx={r * Math.cos(a)}
            cy={r * Math.sin(a)}
            r={Math.min(6, 62 / Math.sqrt(g.length))}
            fill="currentColor"
            style={{ animationDelay: (k % 20) * 22 + "ms" }}
            onPointerEnter={() => setHover(h)}
            onPointerLeave={() => setHover(null)}
            onClick={() => onEditCustomer(h)}
          >
            <title>{h.name}</title>
          </circle>
        );
      })}
    </svg>
  );
});

export function CustomerStagePanel({
  refreshNonce,
  onEditCustomer,
}: {
  refreshNonce: number;
  onEditCustomer: (h: Hospital) => void;
}) {
  const [items, setItems] = useState<Hospital[]>([]);
  const [view, setView] = useState(0);
  const [preferred, setPreferred] = useState(0);
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [selected, setSelected] = useState(-1);
  const [region, setRegion] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [hover, setHover] = useState<Hospital | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const { user } = useAuth();
  const settings = useStageSettings(user?.id);
  const storageKey = "customer-stage-view:" + user?.id;
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    try {
      const saved = views.indexOf(localStorage.getItem(storageKey) ?? "");
      setPreferred(Math.max(saved, 0));
      setView(Math.max(saved, 0));
    } catch {
      setStorageError(true);
    }
  }, [storageKey]);
  function saveView() {
    try {
      localStorage.setItem(storageKey, views[view]);
      setPreferred(view);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }
  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      setError("");
      const records = new Map<string, Hospital>();
      const pageSize = 5000;
      for (let page = 1; current; page++) {
        const result = await listHospitals({ page, pageSize });
        if (!current) return;
        if (result.error) {
          setError(result.error);
          break;
        }
        const before = records.size;
        for (const h of result.items) records.set(h.id, h);
        if (records.size >= result.total) {
          setItems([...records.values()]);
          setHover(null);
          setPage(0);
          break;
        }
        if (records.size === before) {
          setError("客户列表未加载完整，请刷新后重试。");
          break;
        }
      }
      setLoading(false);
    }
    void load();
    return () => {
      current = false;
    };
  }, [refreshNonce]);
  const provinces = useMemo(() => distinct(items.map(provinceOf)), [items]);
  const cities = useMemo(
    () =>
      distinct(
        items
          .filter((h) => !province || province === provinceOf(h))
          .map(cityOf),
      ),
    [items, province],
  );
  const scoped = useMemo(
    () =>
      items.filter(
        (h) =>
          (!province || province === provinceOf(h)) &&
          (!city || city === cityOf(h)) &&
          matchesStageSettings(h, settings.filters),
      ),
    [items, province, city, settings.filters],
  );
  const { groups, regions, maximum } = useMemo(
    () => groupCustomers(scoped),
    [scoped],
  );
  const n = scoped.length,
    counts = groups.map((g) => g.length);
  const metrics = [
    n,
    counts[1] + counts[2] + counts[3],
    counts[2] + counts[3],
    counts[3],
  ];
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return (selected < 0 ? scoped : groups[selected]).filter(
      (h) =>
        (!region || regionOf(h) === region) &&
        (!keyword ||
          (h.name + " " + cityOf(h)).toLowerCase().includes(keyword)),
    );
  }, [query, selected, scoped, groups, region]);
  function choose(i = -1, r = "") {
    const clear = selected === i && region === r;
    setSelected(clear ? -1 : i);
    setRegion(clear ? "" : r);
    setPage(0);
    setQuery("");
    setHover(null);
  }
  const detail = () =>
    document
      .getElementById("customers-list")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  if (error)
    return (
      <p role="alert" className="text-destructive">
        {error}
      </p>
    );
  if (loading)
    return (
      <div className="flex justify-center p-16">
        <RefreshCw className="animate-spin" />
      </div>
    );
  return (
    <div className="customer-stages space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <MapPin size={16} className="text-muted-foreground" />
          <select
            aria-label="省份"
            value={province}
            onChange={(e) => {
              setProvince(e.target.value);
              setCity("");
              choose();
            }}
          >
            <option value="">全国</option>
            {provinces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select
            aria-label="城市"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              choose();
            }}
          >
            <option value="">全部城市</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <StageSettings filters={settings.filters} onChange={(next) => {
            settings.update(next);
            choose();
          }} />
        </div>
        <div className="flex items-center gap-1">
          <div className="flex rounded-xl border bg-muted/60 p-1">
            {views.map((name, i) => {
              const Icon = viewIcons[i];
              return (
                <button
                  key={name}
                  aria-pressed={view === i}
                  onClick={() => {
                    if (view === i) return;
                    setView(i);
                    setHover(null);
                    if (region) choose();
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-1 sm:px-3 py-2 text-xs sm:text-sm rounded-md transition",
                    view === i
                      ? "bg-card text-primary shadow-sm font-semibold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon size={16} className="hidden sm:block" />
                  {name}
                </button>
              );
            })}
          </div>
          <button
            title={preferred === view ? "默认视图" : "设为默认"}
            aria-label="设为默认视图"
            aria-pressed={preferred === view}
            className="p-1"
            onClick={saveView}
          >
            <Star
              size={18}
              className={
                preferred === view
                  ? "fill-amber-400 text-amber-400"
                  : "text-muted-foreground"
              }
            />
          </button>
        </div>
      </div>
      {settings.saveError && <p role="alert" className="text-sm text-destructive">屏蔽设置仅本次有效，浏览器无法保存</p>}
      {storageError && (
        <p role="alert" className="text-sm text-destructive">
          当前浏览器无法保存默认视图
        </p>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border bg-card shadow-sm overflow-hidden">
        {["客户总数", "覆盖满足及以上", "满意及以上", "客户认可率"].map(
          (label, i) => {
            const Icon = icons[i],
              color = i ? hues[i] : "#576780";
            return (
              <div key={label} className="metric p-4 xl:px-6">
                <div className="flex justify-between items-center text-muted-foreground text-xs sm:text-sm">
                  {label}
                  <Icon size={17} style={{ color }} />
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-2">
                  <strong className="text-xl sm:text-2xl xl:text-3xl tracking-tight">
                    {i ? percent(metrics[i], n) : n}
                  </strong>
                  <span className="text-muted-foreground text-xs">
                    {i ? metrics[i] + " 家" : "家"}
                  </span>
                </div>
                <div className="mt-3 flex gap-0.5 rounded-full overflow-hidden h-1.5 bg-muted">
                  {i ? (
                    <span
                      style={{
                        background: color,
                        width: percent(metrics[i], n),
                      }}
                    />
                  ) : (
                    counts.map(
                      (c, j) =>
                        c > 0 && (
                          <span
                            key={j}
                            style={{ background: hues[j], flex: c }}
                          />
                        ),
                    )
                  )}
                </div>
              </div>
            );
          },
        )}
      </div>
      <section className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 pt-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-base">
            {view === 2 ? "各城市客户分布" : "客户阶段分布"}
          </h2>
          <span className="text-xs text-muted-foreground">
            {view === 0
              ? "阶梯高度代表阶段顺序，点击可筛选"
              : view === 1
                ? "每个点代表一家客户，点击查看档案"
                : "颜色越深，客户越多。点击数字查看名单"}
          </span>
        </div>
        {view === 0 && (
          <div className="steps" key={province + city}>
            {groups.slice(0, 4).map((g, i) => (
              <button
                key={i}
                onClick={() => choose(i)}
                aria-pressed={selected === i}
                className="stair"
                style={
                  {
                    "--tone": hues[i],
                    "--i": i,
                    opacity: selected < 0 || selected === i ? 1 : 0.45,
                  } as React.CSSProperties
                }
              >
                <span className="step-label">{stages[i]}</span>
                <span className="step-count">
                  {g.length}
                  <small> 家</small>
                </span>
                <span className="face">
                  <b>{percent(g.length, n)}</b>
                  <span>0{i + 1}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {view === 1 && (
          <>
            <div
              className="clusters"
              style={
                {
                  "--columns": groups.filter((g, i) => i < 4 || g.length > 0)
                    .length,
                } as React.CSSProperties
              }
              key={province + city}
            >
              {groups.map(
                (g, i) =>
                  (i < 4 || g.length > 0) && (
                    <div
                      className="cluster"
                      key={i}
                      style={
                        {
                          "--tone": hues[i],
                          opacity: selected < 0 || selected === i ? 1 : 0.38,
                        } as React.CSSProperties
                      }
                    >
                      <ParticleCloud
                        g={g}
                        i={i}
                        setHover={setHover}
                        onEditCustomer={onEditCustomer}
                      />
                      <button
                        className="font-semibold text-sm text-foreground"
                        aria-pressed={selected === i}
                        onClick={() => choose(i)}
                      >
                        {stages[i]} · {g.length} 家
                      </button>
                    </div>
                  ),
              )}
            </div>
            <div className="text-center min-h-8 text-sm">
              {hover ? (
                <strong>
                  {hover.province} · {hover.name}　{stages[stage(hover)]}
                </strong>
              ) : (
                <span className="text-muted-foreground text-xs">
                  悬停查看客户名称，点击阶段名称筛选
                </span>
              )}
            </div>
          </>
        )}
        {view === 2 && (
          <div className="overflow-auto max-h-80 m-3">
            <table className="w-full text-center border-separate border-spacing-1 text-sm whitespace-nowrap">
              <thead className="sticky top-0 bg-card">
                <tr>
                  {[
                    "省份 / 城市",
                    ...stages.slice(0, counts[5] ? 6 : 5),
                    "合计",
                  ].map((s) => (
                    <th className="py-2 px-2 font-medium" key={s}>
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {regions.map(([c, row]) => {
                  return (
                    <tr key={c}>
                      <th className="text-left px-3 font-normal">{c}</th>
                      {row.slice(0, counts[5] ? 6 : 5).map((num, i) => (
                        <td key={i}>
                          <button
                            className={cn(
                              "w-full py-2 px-3 rounded-md hover:ring-1",
                              selected === i &&
                                region === c &&
                                "ring-2 font-bold",
                            )}
                            aria-label={c + stages[i] + num + "家"}
                            style={{
                              background:
                                "color-mix(in srgb, " +
                                hues[i] +
                                " " +
                                (num ? 7 + 49 * Math.sqrt(num / maximum) : 0) +
                                "%, transparent)",
                            }}
                            onClick={() => choose(i, c)}
                          >
                            {num || "–"}
                          </button>
                        </td>
                      ))}
                      <td>
                        <button
                          className="font-semibold p-2"
                          onClick={() => choose(-1, c)}
                        >
                          {row.reduce((a, b) => a + b, 0)}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 py-3 flex flex-wrap items-center gap-2 border-t text-xs">
          {groups.map(
            (g, i) =>
              (i < 5 || g.length > 0) && (
                <button
                  key={i}
                  className={cn(
                    "flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-muted",
                    selected === i &&
                      !region &&
                      "bg-muted font-bold ring-1 ring-border",
                  )}
                  onClick={() => choose(i)}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ background: hues[i] }}
                  />
                  {stages[i]} {g.length}
                </button>
              ),
          )}
          <button
            onClick={detail}
            className="ml-auto flex items-center gap-1 font-medium text-primary"
          >
            查看 {filtered.length} 家 <ArrowUpRight size={14} />
          </button>
        </div>
      </section>
      <div
        id="customers-list"
        className="flex items-center gap-3 flex-wrap pt-1 scroll-mt-16"
      >
        <h2 className="font-semibold">
          客户明细{" "}
          <span className="text-muted-foreground font-normal text-sm">
            {filtered.length} 家
          </span>
        </h2>
        {(selected >= 0 || region) && (
          <button
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs bg-muted"
            onClick={() => choose()}
          >
            {region} {stages[selected]} <X size={14} />
          </button>
        )}
        <label className="flex gap-2 px-3 py-2 items-center ml-auto border rounded-lg text-sm">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => {
              setPage(0);
              setQuery(e.target.value);
            }}
            className="w-36"
            aria-label="搜索客户或城市"
            placeholder="搜索客户或城市"
          />
        </label>
      </div>
      <div className="border rounded-xl overflow-hidden text-sm">
        {filtered.slice(page * 8, page * 8 + 8).map((h) => (
          <button
            key={h.id}
            onClick={() => onEditCustomer(h)}
            className="flex w-full text-left items-center px-4 py-3 gap-2 border-b last:border-none hover:bg-muted/50"
          >
            <span className="flex-1 min-w-0 break-all font-medium">
              {h.name}
              <span className="block text-xs font-normal text-muted-foreground">
                {h.type} <span className="sm:hidden">{regionOf(h)}</span>
              </span>
            </span>
            <span className="text-muted-foreground hidden sm:block w-1/3">
              {regionOf(h)}
            </span>
            <span className="flex items-center gap-2 w-24 break-all">
              <span
                className="size-2 rounded-full"
                style={{ background: hues[stage(h)] }}
              />
              {h.attributes?.customer_stage?.trim() || "未填写"}
            </span>
            <ArrowUpRight size={15} />
          </button>
        ))}
        {!filtered.length && (
          <p className="p-8 text-center text-muted-foreground">
            没有匹配的客户
          </p>
        )}
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground flex-wrap gap-3">
        <span className="flex gap-1 items-center">
          <CircleCheck size={14} /> 占比以所选地区全部客户为基数
        </span>
        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            上一页
          </Button>
          {page + 1} / {Math.max(1, Math.ceil(filtered.length / 8))}
          <Button
            size="sm"
            variant="outline"
            disabled={(page + 1) * 8 >= filtered.length}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      </div>
    </div>
  );
}
