"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";

import { CUSTOMER_STAGE_OPTIONS, resolveArchiveField } from "@/lib/hospital-archive";
import type { Hospital } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const LEFT_CITY_ORDER = [
  "淮北市",
  "亳州市",
  "阜阳市",
  "淮南市",
  "六安市",
  "安庆市",
  "铜陵市",
  "池州市",
] as const;

export const RIGHT_CITY_ORDER = [
  "宿州市",
  "蚌埠市",
  "滁州市",
  "合肥市",
  "马鞍山市",
  "宣城市",
  "芜湖市",
  "黄山市",
] as const;

const STAGE_META: Array<{ key: string; label: string; color: string }> = [
  { key: "覆盖不满足", label: "覆盖不满足", color: "#ff637e" },
  { key: "覆盖满足", label: "覆盖满足", color: "#ffb900" },
  { key: "客户满意", label: "客户满意", color: "#00a6f4" },
  { key: "客户认可", label: "客户认可", color: "#00bc7d" },
  { key: "__unset__", label: "未填写", color: "#d2d4d9" },
];

const NAME_CAP = 3;
const STUB_PX = 28;
const STOPGAP_PX = 16;
const ATTACH_OFF_PX = 18;

export type CityPixel = { name: string; x: number; y: number };

type StageGroup = {
  key: string;
  label: string;
  color: string;
  names: string[];
};

type CityCardModel = {
  name: string;
  total: number;
  stages: StageGroup[];
};

function normalizeCityName(name: string): string {
  const n = (name || "").trim();
  if (!n) return "";
  return n.endsWith("市") ? n : `${n}市`;
}

function stageKeyOf(h: Hospital): string {
  const stage = (h.attributes?.customer_stage || "").trim();
  if (!stage) return "__unset__";
  if ((CUSTOMER_STAGE_OPTIONS as readonly string[]).includes(stage)) return stage;
  // Unknown values still show under 未填写-ish bucket to keep card compact.
  return "__unset__";
}

function customerDisplayName(h: Hospital): string {
  return resolveArchiveField(h, "customerName") || h.name || "";
}

function buildCityCards(hospitals: Hospital[]): CityCardModel[] {
  const byCity = new Map<string, Hospital[]>();
  for (const h of hospitals) {
    const city = normalizeCityName(h.city);
    if (!city) continue;
    const list = byCity.get(city);
    if (list) list.push(h);
    else byCity.set(city, [h]);
  }

  const allCities = [...LEFT_CITY_ORDER, ...RIGHT_CITY_ORDER];
  return allCities.map((name) => {
    const items = byCity.get(name) || [];
    const buckets = new Map<string, string[]>();
    for (const meta of STAGE_META) buckets.set(meta.key, []);
    for (const h of items) {
      const key = stageKeyOf(h);
      const names = buckets.get(key) || buckets.get("__unset__")!;
      const display = customerDisplayName(h).trim();
      if (display) names.push(display);
    }
    const stages = STAGE_META.map((meta) => ({
      key: meta.key,
      label: meta.label,
      color: meta.color,
      names: buckets.get(meta.key) || [],
    }));
    return { name, total: items.length, stages };
  });
}

function buildOneCityCard(hospitals: Hospital[], cityName: string): CityCardModel {
  const name = normalizeCityName(cityName);
  const items = hospitals.filter((h) => normalizeCityName(h.city) === name);
  const buckets = new Map<string, string[]>();
  for (const meta of STAGE_META) buckets.set(meta.key, []);
  for (const h of items) {
    const key = stageKeyOf(h);
    const names = buckets.get(key) || buckets.get("__unset__")!;
    const display = customerDisplayName(h).trim();
    if (display) names.push(display);
  }
  const stages = STAGE_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    color: meta.color,
    names: buckets.get(meta.key) || [],
  }));
  return { name: name || cityName, total: items.length, stages };
}

