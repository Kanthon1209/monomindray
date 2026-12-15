"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import type { EChartsType } from "echarts/core";
import { BarChart, MapChart } from "echarts/charts";
import {
  LegendComponent,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
  GeoComponent,
  TitleComponent,
} from "echarts/components";
import { UniversalTransition } from "echarts/features";
import { FileDown, X, ChartBar, Map as MapIcon } from "lucide-react";
import { useShowUnsetStageCustomers } from "@/lib/display-prefs";
import { CanvasRenderer, SVGRenderer } from "echarts/renderers";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  ANHUI_CITY_NAMES,
  CUSTOMER_STAGE_META,
  SingleCityStageCardOverlay,
  resolveCustomerStageKey,
  type CityPixel,
} from "./CityStageCardsOverlay";
import type { Hospital, ProvinceData } from "@/lib/types";
import {
  copyPngDataUrlToClipboard,
  dataUrlToBlob,
  downloadAnalysisReportPdf,
  downloadBlob,
  downloadMapPdfFromDataUrl,
  downloadText,
  stampFilename,
  type AnalysisReportInput,
} from "@/lib/map-export";

echarts.use([
  MapChart,
  BarChart,
  LegendComponent,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
  GeoComponent,
  TitleComponent,
  UniversalTransition,
  CanvasRenderer,
  SVGRenderer,
]);

export type { AnalysisReportInput };

interface AnhuiMapProps {
  data: ProvinceData[];
  onCityClick?: (cityName?: string, stage?: string | null) => void;
  cityRevision?: number;
  packageName?: string;
  onClearPackage?: () => void;
  selectedCity?: string;
  /** VisualMap / area palette; defaults to red. When a 套餐 is selected, pass its theme. */
  themeColors?: string[];
  /** Emphasis / selected city fill; derived from theme if omitted. */
  accentColor?: string;
  /** Snapshot for「导出分析报告」; uses the same filtered dashboard data. */
  analysisReport?: AnalysisReportInput | null;
  /**
   * Hospitals already filtered the same way as the map choropleth
   * (region / package / model / level / device company). Used by
   * city stage cards (all-city overlay and single-city click card)
   * so totals match map city counts.
   */
  stageCardHospitals?: Hospital[];
  /** Open hospital detail when a customer name is clicked in the single-city stage card. */
  onStageCardCustomerClick?: (hospitalId: string) => void;
  /** Selected customer stage key for the single-city card bar filter. */
  selectedStageKey?: string | null;
  onSelectedStageChange?: (stageKey: string | null) => void;
}

const ANHUI_MAP_LOCAL = "/anhui.json";
const ANHUI_MAP_REMOTE =
  "https://geo.datav.aliyun.com/areas_v3/bound/340000_full.json";

let mapRegistered = false;
/** City names from the registered Anhui GeoJSON, so every city block gets a label count. */
let mapCityNames: string[] = [];
/** [lng, lat] centroids for leader-line targets. */
let mapCityCentroids: Record<string, [number, number]> = {};

function collectCityNames(geoJson: unknown): string[] {
  const features = (geoJson as {
    features?: Array<{
      properties?: {
        name?: unknown;
        centroid?: unknown;
        center?: unknown;
      };
    }>;
  })?.features;
  if (!Array.isArray(features)) return [];
  const names: string[] = [];
  const centroids: Record<string, [number, number]> = {};
  for (const feature of features) {
    const raw = feature?.properties?.name;
    if (typeof raw !== "string") continue;
    const name = normalizeCityName(raw);
    if (!name) continue;
    if (!names.includes(name)) names.push(name);
    const c =
      feature?.properties?.centroid ?? feature?.properties?.center;
    if (
      Array.isArray(c) &&
      c.length >= 2 &&
      typeof c[0] === "number" &&
      typeof c[1] === "number"
    ) {
      centroids[name] = [c[0], c[1]];
    }
  }
  mapCityCentroids = centroids;
  return names;
}

function stageKeyFromSeriesName(seriesName?: string): string | null {
  if (!seriesName || seriesName === "客户总数" || seriesName === "化免客户分布") return null;
  return CUSTOMER_STAGE_META.find((meta) => meta.label === seriesName)?.key ?? null;
}

