"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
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

type StageCustomer = {
  id: string;
  name: string;
};

type StageGroup = {
  key: string;
  label: string;
  color: string;
  /** Customers in this stage; id is used when opening hospital detail. */
  customers: StageCustomer[];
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

export function resolveCustomerStageKey(h: Hospital): string {
  const stage = (h.attributes?.customer_stage || "").trim();
  if (!stage) return "__unset__";
  if ((CUSTOMER_STAGE_OPTIONS as readonly string[]).includes(stage)) return stage;
  // Unknown values still show under 未填写-ish bucket to keep card compact.
  return "__unset__";
}

function stageKeyOf(h: Hospital): string {
  return resolveCustomerStageKey(h);
}

export function customerStageLabel(key: string): string {
  return STAGE_META.find((m) => m.key === key)?.label || key;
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
    const buckets = new Map<string, StageCustomer[]>();
    for (const meta of STAGE_META) buckets.set(meta.key, []);
    for (const h of items) {
      const key = stageKeyOf(h);
      const bucket = buckets.get(key) || buckets.get("__unset__")!;
      const display = customerDisplayName(h).trim();
      if (display) bucket.push({ id: h.id, name: display });
    }
    const stages = STAGE_META.map((meta) => ({
      key: meta.key,
      label: meta.label,
      color: meta.color,
      customers: buckets.get(meta.key) || [],
    }));
    return { name, total: items.length, stages };
  });
}

function buildOneCityCard(hospitals: Hospital[], cityName: string): CityCardModel {
  const name = normalizeCityName(cityName);
  const items = hospitals.filter((h) => normalizeCityName(h.city) === name);
  const buckets = new Map<string, StageCustomer[]>();
  for (const meta of STAGE_META) buckets.set(meta.key, []);
  for (const h of items) {
    const key = stageKeyOf(h);
    const bucket = buckets.get(key) || buckets.get("__unset__")!;
    const display = customerDisplayName(h).trim();
    if (display) bucket.push({ id: h.id, name: display });
  }
  const stages = STAGE_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    color: meta.color,
    customers: buckets.get(meta.key) || [],
  }));
  return { name: name || cityName, total: items.length, stages };
}

