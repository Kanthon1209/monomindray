"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, PanelRightOpen } from "lucide-react";
import { DashboardMetrics } from "../components/DashboardMetrics";
import { FilterBar } from "../components/FilterBar";
import { AnhuiMap, type AnalysisReportInput } from "../components/ChinaMap";
import { customerStageLabel, resolveCustomerStageKey } from "../components/CityStageCardsOverlay";
import { HospitalPanel } from "../components/HospitalPanel";
import { fetchAssayTree } from "@/features/assays/api";
import { fetchDashboardHospitals } from "@/features/hospitals/api";
import { resolveArchiveField } from "@/lib/hospital-archive";
import { useIsDesktop } from "@/hooks/use-mobile";
import { formatShanghaiDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import type { FilterOptions, Hospital, ProvinceData } from "@/lib/types";
import {
  extractAssayPackages,
  packageAccentColor,
  packageThemeColors,
  type AssayPackage,
} from "@/features/assays/packages";

const defaultFilters: FilterOptions = {
  region: "all",
  customerLevel: "all",
  model: "all",
};

function normalizeCityName(name: string): string {
  const n = (name || "").trim();
  if (!n) return "";
  return n.endsWith("市") ? n : `${n}市`;
}

/** Cities drawn on the Anhui map, including those with no archive customers. */
const ANHUI_CITY_NAMES = [
  "安庆市",
  "蚌埠市",
  "亳州市",
  "池州市",
  "滁州市",
  "阜阳市",
  "合肥市",
  "淮北市",
  "淮南市",
  "黄山市",
  "六安市",
  "马鞍山市",
  "宿州市",
  "铜陵市",
  "芜湖市",
  "宣城市",
];

export default function DashboardPage() {
  const isDesktop = useIsDesktop();
  const [filters, setFilters] = useState<FilterOptions>(defaultFilters);
  const [selectedCity, setSelectedCity] = useState<string | undefined>();
  const [selectedPackageCode, setSelectedPackageCode] = useState("");
  const [selectedDeviceBrands, setSelectedDeviceBrands] = useState<string[]>([]);
  const [packages, setPackages] = useState<AssayPackage[]>([]);
  const [baseline, setBaseline] = useState<Hospital[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [mapRevision, setMapRevision] = useState(0);
  const [resetKey, setResetKey] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Desktop only: hide the right hospital list column so the map fills the row. */
  const [hospitalListCollapsed, setHospitalListCollapsed] = useState(false);
  /** Request HospitalPanel to open detail for this hospital (from city stage card). */
  const [openHospitalId, setOpenHospitalId] = useState<string | null>(null);
  /** Stage key selected on the single-city color bar (`__unset__` = 未填写). */
  const [selectedStageKey, setSelectedStageKey] = useState<string | null>(null);

  const handleFilterChange = useCallback((key: keyof FilterOptions, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    if (key === "region") {
      setSelectedCity(undefined);
      setSelectedStageKey(null);
    }
  }, []);

  const handleCityClick = useCallback((cityName?: string, stage: string | null = null) => {
    setSelectedCity(cityName);
    setSelectedStageKey(stage);
  }, []);

  function resetFilters() {
    setFilters(defaultFilters);
    handleCityClick();
    setSelectedPackageCode("");
    setSelectedDeviceBrands([]);
    setResetKey((k) => k + 1);
  }

  const handlePackageChange = useCallback((code: string) => {
    setSelectedPackageCode(code);
  }, []);

  const handleDeviceBrandsChange = useCallback((brands: string[]) => {
    setSelectedDeviceBrands(brands);
  }, []);

  const handleStageCardCustomerClick = useCallback((hospitalId: string) => {
    setOpenHospitalId(hospitalId);
    // Ensure the list column is visible so the detail sheet is reachable.
    setHospitalListCollapsed(false);
  }, []);

  const handleOpenHospitalConsumed = useCallback(() => {
    setOpenHospitalId(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetchAssayTree();
      if (cancelled) return;
      if (!res.error) setPackages(extractAssayPackages(res.items));
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // Keep a region-wide baseline for the city picker and filter counts.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      const params = { region: filters.region, province: "安徽省" };
      const [base, byPackage] = await Promise.all([
        fetchDashboardHospitals(params),
        selectedPackageCode
          ? fetchDashboardHospitals({ ...params, assayCategory: selectedPackageCode })
          : null,
      ]);
      if (cancelled) return;
      const result = byPackage ?? base;
      setTruncated(base.total > base.items.length || result.total > result.items.length);
      setError(result.error || base.error || null);
      setBaseline(base.items);
      setHospitals(result.items);
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [filters.region, selectedPackageCode, refresh]);

  const cities = useMemo(
    () =>
      Array.from(new Set(baseline.map((h) => normalizeCityName(h.city)).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "zh-CN"),
      ),
    [baseline],
  );

  const { packageCounts, deviceBrandCounts, totalHospitalCount } = useMemo(() => {
    const packageCounts: Record<string, number> = {};
    const deviceBrandCounts: Record<string, number> = {};
    let totalHospitalCount = 0;
    for (const h of baseline) {
      if (selectedCity && normalizeCityName(h.city) !== selectedCity) continue;
      totalHospitalCount++;
      for (const code of new Set(h.assayCategoryCodes))
        packageCounts[code] = (packageCounts[code] || 0) + 1;
      for (const brand of new Set(h.deviceBrands))
        deviceBrandCounts[brand] = (deviceBrandCounts[brand] || 0) + 1;
    }
    return { packageCounts, deviceBrandCounts, totalHospitalCount };
  }, [baseline, selectedCity]);

  const selectedPackage = useMemo(
    () => packages.find((p) => p.code === selectedPackageCode) || null,
    [packages, selectedPackageCode],
  );

  const mapThemeColors = useMemo(() => packageThemeColors(selectedPackage), [selectedPackage]);
  const mapAccent = useMemo(() => packageAccentColor(selectedPackage), [selectedPackage]);

  // Apply shared filters before narrowing the list to a city and stage.
  const mapFilteredHospitals = useMemo(() => {
    const brandFilterActive = selectedDeviceBrands.length > 0;
    const brandSet = brandFilterActive ? new Set(selectedDeviceBrands) : null;
    return hospitals.filter((h) => {
      const model = resolveArchiveField(h, "model");
      const level = resolveArchiveField(h, "customerLevel");
      if (filters.model !== "all" && model !== filters.model) return false;
      if (filters.customerLevel !== "all" && level !== filters.customerLevel) return false;
      if (brandSet) {
        const hospitalBrands = h.deviceBrands || [];
        if (!hospitalBrands.some((b) => brandSet.has(b))) return false;
      }
      return true;
    });
  }, [hospitals, selectedDeviceBrands, filters.model, filters.customerLevel]);

  const mapData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of mapFilteredHospitals) {
      const name = normalizeCityName(h.city);
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    const items: ProvinceData[] = Array.from(counts.entries()).map(([name, value]) => ({
      name,
      value,
    }));
    items.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return items;
  }, [mapFilteredHospitals]);

  const stageFilteredListHospitals = useMemo(
    () =>
      mapFilteredHospitals.filter(
        (h) =>
          (!selectedCity || normalizeCityName(h.city) === selectedCity) &&
          (!selectedStageKey || resolveCustomerStageKey(h) === selectedStageKey),
      ),
    [selectedCity, selectedStageKey, mapFilteredHospitals],
  );

  const selectedStageLabel = selectedStageKey ? customerStageLabel(selectedStageKey) : null;
  const regionLabel =
    ({ all: "安徽全省", wanbei: "皖北", wanzhong: "皖中", wannan: "皖南" } as Record<string, string>)[
      filters.region
    ] || filters.region;

  const analysisReport = useMemo<AnalysisReportInput>(() => {
    const filterRows: AnalysisReportInput["filters"] = [
      { label: "大区", value: regionLabel },
      {
        label: "客户等级",
        value: filters.customerLevel === "all" ? "全部" : filters.customerLevel,
      },
      { label: "机型", value: filters.model === "all" ? "全部" : filters.model },
      { label: "客户阶段", value: selectedStageLabel || "全部" },
      { label: "选中城市", value: selectedCity || "全部" },
      {
        label: "套餐",
        value: selectedPackage ? `${selectedPackage.lineName} · ${selectedPackage.name}` : "全部",
      },
      {
        label: "设备公司",
        value: selectedDeviceBrands.length > 0 ? selectedDeviceBrands.join("、") : "全部",
      },
    ];

    const generatedAt = formatShanghaiDateTime(new Date().toISOString()) + "（北京时间）";

    const counts = new Map<string, number>();
    for (const h of stageFilteredListHospitals) {
      const city = normalizeCityName(h.city);
      if (city) counts.set(city, (counts.get(city) ?? 0) + 1);
    }
    const cityNames = new Set([...ANHUI_CITY_NAMES, ...counts.keys()]);
    const cityCounts = Array.from(cityNames)
      .sort((a, b) => a.localeCompare(b, "zh-CN"))
      .map((name) => ({ name, value: counts.get(name) || 0 }));

    return {
      generatedAt,
      filters: filterRows,
      cityCounts,
      hospitals: stageFilteredListHospitals.map((h) => ({
        name: resolveArchiveField(h, "customerName") || h.name,
        city: normalizeCityName(h.city) || h.city || "",
        customerLevel: resolveArchiveField(h, "customerLevel").trim(),
      })),
    };
  }, [
    regionLabel,
    selectedStageLabel,
    filters.customerLevel,
    filters.model,
    selectedCity,
    selectedPackage,
    selectedDeviceBrands,
    stageFilteredListHospitals,
  ]);

  const modelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const h of baseline) {
      const model = resolveArchiveField(h, "model").trim();
      if (model) set.add(model);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "zh-CN"));
  }, [baseline]);

  const deviceBrandOptions = useMemo(() => {
    return Object.entries(deviceBrandCounts)
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => {
        if (a.brand === "迈瑞" && b.brand !== "迈瑞") return -1;
        if (b.brand === "迈瑞" && a.brand !== "迈瑞") return 1;
        if (b.count !== a.count) return b.count - a.count;
        return a.brand.localeCompare(b.brand, "zh-CN");
      });
  }, [deviceBrandCounts]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>(["V1", "V2", "V3", "非V"]);
    for (const h of baseline) {
      const level = resolveArchiveField(h, "customerLevel").trim();
      if (level) set.add(level);
    }
    const order = ["V1", "V2", "V3", "非V"];
    return Array.from(set).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return a.localeCompare(b, "zh-CN");
    });
  }, [baseline]);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col gap-3 overflow-auto bg-muted/40 p-3 xl:gap-4 xl:p-4">
      <FilterBar
        city={selectedCity}
        cities={selectedCity && !cities.includes(selectedCity) ? [selectedCity, ...cities] : cities}
        onCityChange={(city) => {
          handleCityClick(city);
          setMapRevision((k) => k + 1);
        }}
        onReset={resetFilters}
        onRefresh={() => setRefresh((v) => v + 1)}
        loading={loading}
        filters={filters}
        onFilterChange={handleFilterChange}
        modelOptions={modelOptions}
        levelOptions={levelOptions}
      />

      {truncated && (
        <p role="status" className="text-xs text-muted-foreground">
          当前数据超过接口上限，仅统计已加载的客户。请缩小大区范围。
        </p>
      )}
      {!error && (
        <DashboardMetrics
          hospitals={stageFilteredListHospitals}
          loading={loading}
          scope={[selectedCity || regionLabel, selectedStageLabel].filter(Boolean).join(" · ")}
        />
      )}
      {error ? (
        <div className="shrink-0 border-b bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div
        className={cn(
          "relative flex min-h-[360px] flex-1 flex-col gap-3 md:grid xl:gap-4",
          hospitalListCollapsed
            ? "md:grid-cols-[minmax(0,1fr)] md:min-h-[465px]"
            : "md:min-h-[465px] md:@max-[700px]:min-h-[880px] md:@max-[700px]:grid-rows-2 @min-[700px]:grid-cols-[minmax(0,1fr)_minmax(345px,44%)]",
        )}
      >
        {loading || isDesktop === null ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : null}

        {isDesktop ? (
          <div
            className={cn(
              "relative hidden min-h-0 overflow-hidden rounded-xl border bg-card shadow-xs md:block",
            )}
          >
            <AnhuiMap
              key={resetKey + "-" + filters.region}
              cityRevision={mapRevision}
              packageName={selectedPackage?.name}
              onClearPackage={() => setSelectedPackageCode("")}
              data={mapData}
              onCityClick={handleCityClick}
              selectedCity={selectedCity}
              themeColors={mapThemeColors}
              accentColor={mapAccent}
              analysisReport={analysisReport}
              stageCardHospitals={mapFilteredHospitals}
              onStageCardCustomerClick={handleStageCardCustomerClick}
              selectedStageKey={selectedStageKey}
              onSelectedStageChange={setSelectedStageKey}
            />
            {hospitalListCollapsed ? (
              <button
                type="button"
                onClick={() => setHospitalListCollapsed(false)}
                title="展开医院列表"
                aria-label="展开医院列表"
                className="absolute right-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-md border border-r-0 bg-background/95 px-1 py-2 text-xs font-medium shadow-md hover:bg-accent"
              >
                <PanelRightOpen className="h-4 w-4" />
                <span className="[writing-mode:vertical-rl] tracking-widest">展开</span>
              </button>
            ) : null}
          </div>
        ) : null}

        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-xs",
            hospitalListCollapsed && "md:hidden",
          )}
        >
          <HospitalPanel
            key={resetKey}
            hospitals={stageFilteredListHospitals}
            selectedProvince={selectedCity}
            packages={packages}
            packageCounts={packageCounts}
            selectedPackageCode={selectedPackageCode}
            onPackageChange={handlePackageChange}
            deviceBrandOptions={deviceBrandOptions}
            selectedDeviceBrands={selectedDeviceBrands}
            onDeviceBrandsChange={handleDeviceBrandsChange}
            totalHospitalCount={totalHospitalCount}
            onCollapse={isDesktop ? () => setHospitalListCollapsed(true) : undefined}
            openHospitalId={openHospitalId}
            onOpenHospitalConsumed={handleOpenHospitalConsumed}
            selectedStageLabel={selectedStageLabel}
            onClearStageFilter={selectedStageKey ? () => setSelectedStageKey(null) : undefined}
          />
        </div>
      </div>
    </div>
  );
}