function brightenColor(color: string, factor = 1.1): string {
  const hex = color.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return color;
  const channels = [0, 2, 4].map((index) =>
    Math.min(255, Math.round(parseInt(hex.slice(index, index + 2), 16) * factor)),
  );
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

type BarRect = {
  type?: string;
  z2: number;
  shape: { y: number; height: number };
  parent?: BarRect | null;
  setShape: (shape: { y: number; height: number }) => void;
  dirty: () => void;
};

function asBarRect(target: unknown): BarRect | null {
  let el = target as BarRect | null | undefined;
  for (let depth = 0; depth < 4 && el; depth += 1) {
    if (el.type === "rect" && el.shape && el.shape.height > 0) return el;
    el = el.parent;
  }
  return null;
}

function normalizeCityName(name: string): string {
  const n = name.trim();
  if (!n) return "";
  return n.endsWith("市") ? n : `${n}市`;
}

const DEFAULT_THEME = [
  "#fceeed",
  "#fbd5cc",
  "#f8b4a8",
  "#f58a7a",
  "#e95751",
  "#cb2834",
  "#971d33",
];

type LabelParams = { name: string; value?: number | string | null };

function cityCountLabel(params: LabelParams, selectedCity = ""): string {
  const raw = typeof params.value === "number" ? params.value : Number(params.value);
  const count = Number.isFinite(raw) ? raw : 0;
  const isSelected =
    Boolean(selectedCity) && normalizeCityName(params.name) === selectedCity;
  const nameTag = isSelected ? "selectedName" : "name";
  const countTag = isSelected ? "selectedCount" : "count";
  return `{${nameTag}|${params.name}}\n{${countTag}|${count}}`;
}

const CITY_NAME_STYLE = {
  fontSize: 12,
  fontWeight: 700,
  lineHeight: 15,
  textBorderWidth: 2.5,
} as const;

const CITY_COUNT_STYLE = {
  fontSize: 12,
  fontWeight: 800,
  lineHeight: 15,
  padding: [0, 5, 0, 5] as [number, number, number, number],
  borderRadius: 7,
  borderWidth: 1,
} as const;

const CITY_LABEL_RICH = {
  name: {
    ...CITY_NAME_STYLE,
    color: "#0f172a",
    textBorderColor: "#ffffff",
  },
  count: {
    ...CITY_COUNT_STYLE,
    color: "#7f1d1d",
    backgroundColor: "rgba(255,255,255,0.92)",
    borderColor: "rgba(127,29,29,0.3)",
  },
  // Selected city: white name with a dark outline (same as the previous
  // selected-label style) and an amber-outlined count pill.
  selectedName: {
    ...CITY_NAME_STYLE,
    color: "#ffffff",
    textBorderColor: "#7f1d1d",
    textBorderWidth: 2,
  },
  selectedCount: {
    ...CITY_COUNT_STYLE,
    color: "#7f1d1d",
    backgroundColor: "#ffffff",
    borderColor: "#f59e0b",
  },
};

function mapImageDataUrl(
  chart: EChartsType,
  type: "png" | "jpeg",
): string {
  return chart.getDataURL({
    type,
    pixelRatio: Math.min(2, window.devicePixelRatio || 1),
    backgroundColor: "#ffffff",
  });
}

async function exportChartAsSvg(chart: EChartsType): Promise<void> {
  const width = Math.max(1, Math.floor(chart.getWidth()));
  const height = Math.max(1, Math.floor(chart.getHeight()));
  const option = chart.getOption();

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;pointer-events:none;opacity:0;`;
  document.body.appendChild(host);

  const svgChart = echarts.init(host, undefined, {
    renderer: "svg",
    width,
    height,
  });

  try {
    svgChart.setOption(option as Parameters<EChartsType["setOption"]>[0]);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    const svgRoot = host.querySelector("svg");
    if (!svgRoot) {
      throw new Error("未能生成 SVG");
    }
    const clone = svgRoot.cloneNode(true) as SVGElement;
    if (!clone.getAttribute("xmlns")) {
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    }
    if (!clone.getAttribute("xmlns:xlink")) {
      clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
    downloadText(
      xml,
      stampFilename("安徽地图", "svg"),
      "image/svg+xml;charset=utf-8",
    );
  } finally {
    svgChart.dispose();
    host.remove();
  }
}

export function AnhuiMap({
  data,
  onCityClick,
  cityRevision,
  packageName,
  onClearPackage,
  selectedCity,
  themeColors,
  accentColor,
  analysisReport,
  stageCardHospitals,
  onStageCardCustomerClick,
  selectedStageKey = null,
  onSelectedStageChange,
}: AnhuiMapProps) {
  const palette = themeColors && themeColors.length >= 2 ? themeColors : DEFAULT_THEME;
  const selectedFill = accentColor || palette[palette.length - 1];
  const emphasisFill = palette[Math.min(3, palette.length - 1)];
  const chartRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<EChartsType | null>(null);
  const onCityClickRef = useRef(onCityClick);
  onCityClickRef.current = onCityClick;
  const analysisReportRef = useRef(analysisReport);
  analysisReportRef.current = analysisReport;
  const activeRef = useRef(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const selectedCityRef = useRef(selectedCity);
  selectedCityRef.current = selectedCity;
  const [cityPixels, setCityPixels] = useState<CityPixel[]>([]);
  // City cards stay open until each one is closed. Opening another city adds a card.
  const [openCityCards, setOpenCityCards] = useState<string[]>([]);
  const openCityCardsRef = useRef(openCityCards);
  openCityCardsRef.current = openCityCards;
  const [frontCity, setFrontCity] = useState<string | null>(null);
  const [cardLayout, setCardLayout] = useState<"beside" | "ring">("beside");
  useEffect(() => {
    setOpenCityCards([]);
    setFrontCity(null);
    setCardLayout("beside");
  }, [cityRevision]);
  const [chartShape, setChartShape] = useState<"map" | "bar">("map");
  const [colorsReady, setColorsReady] = useState(false);
  const barStageKey = chartShape === "bar" ? selectedStageKey : null;
  const chartShapeRef = useRef(chartShape);
  chartShapeRef.current = chartShape;
  const barCardCity = chartShape === "bar" ? (openCityCards[0] ?? "") : "";
  const includeUnset = useShowUnsetStageCustomers();
  const barStageKeyRef = useRef(barStageKey);
  barStageKeyRef.current = barStageKey;

  const showFeedback = useCallback((message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (chartShape !== "bar") {
      setColorsReady(false);
      return;
    }
    const id = window.setTimeout(() => setColorsReady(true), 1050);
    return () => window.clearTimeout(id);
  }, [chartShape]);

  useEffect(() => {
    if (!chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;

    const openBarCity = (city: string, stageKey: string | null) => {
      const current = openCityCardsRef.current;
      const showing = current.length === 1 && normalizeCityName(current[0]) === city;
      if (!showing) {
        setOpenCityCards([city]);
        setFrontCity(city);
      }
      const sameCity = selectedCityRef.current === city;
      const next = sameCity && barStageKeyRef.current === stageKey ? null : stageKey;
      onCityClickRef.current?.(city, next);
    };
    const clickHandler = (params: {
      name?: string;
      seriesName?: string;
      componentType?: string;
      value?: unknown;
    }) => {
      if (chartShapeRef.current === "bar") return;
      const name = normalizeCityName(params.name || "");
      if (!name) return;
      const alreadyOpen = openCityCardsRef.current.some((city) => normalizeCityName(city) === name);
      if (!alreadyOpen) {
        setOpenCityCards((prev) =>
          prev.some((city) => normalizeCityName(city) === name) ? prev : [...prev, name],
        );
        setFrontCity(name);
      }
      const selected = normalizeCityName(selectedCityRef.current || "");
      // Reopening a closed card for the city that is already selected should
      // not clear that selection.
      if (selected && selected === name && !alreadyOpen) return;
      onCityClickRef.current?.(selected === name ? undefined : name);
    };
    chart.on("click", clickHandler);
    const zrClick = (event: { offsetX: number; offsetY: number }) => {
      if (chartShapeRef.current !== "bar") return;
      const point: [number, number] = [event.offsetX, event.offsetY];
      const coord = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, point);
      if (!Array.isArray(coord)) return;
      const option = chart.getOption() as {
        yAxis?: Array<{ data?: string[] }>;
        series?: Array<{
          id?: string;
          name?: string;
          data?: Array<{ value?: number } | number>;
        }>;
      };
      const cities = option.yAxis?.[0]?.data ?? [];
      const rawY = coord[1];
      const city =
        typeof rawY === "string"
          ? normalizeCityName(rawY)
          : (() => {
              const yIndex = Math.round(Number(rawY));
              if (!Number.isFinite(yIndex) || yIndex < 0 || yIndex >= cities.length) return "";
              return normalizeCityName(String(cities[yIndex] ?? ""));
            })();
      if (!city) return;
      const yIndex = cities.findIndex((name) => normalizeCityName(String(name)) === city);
      const rawX = Number(coord[0]);
      let stageKey: string | null = null;
      if (yIndex >= 0 && Number.isFinite(rawX) && rawX > 0) {
        let cursor = 0;
        for (const series of option.series ?? []) {
          if (!series.id || series.id === "city-customers") continue;
          const datum = series.data?.[yIndex] as { value?: number } | number | undefined;
          const value = typeof datum === "number" ? datum : Number(datum?.value ?? 0);
          const width = Number.isFinite(value) ? value : 0;
          if (width > 0 && rawX >= cursor && rawX < cursor + width) {
            stageKey = stageKeyFromSeriesName(series.name);
            break;
          }
          cursor += width;
        }
      }
      openBarCity(city, stageKey);
    };
    chart.getZr().on("click", zrClick);
    const hoverBases = new Map<BarRect, { y: number; height: number; z2: number }>();
    const hoverFrames = new Map<BarRect, number>();
    let hoveredRect: BarRect | null = null;
    let leaveTimer = 0;
    const paintScale = (el: BarRect, scale: number) => {
      const base = hoverBases.get(el);
      if (!base || !(el.shape.height > 0)) return;
      const height = base.height * scale;
      el.z2 = scale > 1.01 ? base.z2 + 8 : base.z2;
      el.setShape({ y: base.y - (height - base.height) / 2, height });
      el.dirty();
    };
    const animateScale = (el: BarRect, to: number, done?: () => void) => {
      const prev = hoverFrames.get(el);
      if (prev) cancelAnimationFrame(prev);
      const base = hoverBases.get(el);
      if (!base) return;
      const from = base.height > 0 ? el.shape.height / base.height : 1;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 200);
        const ease = 1 - (1 - t) ** 3;
        paintScale(el, from + (to - from) * ease);
        if (t < 1) hoverFrames.set(el, requestAnimationFrame(step));
        else {
          hoverFrames.delete(el);
          done?.();
        }
      };
      hoverFrames.set(el, requestAnimationFrame(step));
    };
    const releaseRect = (el: BarRect) => {
      animateScale(el, 1, () => {
        hoverBases.delete(el);
      });
    };
    const onBarHover = (params: {
      componentType?: string;
      seriesId?: string;
      seriesName?: string;
      event?: { target?: unknown };
    }) => {
      if (chartShapeRef.current !== "bar") return;
      if (params.componentType !== "series") return;
      if (params.seriesId === "city-customers" || params.seriesName === "客户总数") return;
      const el = asBarRect(params.event?.target);
      if (!el) return;
      if (leaveTimer) window.clearTimeout(leaveTimer);
      if (el === hoveredRect) return;
      if (hoveredRect) releaseRect(hoveredRect);
      hoveredRect = el;
      if (!hoverBases.has(el)) {
        hoverBases.set(el, { y: el.shape.y, height: el.shape.height, z2: el.z2 || 0 });
      }
      animateScale(el, 1.6);
    };
    const onBarLeave = (params: { event?: { target?: unknown } }) => {
      const el = asBarRect(params.event?.target);
      if (!el || el !== hoveredRect) return;
      if (leaveTimer) window.clearTimeout(leaveTimer);
      leaveTimer = window.setTimeout(() => {
        if (hoveredRect === el) {
          releaseRect(el);
          hoveredRect = null;
        }
      }, 40);
    };
    chart.on("mouseover", onBarHover);
    chart.on("mouseout", onBarLeave);

    return () => {
      chart.off("click", clickHandler);
      chart.off("mouseover", onBarHover);
      chart.off("mouseout", onBarLeave);
      chart.getZr().off("click", zrClick);
      if (leaveTimer) window.clearTimeout(leaveTimer);
      for (const frame of hoverFrames.values()) cancelAnimationFrame(frame);
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartInstanceRef.current) return;
    const chart = chartInstanceRef.current;

    const renderOption = () => {
      const max = Math.max(...data.map((d) => d.value), 1);
      const selected = normalizeCityName(selectedCity || "");

      // Seed every city in the map with 0, then overlay the filtered counts.
      const valueByCity = new Map<string, number>();
      for (const name of mapCityNames) {
        valueByCity.set(name, 0);
      }
      for (const item of data) {
        const name = normalizeCityName(item.name);
        if (!name) continue;
        const value = Number(item.value);
        valueByCity.set(name, Number.isFinite(value) ? value : 0);
      }

      const rows = Array.from(valueByCity.entries()).map(([name, value]) => ({
        name,
        value,
        groupId: name,
      }));
      const tooltip = {
        trigger: "item" as const,
        confine: true,
        extraCssText: "z-index: 5;",
        formatter: (params: { name: string; value?: number }) => {
          const val = params.value ?? 0;
          return `${params.name}<br/>档案客户：${Number.isFinite(val) ? val : 0}`;
        },
      };
      const visualMap = {
        min: 0,
        max,
        inRange: { color: palette },
        text: ["多", "少"],
        calculable: true,
        textStyle: { fontSize: 12, fontWeight: 600, color: "#0f172a" },
        seriesIndex: 0,
      };
      if (chartShape === "bar") {
        const filledMeta = CUSTOMER_STAGE_META.filter((meta) => meta.key !== "__unset__");
        const unsetMeta = CUSTOMER_STAGE_META.find((meta) => meta.key === "__unset__");
        const unsetColor = unsetMeta?.color ?? "#d2d4d9";
        const counts = new Map<string, Map<string, number>>();
        for (const row of rows) {
          const bucket = new Map<string, number>();
          for (const meta of CUSTOMER_STAGE_META) bucket.set(meta.key, 0);
          counts.set(row.name, bucket);
        }
        for (const hospital of stageCardHospitals ?? []) {
          const city = normalizeCityName(hospital.city);
          const bucket = counts.get(city);
          if (!bucket) continue;
          const key = resolveCustomerStageKey(hospital);
          bucket.set(key, (bucket.get(key) || 0) + 1);
        }
        const stageTotal = (name: string) =>
          [...(counts.get(name)?.values() ?? [])].reduce((sum, n) => sum + n, 0);
        const filledTotal = (name: string) =>
          filledMeta.reduce((sum, meta) => sum + (counts.get(name)?.get(meta.key) || 0), 0);
        const barTotal = (name: string) => {
          if (!includeUnset) return filledTotal(name);
          const counted = stageTotal(name);
          if (counted > 0) return counted;
          return rows.find((row) => row.name === name)?.value ?? 0;
        };
        const cityNames = [...rows]
          .sort((a, b) => barTotal(b.name) - barTotal(a.name) || a.name.localeCompare(b.name, "zh"))
          .map((row) => row.name);
        const graySeries = {
          id: "city-customers",
          name: "客户总数",
          type: "bar" as const,
          universalTransition: true,
          barWidth: 18,
          z: 1,
          silent: colorsReady,
          tooltip: { show: false },
          itemStyle: { color: unsetColor },
          data: cityNames.map((name) => ({
            name,
            value: barTotal(name),
            groupId: name,
          })),
          label: {
            show: true,
            position: "right" as const,
            color: "#0f172a",
            formatter: (params: { name: string }) => String(barTotal(params.name)),
          },
        };
        const segmentPixelWidth = (value: number) => {
          try {
            const zero = chart.convertToPixel({ xAxisId: "customers-x" }, 0);
            const end = chart.convertToPixel({ xAxisId: "customers-x" }, value);
            if (typeof zero !== "number" || typeof end !== "number") return null;
            return Math.abs(end - zero);
          } catch {
            return null;
          }
        };
        const segmentLabel = (darkText: boolean) => ({
          show: true,
          position: "inside" as const,
          color: darkText ? "#0f172a" : "#ffffff",
          fontSize: 11,
          fontWeight: 600,
          formatter: (params: { value?: number }) => {
            const value = Number(params.value) || 0;
            if (!value) return "";
            const text = String(value);
            const width = segmentPixelWidth(value);
            // Hide when the block cannot hold the digits, so neighbors do not collide.
            if (width == null || width < text.length * 8 + 12) return "";
            return text;
          },
        });
        const segmentEmphasis = (color: string) => ({
          focus: "none" as const,
          itemStyle: {
            color: brightenColor(color),
          },
        });
        const barCity = normalizeCityName(barCardCity);
        const segmentStyle = (name: string, key: string) =>
          barStageKey === key && barCity === name
            ? { borderColor: "#0f172a", borderWidth: 2 }
            : undefined;
        const colorSeries = filledMeta.map((meta, index) => ({
          id: `city-stage-${meta.key}`,
          name: meta.label,
          type: "bar" as const,
          stack: "filled",
          barWidth: 18,
          barGap: index === 0 ? "-100%" : undefined,
          z: 2,
          universalTransition: false,
          animationDuration: colorsReady ? 800 : 0,
          animationDurationUpdate: 800,
          animationEasing: "cubicOut" as const,
          itemStyle: { color: meta.color },
          emphasis: segmentEmphasis(meta.color),
          data: cityNames.map((name) => ({
            name,
            value: colorsReady ? counts.get(name)?.get(meta.key) || 0 : 0,
            itemStyle: segmentStyle(name, meta.key),
          })),
          label: segmentLabel(meta.key === "覆盖满足"),
        }));
        const unsetCount = (name: string) => {
          const counted = stageTotal(name);
          if (counted <= 0) return barTotal(name);
          return counts.get(name)?.get("__unset__") || 0;
        };
        const unsetSeries = {
          id: "city-stage-unset",
          name: "未填写",
          type: "bar" as const,
          stack: "filled",
          barWidth: 18,
          z: 2,
          universalTransition: false,
          animationDuration: colorsReady ? 800 : 0,
          animationDurationUpdate: 800,
          animationEasing: "cubicOut" as const,
          itemStyle: { color: unsetColor },
          emphasis: segmentEmphasis(unsetColor),
          data: cityNames.map((name) => ({
            name,
            value: colorsReady ? unsetCount(name) : 0,
            itemStyle: segmentStyle(name, "__unset__"),
          })),
          label: segmentLabel(true),
        };
        chart.setOption(
          {
            animationDurationUpdate: 1000,
            tooltip: {
              show: !barCardCity,
              trigger: "axis",
              axisPointer: { type: "shadow", z: 0 },
              formatter: (params: Array<{ seriesName: string; value: number; axisValue: string }>) => {
                const list = Array.isArray(params) ? params : [];
                const title = list[0]?.axisValue ?? "";
                const total = barTotal(title);
                const filled = list
                  .filter(
                    (item) =>
                      item.seriesName !== "客户总数" && item.seriesName !== "未填写" && item.value > 0,
                  )
                  .map((item) => `${item.seriesName}　${item.value}`);
                const filledSum = list
                  .filter((item) => item.seriesName !== "客户总数" && item.seriesName !== "未填写")
                  .reduce((sum, item) => sum + (Number(item.value) || 0), 0);
                const lines = [`${title}　${total} 家`, ...filled];
                if (includeUnset) lines.push(`未填写　${Math.max(0, total - filledSum)}`);
                return lines.join("<br/>");
              },
            },
            legend: {
              top: 9,
              left: "center",
              icon: "circle",
              itemGap: 8,
              selectedMode: false,
              itemWidth: 10,
              itemHeight: 10,
              textStyle: { fontSize: 12, color: "#0f172a" },
              data: [...filledMeta.map((meta) => meta.label), ...(includeUnset ? ["未填写"] : [])],
            },
            grid: { left: 70, right: 46, top: 54, bottom: 38 },
            xAxis: {
              id: "customers-x",
              type: "value",
              splitLine: { lineStyle: { color: "#e2e8f0" } },
            },
            yAxis: {
              id: "customers-y",
              type: "category",
              inverse: true,
              data: cityNames,
              axisLabel: { interval: 0, fontSize: 12, color: "#0f172a" },
              axisPointer: { triggerEmphasis: false },
              triggerEvent: true,
            },
            series: [graySeries, ...colorSeries, ...(includeUnset ? [unsetSeries] : [])],
          },
          { notMerge: !colorsReady, replaceMerge: ["series"] },
        );
        return;
      }
      chart.setOption(
        {
          animationDurationUpdate: 1000,
          tooltip,
          visualMap: {
            ...visualMap,
            left: "right",
            top: "bottom",
            orient: "vertical",
          },
          series: [
            {
              id: "city-customers",
              name: "化免客户分布",
              type: "map",
              map: "anhui",
              roam: false,
              layoutCenter: ["50%", "52%"],
              layoutSize: "94%",
              itemStyle: {
                borderColor: "#fff",
                borderWidth: 1.4,
                shadowBlur: 6,
                shadowColor: "rgba(70, 33, 41, .12)",
              },
              universalTransition: true,
              label: {
                show: true,
                formatter: (params: LabelParams) => cityCountLabel(params, selected),
                rich: CITY_LABEL_RICH,
              },
              emphasis: {
                label: { show: true },
                itemStyle: { areaColor: emphasisFill },
              },
              data: rows.map((row) => ({
                name: row.name,
                value: row.value,
                groupId: row.groupId,
                itemStyle:
                  selected && selected === row.name
                    ? {
                        areaColor: selectedFill,
                        borderColor: "#f59e0b",
                        borderWidth: 2,
                      }
                    : undefined,
              })),
            },
          ],
        },
        true,
      );
    };

    if (mapRegistered) {
      renderOption();
      return;
    }

    const loadMap = async (url: string): Promise<unknown> => {
      const res = await fetch(url);
      const text = await res.text();
      if (text.trim().startsWith("<")) {
        throw new Error(`返回内容非 JSON: ${url}`);
      }
      return JSON.parse(text);
    };

    let disposed = false;
    loadMap(ANHUI_MAP_LOCAL)
      .catch(() => {
        console.warn("本地安徽地图加载失败，尝试远程数据源...");
        return loadMap(ANHUI_MAP_REMOTE);
      })
      .then((geoJson) => {
        if (disposed) return;
        echarts.registerMap("anhui", geoJson as Parameters<typeof echarts.registerMap>[1]);
        mapCityNames = collectCityNames(geoJson);
        mapRegistered = true;
        renderOption();
      })
      .catch((err) => {
        if (!disposed) console.error("加载安徽地图失败:", err);
      });
    return () => {
      disposed = true;
    };
  }, [
    data,
    selectedCity,
    palette,
    selectedFill,
    emphasisFill,
    chartShape,
    colorsReady,
    barStageKey,
    barCardCity,
    includeUnset,
    stageCardHospitals,
  ]);

  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;

    const handleResize = () => {
      chartInstanceRef.current?.resize();
    };
    window.addEventListener("resize", handleResize);

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        if (el.offsetWidth > 0 && el.offsetHeight > 0) {
          chartInstanceRef.current?.resize();
        }
      });
    });
    resizeObserver.observe(el);

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
    };
  }, []);

  const refreshCityPixels = useCallback(() => {
    const chart = chartInstanceRef.current;
    if (!chart || !mapRegistered) {
      setCityPixels([]);
      return;
    }
    const next: CityPixel[] = [];
    for (const name of mapCityNames) {
      const lnglat = mapCityCentroids[name];
      let pt: unknown;
      try {
        if (lnglat) {
          pt = chart.convertToPixel({ seriesIndex: 0 }, lnglat);
        } else {
          pt = chart.convertToPixel({ seriesIndex: 0 }, name);
        }
      } catch {
        pt = null;
      }
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === "number" &&
        typeof pt[1] === "number" &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        next.push({ name, x: pt[0], y: pt[1] });
      }
    }
    setCityPixels(next);
  }, []);

  const openCityKey = openCityCards.join("\n");

  useEffect(() => {
    if (!openCityKey) {
      setCityPixels([]);
      return;
    }
    // Wait a frame so layoutSize/visualMap changes apply before measuring.
    const id = window.requestAnimationFrame(() => {
      chartInstanceRef.current?.resize();
      refreshCityPixels();
      window.setTimeout(() => refreshCityPixels(), 80);
    });
    const el = chartRef.current;
    const ro = el
      ? new ResizeObserver(() => {
          requestAnimationFrame(() => {
            // Resize the chart first so convertToPixel uses the new size
            // (e.g. when the hospital list column is collapsed or expanded).
            chartInstanceRef.current?.resize();
            refreshCityPixels();
          });
        })
      : null;
    if (el && ro) ro.observe(el);
    return () => {
      window.cancelAnimationFrame(id);
      ro?.disconnect();
    };
  }, [openCityKey, data, selectedCity, refreshCityPixels]);

  const requireChart = useCallback((): EChartsType => {
    const chart = chartInstanceRef.current;
    if (!chart) throw new Error("地图尚未就绪");
    return chart;
  }, []);

  const handleDownloadPng = useCallback(() => {
    try {
      const dataUrl = mapImageDataUrl(requireChart(), "png");
      downloadBlob(dataUrlToBlob(dataUrl), stampFilename("安徽地图", "png"));
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : "PNG 导出失败");
    }
  }, [requireChart, showFeedback]);

  const handleDownloadJpg = useCallback(() => {
    try {
      const dataUrl = mapImageDataUrl(requireChart(), "jpeg");
      downloadBlob(dataUrlToBlob(dataUrl), stampFilename("安徽地图", "jpg"));
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : "JPG 导出失败");
    }
  }, [requireChart, showFeedback]);

  const handleDownloadSvg = useCallback(() => {
    void (async () => {
      try {
        await exportChartAsSvg(requireChart());
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : "SVG 导出失败");
      }
    })();
  }, [requireChart, showFeedback]);

  const handleDownloadPdf = useCallback(() => {
    void (async () => {
      try {
        const dataUrl = mapImageDataUrl(requireChart(), "png");
        await downloadMapPdfFromDataUrl(dataUrl, stampFilename("安徽地图", "pdf"));
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : "PDF 导出失败");
      }
    })();
  }, [requireChart, showFeedback]);

  const handleCopyClipboard = useCallback(() => {
    void (async () => {
      try {
        const dataUrl = mapImageDataUrl(requireChart(), "png");
        await copyPngDataUrlToClipboard(dataUrl);
        showFeedback("已复制地图到剪切板");
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : "复制到剪切板失败");
      }
    })();
  }, [requireChart, showFeedback]);

  const [exporting, setExporting] = useState(false);
  const handleExportAnalysisReport = useCallback(() => {
    if (exporting) return;
    setExporting(true);
    void (async () => {
      try {
        const report = analysisReportRef.current;
        if (!report) throw new Error("暂无分析数据可导出");
        await downloadAnalysisReportPdf(report, stampFilename("分析报告", "pdf"));
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : "分析报告导出失败");
      } finally {
        setExporting(false);
      }
    })();
  }, [showFeedback, exporting]);

  // Shortcuts only while the map panel is hovered or focused (avoid stealing browser globals).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      const key = event.key.toLowerCase();
      const shift = event.shiftKey;

      if (shift && key === "s") {
        event.preventDefault();
        handleDownloadSvg();
        return;
      }
      if (shift && key === "p") {
        event.preventDefault();
        handleDownloadPng();
        return;
      }
      if (shift && key === "d") {
        event.preventDefault();
        handleDownloadPdf();
        return;
      }
      if (shift && key === "j") {
        event.preventDefault();
        handleDownloadJpg();
        return;
      }
      if (!shift && key === "c") {
        const selection = window.getSelection();
        if (selection && selection.toString().length > 0) return;
        event.preventDefault();
        handleCopyClipboard();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCopyClipboard, handleDownloadJpg, handleDownloadPdf, handleDownloadPng, handleDownloadSvg]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5">
        <h2 className="text-sm font-semibold">城市分布</h2>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-muted p-0.5">
            {(["map", "bar"] as const).map((shape) => (
              <button
                key={shape}
                type="button"
                aria-pressed={chartShape === shape}
                className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-sm"
                onClick={() => {
                  if (shape === chartShape) return;
                  setChartShape(shape);
                  setOpenCityCards([]);
                  setFrontCity(null);
                  onSelectedStageChange?.(null);
                }}
              >
                {shape === "map" ? (
                  <>
                    <MapIcon size={14} />
                    地图
                  </>
                ) : (
                  <>
                    <ChartBar size={14} />
                    阶段对比
                  </>
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"
            disabled={exporting}
            onClick={handleExportAnalysisReport}
            title="导出分析报告 PDF"
          >
            <FileDown size={15} />
            {exporting ? "生成中…" : "导出报告"}
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 bg-linear-to-b from-white to-slate-50">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              ref={panelRef}
              className="relative isolate h-full w-full outline-none"
              tabIndex={0}
              onPointerEnter={() => {
                activeRef.current = true;
              }}
              onPointerLeave={() => {
                activeRef.current = false;
              }}
              onFocus={() => {
                activeRef.current = true;
              }}
              onBlur={(event) => {
                if (!panelRef.current?.contains(event.relatedTarget as Node | null)) {
                  activeRef.current = false;
                }
              }}
            >
              <div ref={chartRef} className="h-full w-full" />
              {packageName && chartShape === "map" && (
                <button
                  type="button"
                  onClick={onClearPackage}
                  title="清除套餐筛选"
                  className="absolute top-3 left-3 flex max-w-[45%] items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs shadow-xs"
                >
                  <span className="truncate">{packageName}</span>
                  <X size={12} />
                </button>
              )}
              {(chartShape === "bar" ? openCityCards.slice(0, 1) : openCityCards).map(
                (cityName, index) => (
                  <SingleCityStageCardOverlay
                    key={cityName}
                    cityName={cityName}
                    hospitals={stageCardHospitals ?? []}
                    cityPixels={chartShape === "bar" ? [] : cityPixels}
                    placement={cardLayout}
                    ringCities={openCityCards}
                    layer={
                      frontCity && normalizeCityName(frontCity) === normalizeCityName(cityName)
                        ? openCityCards.length
                        : index
                    }
                    onActivate={() => setFrontCity(cityName)}
                    onClose={() => {
                      const target = normalizeCityName(cityName);
                      setOpenCityCards((prev) =>
                        prev.filter((city) => normalizeCityName(city) !== target),
                      );
                      if (target === selectedCity) onSelectedStageChange?.(null);
                    }}
                    onCustomerClick={(id) => {
                      if (selectedCity !== cityName) onCityClick?.(cityName);
                      onStageCardCustomerClick?.(id);
                    }}
                    selectedStageKey={selectedStageKey}
                    linkedStageKey={selectedCity === cityName ? selectedStageKey : null}
                    placeWithoutCity={chartShape === "bar"}
                    onSelectedStageChange={(key) => {
                      onCityClick?.(cityName, key);
                    }}
                  />
                ),
              )}
              {feedback ? (
                <div
                  role="status"
                  className="pointer-events-none absolute bottom-4 left-1/2 z-30 max-w-[90%] -translate-x-1/2 rounded-md border bg-background/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm"
                >
                  {feedback}
                </div>
              ) : null}
            </div>
          </ContextMenuTrigger>

          <ContextMenuContent>
            <ContextMenuSub>
              <ContextMenuSubTrigger>导出地图</ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuItem onSelect={handleDownloadSvg}>
                  下载 SVG
                  <ContextMenuShortcut>⇧⌘S</ContextMenuShortcut>
                </ContextMenuItem>
                <ContextMenuItem onSelect={handleDownloadPng}>
                  下载 PNG
                  <ContextMenuShortcut>⇧⌘P</ContextMenuShortcut>
                </ContextMenuItem>
                <ContextMenuItem onSelect={handleDownloadPdf}>
                  下载 PDF
                  <ContextMenuShortcut>⇧⌘D</ContextMenuShortcut>
                </ContextMenuItem>
                <ContextMenuItem onSelect={handleDownloadJpg}>
                  下载 JPG
                  <ContextMenuShortcut>⇧⌘J</ContextMenuShortcut>
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>

            <ContextMenuItem onSelect={handleExportAnalysisReport}>导出分析报告</ContextMenuItem>

            <ContextMenuItem
              onSelect={() => {
                setCardLayout("ring");
                setOpenCityCards([...ANHUI_CITY_NAMES]);
                setFrontCity(ANHUI_CITY_NAMES[ANHUI_CITY_NAMES.length - 1] ?? null);
              }}
            >
              展开全部满意度
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() => {
                setCardLayout("beside");
                setOpenCityCards([]);
                setFrontCity(null);
                onSelectedStageChange?.(null);
              }}
            >
              收起所有满意度
            </ContextMenuItem>

            <ContextMenuSeparator />

            <ContextMenuItem onSelect={handleCopyClipboard}>
              复制到剪切板
              <ContextMenuShortcut>⌘C</ContextMenuShortcut>
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </div>
    </div>
  );
}

/** @deprecated use AnhuiMap */
export { AnhuiMap as ChinaMap };