function MiniCard({ city }: { city: CityCardModel }) {

  const barTotal = city.stages.reduce((sum, s) => sum + s.customers.length, 0);
  const nonempty = city.stages.filter((s) => s.customers.length > 0);

  // Split stages into two columns by balancing line counts.
  const lineCount = (s: StageGroup) => {
    if (s.customers.length === 0) return 1;
    const shown = Math.min(s.customers.length, NAME_CAP);
    return 1 + shown + (s.customers.length > shown ? 1 : 0);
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
    const count = s.customers.length;
    const shown = s.customers.slice(0, NAME_CAP);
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
        {shown.map((c) => (
          <div
            key={`${s.key}-${c.id}`}
            className="truncate pl-3 text-[10px] leading-4 text-muted-foreground"
            title={c.name}
          >
            {c.name}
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
              .filter((s) => s.customers.length > 0)
              .map((s) => (
                <div
                  key={s.key}
                  className="h-full"
                  style={{
                    width: `${(s.customers.length / barTotal) * 100}%`,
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

const POPUP_EDGE_PX = 8;
const POPUP_GAP_PX = 40;

type PopupPos = { left: number; top: number; side: "L" | "R" };

function clampNum(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return Math.min(Math.max(v, lo), hi);
}

/** Place the popup beside the city; prefer the right side, fall back to the left. */
function computePopupPosition(
  city: { x: number; y: number } | null,
  cardW: number,
  cardH: number,
  panelW: number,
  panelH: number,
): PopupPos {
  const maxLeft = panelW - cardW - POPUP_EDGE_PX;
  const maxTop = panelH - cardH - POPUP_EDGE_PX;
  if (!city) {
    return {
      side: "R",
      left: clampNum(maxLeft, POPUP_EDGE_PX, maxLeft),
      top: clampNum((panelH - cardH) / 2, POPUP_EDGE_PX, maxTop),
    };
  }
  const rightLeft = city.x + POPUP_GAP_PX;
  const leftLeft = city.x - POPUP_GAP_PX - cardW;
  const rightFits = rightLeft <= maxLeft;
  const leftFits = leftLeft >= POPUP_EDGE_PX;

  let side: "L" | "R";
  let left: number;
  if (rightFits) {
    side = "R";
    left = rightLeft;
  } else if (leftFits) {
    side = "L";
    left = leftLeft;
  } else {
    // Neither side fully fits: use the side with more room and clamp.
    const roomRight = panelW - POPUP_EDGE_PX - rightLeft;
    const roomLeft = leftLeft + cardW - POPUP_EDGE_PX;
    side = roomRight >= roomLeft ? "R" : "L";
    left = side === "R" ? rightLeft : leftLeft;
  }
  return {
    left: clampNum(left, POPUP_EDGE_PX, maxLeft),
    top: clampNum(city.y - cardH / 2, POPUP_EDGE_PX, maxTop),
    side,
  };
}

export function SingleCityStageCardOverlay({
  cityName,
  hospitals,
  cityPixels,
  onClose,
  onCustomerClick,
  selectedStageKey = null,
  onSelectedStageChange,
}: {
  cityName: string;
  hospitals: Hospital[];
  cityPixels: CityPixel[];
  onClose: () => void;
  /** Open hospital detail for a customer listed in this card. */
  onCustomerClick?: (hospitalId: string) => void;
  /** Currently selected stage key for bar filter (`__unset__` = 未填写). */
  selectedStageKey?: string | null;
  onSelectedStageChange?: (stageKey: string | null) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [leader, setLeader] = useState<Leader | null>(null);
  const [pos, setPos] = useState<PopupPos | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoveredStageKey, setHoveredStageKey] = useState<string | null>(null);
  const segmentElsRef = useRef(new Map<string, HTMLButtonElement>());
  const tooltipRef = useRef<HTMLDivElement>(null);
  // Mirrors `pos` synchronously so pointer-move handlers and layout effects
  // never read a stale position from a pending render.
  const posRef = useRef<PopupPos | null>(null);
  const placedCityRef = useRef<string | null>(null);
  const placedWithPointRef = useRef(false);
  const userMovedRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
  } | null>(null);
  // Last measured panel size / city pixel, to detect resizes and map re-layouts
  // (e.g. the hospital list column is collapsed or expanded).
  const lastPanelSizeRef = useRef<{ w: number; h: number } | null>(null);
  const lastCityPointRef = useRef<{ x: number; y: number } | null>(null);

  const city = useMemo(
    () => buildOneCityCard(hospitals, cityName),
    [hospitals, cityName],
  );
  const cityPoint = useMemo(() => {
    const target = normalizeCityName(cityName);
    const p = cityPixels.find((c) => normalizeCityName(c.name) === target);
    return p ? { x: p.x, y: p.y } : null;
  }, [cityPixels, cityName]);
  const cityPointRef = useRef(cityPoint);
  cityPointRef.current = cityPoint;
  const pixelsReadyRef = useRef(cityPixels.length > 0);
  pixelsReadyRef.current = cityPixels.length > 0;

  const barTotal = city.stages.reduce((sum, s) => sum + s.customers.length, 0);
  const selectedStage = selectedStageKey
    ? city.stages.find((s) => s.key === selectedStageKey) || null
    : null;
  const hoveredStage = hoveredStageKey
    ? city.stages.find((s) => s.key === hoveredStageKey && s.customers.length > 0) ||
      null
    : null;

  // The stage tooltip is portaled to <body> so it is never clipped by the
  // card's `overflow-hidden` (or by the map panel ancestors) and never
  // distorted by the segment's hover transform. It is placed above the whole
  // card, centered on the hovered segment, and clamped to the viewport.
  // Position is written directly to the tooltip node so it can follow the
  // card while it is dragged without re-rendering.
  useLayoutEffect(() => {
    if (!hoveredStageKey) return;
    const update = () => {
      const tip = tooltipRef.current;
      const card = cardRef.current;
      const seg = segmentElsRef.current.get(hoveredStageKey);
      if (!tip || !card || !seg) return;
      const cardRect = card.getBoundingClientRect();
      const segRect = seg.getBoundingClientRect();
      const tipW = tip.offsetWidth;
      const tipH = tip.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const edge = 8;
      const gap = 8;
      const cx = segRect.left + segRect.width / 2;
      const left = clampNum(cx - tipW / 2, edge, Math.max(edge, vw - tipW - edge));
      let top = cardRect.top - gap - tipH;
      let placement: "above" | "below" = "above";
      if (top < edge) {
        top = cardRect.bottom + gap;
        placement = "below";
      }
      top = clampNum(top, edge, Math.max(edge, vh - tipH - edge));
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
      tip.style.visibility = "visible";
      tip.dataset.placement = placement;
    };
    update();
    const onScroll = () => update();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    // Follow the card while it is dragged / re-laid out, and any ancestor
    // animation, by tracking the card's on-screen rect each frame.
    let raf = 0;
    let last = "";
    const tick = () => {
      const card = cardRef.current;
      if (card) {
        const r = card.getBoundingClientRect();
        const key = `${r.left},${r.top},${r.width},${r.height}`;
        if (key !== last) {
          last = key;
          update();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [hoveredStageKey, pos]);

  useEffect(() => {
    // Changing city clears any stage selection from the previous city.
    onSelectedStageChange?.(null);
    setHoveredStageKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when city identity changes
  }, [cityName]);

  const handleClose = () => {
    onSelectedStageChange?.(null);
    setHoveredStageKey(null);
    onClose();
  };

  const toggleStage = (key: string) => {
    if (!onSelectedStageChange) return;
    onSelectedStageChange(selectedStageKey === key ? null : key);
  };

  useLayoutEffect(() => {
    const root = rootRef.current;
    const card = cardRef.current;
    if (!root || !card) return;

    const measure = () => {
      if (dragRef.current) return;
      const rootBox = root.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      const panelW = rootBox.width;
      const panelH = rootBox.height;
      const pt = cityPointRef.current;
      const cityKey = city.name;

      let next: PopupPos | null = posRef.current;
      const needsPlacement =
        placedCityRef.current !== cityKey ||
        !next ||
        (!placedWithPointRef.current && Boolean(pt) && !userMovedRef.current);
      if (placedCityRef.current !== cityKey) {
        userMovedRef.current = false;
      }
      const prevPanel = lastPanelSizeRef.current;
      const panelResized = Boolean(
        prevPanel &&
          (Math.abs(prevPanel.w - panelW) > 1 ||
            Math.abs(prevPanel.h - panelH) > 1),
      );
      const prevPt = lastCityPointRef.current;
      const cityMoved = Boolean(
        pt &&
          prevPt &&
          (Math.abs(prevPt.x - pt.x) > 1 || Math.abs(prevPt.y - pt.y) > 1),
      );
      // Unless the user dragged the popup, keep it beside its city when the
      // panel is resized or the map is re-laid out at a new size.
      const followCity =
        !userMovedRef.current && Boolean(pt) && (panelResized || cityMoved);
      if (needsPlacement || followCity) {
        // Wait for the city pixel so the popup opens next to the city.
        if (!pt && !pixelsReadyRef.current) return;
      }
      // Record sizes only once this pass is not bailing out, so a pending
      // resize is not forgotten.
      lastPanelSizeRef.current = { w: panelW, h: panelH };
      if (pt) lastCityPointRef.current = { x: pt.x, y: pt.y };
      if (needsPlacement || followCity) {
        next = computePopupPosition(pt, r.width, r.height, panelW, panelH);
        placedCityRef.current = cityKey;
        placedWithPointRef.current = Boolean(pt);
      }
      if (!next) return;
      next = {
        ...next,
        left: clampNum(next.left, POPUP_EDGE_PX, panelW - r.width - POPUP_EDGE_PX),
        top: clampNum(next.top, POPUP_EDGE_PX, panelH - r.height - POPUP_EDGE_PX),
      };
      if (
        !posRef.current ||
        posRef.current.left !== next.left ||
        posRef.current.top !== next.top ||
        posRef.current.side !== next.side
      ) {
        posRef.current = next;
        setPos(next);
      }

      if (!pt) {
        setLeader(null);
        return;
      }
      // Leader leaves the card edge that faces the city.
      const cardCx = next.left + r.width / 2;
      const side: "L" | "R" = cardCx < pt.x ? "L" : "R";
      const pixels = new Map([[city.name, pt]]);
      const leaders = buildLeaders(
        [
          {
            name: city.name,
            side,
            x: next.left,
            y: next.top,
            w: r.width,
            h: r.height,
          },
        ],
        pixels,
      );
      setLeader(leaders[0] || null);
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    ro.observe(card);
    return () => ro.disconnect();
  }, [cityPoint, city.name, pos, cityPixels.length]);

  const updateLeaderForDrag = (next: PopupPos) => {
    const root = rootRef.current;
    const card = cardRef.current;
    const pt = cityPointRef.current;
    if (!root || !card || !pt) {
      setLeader(null);
      return;
    }
    const side: "L" | "R" = next.left + card.offsetWidth / 2 < pt.x ? "L" : "R";
    const leaders = buildLeaders(
      [
        {
          name: city.name,
          side,
          x: next.left,
          y: next.top,
          w: card.offsetWidth,
          h: card.offsetHeight,
        },
      ],
      new Map([[city.name, pt]]),
    );
    setLeader(leaders[0] || null);
  };

  const onHeaderPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    const current = posRef.current;
    if (!current) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origLeft: current.left,
      origTop: current.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onHeaderPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const root = rootRef.current;
    const card = cardRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !root || !card) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 2) return;
    if (!drag.moved) {
      drag.moved = true;
      userMovedRef.current = true;
      setDragging(true);
    }
    const panelW = root.clientWidth;
    const panelH = root.clientHeight;
    const next: PopupPos = {
      left: clampNum(
        drag.origLeft + dx,
        POPUP_EDGE_PX,
        panelW - card.offsetWidth - POPUP_EDGE_PX,
      ),
      top: clampNum(
        drag.origTop + dy,
        POPUP_EDGE_PX,
        panelH - card.offsetHeight - POPUP_EDGE_PX,
      ),
      side: posRef.current?.side ?? "R",
    };
    posRef.current = next;
    setPos(next);
    updateLeaderForDrag(next);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // already released
    }
  };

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
        {leader && pos ? (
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
        data-single-city-popup="true"
        role="dialog"
        aria-label={`${city.name} · 客户阶段分布`}
        className="pointer-events-auto absolute flex max-h-[min(70%,480px)] w-[min(320px,calc(100%-16px))] flex-col overflow-hidden rounded-lg border bg-background/95 shadow-lg ring-1 ring-black/5 backdrop-blur-sm"
        style={{
          left: pos?.left ?? 0,
          top: pos?.top ?? 0,
          visibility: pos ? "visible" : "hidden",
        }}
      >
        <div
          className={cn(
            "shrink-0 cursor-grab touch-none select-none border-b px-3 py-2.5",
            dragging && "cursor-grabbing",
          )}
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="拖动标题栏可移动卡片"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
              {city.name} · 客户阶段分布
            </h3>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="text-xs tabular-nums text-muted-foreground">
                <b className="text-foreground">{city.total}</b> 家
              </span>
              <button
                type="button"
                aria-label="关闭卡片"
                title="关闭卡片"
                className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={handleClose}
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
          <div
            className="relative mt-3 mb-0.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex h-1.5 w-full items-end overflow-visible rounded-full bg-muted">
              {barTotal > 0
                ? city.stages
                    .filter((s) => s.customers.length > 0)
                    .map((s) => {
                      const pct = (s.customers.length / barTotal) * 100;
                      const isSelected = selectedStageKey === s.key;
                      const isHovered = hoveredStageKey === s.key;
                      const faded =
                        Boolean(selectedStageKey) && !isSelected;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          ref={(el) => {
                            if (el) segmentElsRef.current.set(s.key, el);
                            else segmentElsRef.current.delete(s.key);
                          }}
                          aria-label={`${s.label} ${s.customers.length} 家`}
                          aria-pressed={isSelected}
                          className={cn(
                            // The button is a slightly taller invisible hit
                            // area; the visible color is the inner <span>, so
                            // the hover motion never affects anything else.
                            "relative flex h-3.5 cursor-pointer items-end border-0 bg-transparent p-0 outline-none",
                            isHovered && "z-10",
                          )}
                          style={{ width: `${pct}%` }}
                          onMouseEnter={() => setHoveredStageKey(s.key)}
                          onMouseLeave={() =>
                            setHoveredStageKey((cur) =>
                              cur === s.key ? null : cur,
                            )
                          }
                          onFocus={() => setHoveredStageKey(s.key)}
                          onBlur={() =>
                            setHoveredStageKey((cur) =>
                              cur === s.key ? null : cur,
                            )
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStage(s.key);
                          }}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              // Hover thickens around the bar's vertical
                              // center (origin-center) with no upward lift, so
                              // clicking a segment never makes it jump up.
                              "block h-1.5 w-full origin-center rounded-sm transition-[transform,opacity,filter] duration-200 ease-out",
                              isHovered && "scale-y-[1.6] brightness-110",
                            )}
                            style={{
                              backgroundColor: s.color,
                              opacity: faded ? 0.35 : 1,
                            }}
                          />
                        </button>
                      );
                    })
                : null}
            </div>
            {selectedStage ? (
              <div className="mt-2 flex items-center">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-[#c4161c]/30 bg-[#c4161c]/10 px-2 py-0.5 text-[10px] font-medium text-[#c4161c]"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectedStageChange?.(null);
                  }}
                  title="清除阶段筛选"
                >
                  已选：{selectedStage.label} · {selectedStage.customers.length}{" "}
                  家
                  <X className="size-3" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-2">
          {city.total === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              暂无客户
            </div>
          ) : (
            city.stages
              .filter((s) => s.customers.length > 0)
              .map((s) => {
                const stageSelected = selectedStageKey === s.key;
                return (
                  <div key={s.key} className="mb-3 last:mb-0">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <span
                        className="inline-block size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                      <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
                        {s.customers.length} 家
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pl-3.5">
                      {s.customers.map((c) => (
                        <button
                          key={`${s.key}-${c.id}`}
                          type="button"
                          className={cn(
                            "truncate rounded-sm px-0.5 text-left text-[11px] leading-5 transition-colors",
                            stageSelected
                              ? "bg-[#c4161c]/10 font-medium text-[#c4161c]"
                              : "text-muted-foreground",
                            onCustomerClick &&
                              "cursor-pointer hover:underline",
                            onCustomerClick &&
                              !stageSelected &&
                              "hover:text-foreground",
                          )}
                          title={c.name}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCustomerClick?.(c.id);
                          }}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
          )}
        </div>
      </div>

      {hoveredStage && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={tooltipRef}
              role="tooltip"
              data-stage-bar-tooltip="true"
              className="pointer-events-none fixed left-0 top-0 z-[80] flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[10px] font-medium text-white shadow-md"
              style={{ visibility: "hidden" }}
            >
              <span
                className="inline-block size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: hoveredStage.color }}
              />
              <span>{hoveredStage.label}</span>
              <span className="tabular-nums opacity-90">
                {hoveredStage.customers.length} 家
              </span>
              <span className="tabular-nums opacity-80">
                ·{" "}
                {Math.round(
                  barTotal > 0
                    ? (hoveredStage.customers.length / barTotal) * 100
                    : 0,
                )}
                %
              </span>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