function MiniCard({ city }: { city: CityCardModel }) {

  const barTotal = city.stages.reduce((sum, s) => sum + s.names.length, 0);
  const nonempty = city.stages.filter((s) => s.names.length > 0);

  // Split stages into two columns by balancing line counts.
  const lineCount = (s: StageGroup) => {
    if (s.names.length === 0) return 1;
    const shown = Math.min(s.names.length, NAME_CAP);
    return 1 + shown + (s.names.length > shown ? 1 : 0);
  };
  let split = Math.ceil(nonempty.length / 2) || 1;
  if (nonempty.length > 0) {
    let best = 1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let k = 1; k < nonempty.length; k++) {
      const a = nonempty.slice(0, k).reduce((n, s) => n + lineCount(s), 0);
      const b = nonempty.slice(k).reduce((n, s) => n + lineCount(s), 0);
      const score = Math.max(a, b) + Math.abs(a - b) * 0.01;
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    split = best;
  }

  const renderGroup = (s: StageGroup) => {
    const count = s.names.length;
    const shown = s.names.slice(0, NAME_CAP);
    const rest = count - shown.length;
    return (
      <div key={s.key} className="mb-1.5 last:mb-0">
        <div className="flex items-center gap-1 text-[10px] font-medium text-foreground">
          <span
            className="inline-block size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: s.color }}
          />
          <span className="truncate">{s.label}</span>
          <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
            {count} 家
          </span>
        </div>
        {shown.map((n) => (
          <div
            key={`${s.key}-${n}`}
            className="truncate pl-3 text-[10px] leading-4 text-muted-foreground"
            title={n}
          >
            {n}
          </div>
        ))}
        {rest > 0 ? (
          <div className="pl-3 text-[10px] leading-4 text-muted-foreground/80">
            还有 {rest} 家
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div
      data-city-card={city.name}
      className="rounded-md border bg-background/95 px-2 py-1.5 shadow-sm ring-1 ring-black/5 backdrop-blur-sm"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">{city.name}</span>
        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
          <b className="text-foreground">{city.total}</b> 家
        </span>
      </div>
      <div className="mt-1 flex h-1 w-full overflow-hidden rounded-full bg-muted">
        {barTotal > 0
          ? city.stages
              .filter((s) => s.names.length > 0)
              .map((s) => (
                <div
                  key={s.key}
                  className="h-full"
                  style={{
                    width: `${(s.names.length / barTotal) * 100}%`,
                    backgroundColor: s.color,
                  }}
                />
              ))
          : null}
      </div>
      {city.total === 0 ? (
        <div className="mt-1.5 text-[10px] text-muted-foreground">暂无客户</div>
      ) : (
        <div className="mt-1.5 grid grid-cols-2 gap-x-2">
          <div>{nonempty.slice(0, split).map(renderGroup)}</div>
          <div>{nonempty.slice(split).map(renderGroup)}</div>
        </div>
      )}
    </div>
  );
}

type Leader = {
  name: string;
  d: string;
};

function buildLeaders(
  cards: Array<{
    name: string;
    side: "L" | "R";
    x: number;
    y: number;
    w: number;
    h: number;
  }>,
  pixels: Map<string, { x: number; y: number }>,
): Leader[] {
  const out: Leader[] = [];
  for (const card of cards) {
    const pt = pixels.get(card.name);
    if (!pt) continue;
    const edgeX = card.side === "L" ? card.x + card.w : card.x;
    const dir = card.side === "L" ? 1 : -1;
    const lo = card.y + 14;
    const hi = card.y + Math.max(card.h - 14, 14);
    let ay: number;
    if (pt.y >= lo && pt.y <= hi) {
      const up = pt.y - ATTACH_OFF_PX;
      const dn = pt.y + ATTACH_OFF_PX;
      if (up >= lo) ay = up;
      else if (dn <= hi) ay = dn;
      else ay = Math.abs(pt.y - lo) > Math.abs(pt.y - hi) ? lo : hi;
    } else if (pt.y < lo) {
      ay = lo;
    } else {
      ay = hi;
    }
    const xm = edgeX + dir * STUB_PX;
    const len = Math.hypot(pt.x - xm, pt.y - ay) || 1;
    const back = Math.min(0.45, STOPGAP_PX / len);
    const ex = pt.x - (pt.x - xm) * back;
    const ey = pt.y - (pt.y - ay) * back;
    out.push({
      name: card.name,
      d: `M${edgeX},${ay} L${xm},${ay} L${ex},${ey}`,
    });
  }
  return out;
}

export function CityStageCardsOverlay({
  hospitals,
  cityPixels,
  onClose,
}: {
  hospitals: Hospital[];
  cityPixels: CityPixel[];
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);

  const cards = useMemo(() => buildCityCards(hospitals), [hospitals]);
  const byName = useMemo(() => {
    const m = new Map<string, CityCardModel>();
    for (const c of cards) m.set(c.name, c);
    return m;
  }, [cards]);
  const pixelMap = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    for (const p of cityPixels) m.set(p.name, { x: p.x, y: p.y });
    return m;
  }, [cityPixels]);

  const leftCards = LEFT_CITY_ORDER.map((n) => byName.get(n)!).filter(Boolean);
  const rightCards = RIGHT_CITY_ORDER.map((n) => byName.get(n)!).filter(Boolean);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const left = leftRef.current;
    const right = rightRef.current;
    if (!root || !left || !right) return;

    const measure = () => {
      const rootBox = root.getBoundingClientRect();
      const collect = (col: HTMLDivElement, side: "L" | "R") => {
        const nodes = col.querySelectorAll<HTMLElement>("[data-city-card]");
        const items: Array<{
          name: string;
          side: "L" | "R";
          x: number;
          y: number;
          w: number;
          h: number;
        }> = [];
        nodes.forEach((node) => {
          const name = node.dataset.cityCard || "";
          const r = node.getBoundingClientRect();
          items.push({
            name,
            side,
            x: r.left - rootBox.left,
            y: r.top - rootBox.top,
            w: r.width,
            h: r.height,
          });
        });
        return items;
      };
      setLeaders(
        buildLeaders([...collect(left, "L"), ...collect(right, "R")], pixelMap),
      );
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    ro.observe(left);
    ro.observe(right);
    return () => ro.disconnect();
  }, [pixelMap, leftCards.length, rightCards.length, hospitals]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-0 z-20"
      aria-label="全部市区阶段卡片"
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden
      >
        {leaders.map((l) => (
          <g key={l.name}>
            <path
              d={l.d}
              fill="none"
              stroke="#ffffff"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={l.d}
              fill="none"
              stroke="#475569"
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))}
      </svg>

      <div className="pointer-events-auto absolute right-3 top-3 z-30">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 bg-background/95 text-xs shadow-sm"
          onClick={onClose}
        >
          <X className="size-3.5" />
          关闭全部市区阶段
        </Button>
      </div>

      <div
        ref={leftRef}
        className={cn(
          "pointer-events-auto absolute bottom-2 left-2 top-2 flex w-[min(34%,280px)] flex-col gap-1.5 overflow-y-auto overflow-x-hidden pr-1",
        )}
      >
        {leftCards.map((city) => (
          <MiniCard key={city.name} city={city} />
        ))}
      </div>

      <div
        ref={rightRef}
        className={cn(
          "pointer-events-auto absolute bottom-2 right-2 top-10 flex w-[min(34%,280px)] flex-col gap-1.5 overflow-y-auto overflow-x-hidden pl-1",
        )}
      >
        {rightCards.map((city) => (
          <MiniCard key={city.name} city={city} />
        ))}
      </div>
    </div>
  );
}

