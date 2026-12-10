"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import type { EChartsType } from "echarts/core";
import { MapChart } from "echarts/charts";
import {
  TooltipComponent,
  VisualMapComponent,
  GeoComponent,
  TitleComponent,
} from "echarts/components";
import { CanvasRenderer, SVGRenderer } from "echarts/renderers";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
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
  CityStageCardsOverlay,
  SingleCityStageCardOverlay,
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
  TooltipComponent,
  VisualMapComponent,
  GeoComponent,
  TitleComponent,
  CanvasRenderer,
  SVGRenderer,
]);

export type { AnalysisReportInput };

interface AnhuiMapProps {
  data: ProvinceData[];
  onCityClick?: (cityName: string) => void;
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

function normalizeCityName(name: string): string {
  const n = name.trim();
  if (!n) return "";
  return n.endsWith("市") ? n : `${n}市`;
}

const DEFAULT_THEME = [
  "#fff1f0",
  "#ffccc7",
  "#ffa39e",
  "#ff7875",
  "#f5222d",
  "#cf1322",
  "#a8071a",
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
  selectedCity,
  themeColors,
  accentColor,
  analysisReport,
  stageCardHospitals,
  onStageCardCustomerClick,
  selectedStageKey = null,
  onSelectedStageChange,
}: AnhuiMapProps) {
  const palette =
    themeColors && themeColors.length >= 2 ? themeColors : DEFAULT_THEME;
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
  const [showAllCityStages, setShowAllCityStages] = useState(false);
  const showAllCityStagesRef = useRef(false);
  showAllCityStagesRef.current = showAllCityStages;
  const selectedCityRef = useRef(selectedCity);
  selectedCityRef.current = selectedCity;
  const [cityPixels, setCityPixels] = useState<CityPixel[]>([]);
  // The single-city popup can be closed on its own while the city stays selected.
  const [singleCityPopupOpen, setSingleCityPopupOpen] = useState(true);
  const singleCityPopupOpenRef = useRef(true);
  singleCityPopupOpenRef.current = singleCityPopupOpen;
  const prevSelectedCityRef = useRef(selectedCity);
  useEffect(() => {
    const prev = normalizeCityName(prevSelectedCityRef.current || "");
    const next = normalizeCityName(selectedCity || "");
    prevSelectedCityRef.current = selectedCity;
    if (prev === next) return;
    // Selecting a (different) city opens its popup; clearing selection closes it.
    setSingleCityPopupOpen(Boolean(next));
  }, [selectedCity]);
  const showSingleCityStage =
    Boolean(selectedCity) && !showAllCityStages && singleCityPopupOpen;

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
    if (!chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    chartInstanceRef.current = chart;

    const clickHandler = (params: { name: string }) => {
      const name = normalizeCityName(params.name);
      // Prefer single-city card over the all-city overlay when a district is clicked.
      const selected = normalizeCityName(selectedCityRef.current || "");
      if (showAllCityStagesRef.current) {
        setShowAllCityStages(false);
        // Leaving all-city mode by clicking the already-selected city should keep
        // the selection (and show its card), not toggle it off.
        if (selected && selected === name) {
          setSingleCityPopupOpen(true);
          return;
        }
        onCityClickRef.current?.(name);
        return;
      }
      // Same city already selected but its popup was closed via the card's
      // close button: reopen the popup instead of clearing the selection.
      if (selected && selected === name && !singleCityPopupOpenRef.current) {
        setSingleCityPopupOpen(true);
        return;
      }
      onCityClickRef.current?.(name);
    };
    chart.on("click", clickHandler);

    return () => {
      chart.off("click", clickHandler);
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

      chart.setOption({
        tooltip: {
          trigger: "item",
          formatter: (params: { name: string; value?: number }) => {
            const val = params.value ?? 0;
            return `${params.name}<br/>档案客户：${Number.isFinite(val) ? val : 0}`;
          },
        },
        visualMap: {
          left: showAllCityStages ? "center" : "right",
          bottom: showAllCityStages ? 8 : undefined,
          top: showAllCityStages ? undefined : "bottom",
          orient: showAllCityStages ? "horizontal" : "vertical",
          min: 0,
          max,
          inRange: {
            color: palette,
          },
          text: ["多", "少"],
          calculable: true,
          textStyle: { fontSize: 12, fontWeight: 600, color: "#0f172a" },
          itemWidth: showAllCityStages ? 10 : undefined,
          itemHeight: showAllCityStages ? 80 : undefined,
        },
        series: [
          {
            name: "化免客户分布",
            type: "map",
            map: "anhui",
            roam: false,
            layoutCenter: showAllCityStages ? ["50%", "50%"] : ["50%", "52%"],
            layoutSize: showAllCityStages ? "58%" : "92%",
            label: {
              show: true,
              // Two compact lines: city name, then the archive customer count.
              formatter: (params: LabelParams) => cityCountLabel(params, selected),
              rich: CITY_LABEL_RICH,
            },
            emphasis: {
              label: {
                show: true,
              },
              itemStyle: {
                areaColor: emphasisFill,
              },
            },
            data: Array.from(valueByCity.entries()).map(([name, value]) => ({
              name,
              value,
              itemStyle:
                selected && selected === name
                  ? {
                      areaColor: selectedFill,
                      borderColor: "#f59e0b",
                      borderWidth: 2,
                    }
                  : undefined,
            })),
          },
        ],
      });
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

    loadMap(ANHUI_MAP_LOCAL)
      .catch(() => {
        console.warn("本地安徽地图加载失败，尝试远程数据源...");
        return loadMap(ANHUI_MAP_REMOTE);
      })
      .then((geoJson) => {
        echarts.registerMap(
          "anhui",
          geoJson as Parameters<typeof echarts.registerMap>[1],
        );
        mapCityNames = collectCityNames(geoJson);
        mapRegistered = true;
        renderOption();
      })
      .catch((err) => {
        console.error("加载安徽地图失败:", err);
      });
  }, [data, selectedCity, palette, selectedFill, emphasisFill, showAllCityStages]);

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

  useEffect(() => {
    if (!showAllCityStages && !showSingleCityStage) {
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
  }, [showAllCityStages, showSingleCityStage, data, selectedCity, refreshCityPixels]);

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

  const handleExportAnalysisReport = useCallback(() => {
    void (async () => {
      try {
        const report = analysisReportRef.current;
        if (!report) throw new Error("暂无分析数据可导出");
        await downloadAnalysisReportPdf(report, stampFilename("分析报告", "pdf"));
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : "分析报告导出失败");
      }
    })();
  }, [showFeedback]);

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
  }, [
    handleCopyClipboard,
    handleDownloadJpg,
    handleDownloadPdf,
    handleDownloadPng,
    handleDownloadSvg,
  ]);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={panelRef}
          className="relative h-full w-full outline-none"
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
          {showAllCityStages ? (
            <CityStageCardsOverlay
              hospitals={stageCardHospitals ?? []}
              cityPixels={cityPixels}
              onClose={() => setShowAllCityStages(false)}
            />
          ) : null}
          {showSingleCityStage && selectedCity ? (
            <SingleCityStageCardOverlay
              cityName={selectedCity}
              hospitals={stageCardHospitals ?? []}
              cityPixels={cityPixels}
              onClose={() => {
                setSingleCityPopupOpen(false);
                onSelectedStageChange?.(null);
              }}
              onCustomerClick={onStageCardCustomerClick}
              selectedStageKey={selectedStageKey}
              onSelectedStageChange={onSelectedStageChange}
            />
          ) : null}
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

        <ContextMenuItem onSelect={handleExportAnalysisReport}>
          导出分析报告
        </ContextMenuItem>

        <ContextMenuCheckboxItem
          checked={showAllCityStages}
          onCheckedChange={(checked) => setShowAllCityStages(Boolean(checked))}
        >
          展示全部市区阶段
        </ContextMenuCheckboxItem>

        <ContextMenuSeparator />

        <ContextMenuItem onSelect={handleCopyClipboard}>
          复制到剪切板
          <ContextMenuShortcut>⌘C</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** @deprecated use AnhuiMap */
export { AnhuiMap as ChinaMap };