export function SingleCityStageCardOverlay({
  cityName,
  hospitals,
  cityPixels,
}: {
  cityName: string;
  hospitals: Hospital[];
  cityPixels: CityPixel[];
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [leader, setLeader] = useState<Leader | null>(null);

  const city = useMemo(
    () => buildOneCityCard(hospitals, cityName),
    [hospitals, cityName],
  );
  const pixelMap = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    for (const p of cityPixels) m.set(p.name, { x: p.x, y: p.y });
    return m;
  }, [cityPixels]);

  const barTotal = city.stages.reduce((sum, s) => sum + s.names.length, 0);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const card = cardRef.current;
    if (!root || !card) return;

    const measure = () => {
      const rootBox = root.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      const leaders = buildLeaders(
        [
          {
            name: city.name,
            side: "R",
            x: r.left - rootBox.left,
            y: r.top - rootBox.top,
            w: r.width,
            h: r.height,
          },
        ],
        pixelMap,
      );
      setLeader(leaders[0] || null);
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    ro.observe(card);
    return () => ro.disconnect();
  }, [pixelMap, city.name, city.total, hospitals]);

  return (
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-0 z-20"
      aria-label={`${city.name}客户阶段分布`}
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden
      >
        {leader ? (
          <g>
            <path
              d={leader.d}
              fill="none"
              stroke="#ffffff"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={leader.d}
              fill="none"
              stroke="#475569"
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}
      </svg>

      <div
        ref={cardRef}
        data-city-card={city.name}
        className="pointer-events-auto absolute bottom-3 right-3 top-3 flex w-[min(42%,380px)] flex-col overflow-hidden rounded-lg border bg-background/95 shadow-md ring-1 ring-black/5 backdrop-blur-sm"
      >
        <div className="shrink-0 border-b px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {city.name} · 客户阶段分布
            </h3>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              <b className="text-foreground">{city.total}</b> 家
            </span>
          </div>
          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
            {barTotal > 0
              ? city.stages
                  .filter((s) => s.names.length > 0)
                  .map((s) => (
                    <div
                      key={s.key}
                      className="h-full"
                      style={{
                        width: `${(s.names.length / barTotal) * 100}%`,
                        backgroundColor: s.color,
                      }}
                    />
                  ))
              : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-2">
          {city.total === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              暂无客户
            </div>
          ) : (
            city.stages
              .filter((s) => s.names.length > 0)
              .map((s) => (
                <div key={s.key} className="mb-3 last:mb-0">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <span
                      className="inline-block size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>{s.label}</span>
                    <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
                      {s.names.length} 家
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pl-3.5">
                    {s.names.map((n) => (
                      <div
                        key={`${s.key}-${n}`}
                        className="truncate text-[11px] leading-5 text-muted-foreground"
                        title={n}
                      >
                        {n}
                      </div>
                    ))}
                  </div>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}
