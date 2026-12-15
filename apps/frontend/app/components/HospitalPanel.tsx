"use client";

import { useIsMobile } from "@/hooks/use-mobile";
import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { Search, ClipboardList, Columns2, ChevronRight, PanelRightClose } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HospitalDetailSheet } from "./HospitalDetailSheet";
import type { Hospital } from "@/lib/types";
import type { AssayPackage } from "@/features/assays/packages";
import { HospitalFilters } from "@/features/dashboard/HospitalFilters";
import {
  DASHBOARD_EXTRA_COLUMNS,
  DASHBOARD_PRIMARY_COLUMNS,
  archiveFieldLabel,
  displayValue,
  formatMatchingRate,
  resolveArchiveField,
  type ArchiveFieldKey,
} from "@/lib/hospital-archive";
import { cn } from "@/lib/utils";

interface HospitalPanelProps {
  hospitals: Hospital[];
  selectedProvince?: string;
  packages?: AssayPackage[];
  packageCounts?: Record<string, number>;
  selectedPackageCode?: string;
  onPackageChange?: (code: string) => void;
  deviceBrandOptions?: { brand: string; count: number }[];
  selectedDeviceBrands?: string[];
  onDeviceBrandsChange?: (brands: string[]) => void;
  totalHospitalCount?: number;
  /** Desktop only: collapse the hospital list column so the map fills the row. */
  onCollapse?: () => void;
  /** When set, open the hospital detail sheet for this id (e.g. from city stage card). */
  openHospitalId?: string | null;
  /** Called after openHospitalId has been consumed so the parent can clear it. */
  onOpenHospitalConsumed?: () => void;
  /** Label for the stage filter chip shown next to the city badge (e.g. 客户认可). */
  selectedStageLabel?: string | null;
  onClearStageFilter?: () => void;
}

export function HospitalPanel({
  hospitals,
  selectedProvince,
  packages = [],
  packageCounts = {},
  selectedPackageCode = "",
  onPackageChange,
  deviceBrandOptions = [],
  selectedDeviceBrands = [],
  onDeviceBrandsChange,
  totalHospitalCount,
  onCollapse,
  openHospitalId = null,
  onOpenHospitalConsumed,
  selectedStageLabel = null,
  onClearStageFilter,
}: HospitalPanelProps) {
  const isMobile = useIsMobile();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [expandedCols, setExpandedCols] = useState(false);
  const columns = useMemo(
    () =>
      expandedCols
        ? [...DASHBOARD_PRIMARY_COLUMNS, ...DASHBOARD_EXTRA_COLUMNS]
        : DASHBOARD_PRIMARY_COLUMNS,
    [expandedCols],
  );

  const filtered = useMemo(() => {
    const lower = searchQuery.trim().toLowerCase();
    if (!lower) return hospitals;
    return hospitals.filter((h) => {
      const customerName = resolveArchiveField(h, "customerName");
      const model = resolveArchiveField(h, "model");
      return (
        customerName.toLowerCase().includes(lower) ||
        h.name.toLowerCase().includes(lower) ||
        h.city.toLowerCase().includes(lower) ||
        model.toLowerCase().includes(lower) ||
        h.deviceModels?.some((m) => m.toLowerCase().includes(lower)) ||
        resolveArchiveField(h, "branchOffice").toLowerCase().includes(lower)
      );
    });
  }, [hospitals, searchQuery]);

  useEffect(() => {
    if (selectedId && !openHospitalId && !filtered.some((h) => h.id === selectedId)) {
      setSelectedId(null);
      setDetailOpen(false);
    }
  }, [filtered, selectedId, openHospitalId]);

  useEffect(() => {
    if (!openHospitalId) return;
    setSearchQuery("");
    setSelectedId(openHospitalId);
    setDetailOpen(true);
    onOpenHospitalConsumed?.();
  }, [openHospitalId, onOpenHospitalConsumed]);

  const summary = useMemo(() => {
    let withModel = 0;
    for (const h of filtered) {
      if (resolveArchiveField(h, "model")) withModel += 1;
    }
    return {
      total: filtered.length,
      withModel,
    };
  }, [filtered]);

  const openDetail = (id: string) => {
    setSelectedId(id);
    setDetailOpen(true);
  };

  const cellValue = (h: Hospital, key: ArchiveFieldKey | "customerLevel" | "assays") => {
    if (key === "assays") {
      const names = h.assayNames || [];
      return names.length ? names.join("、") : "—";
    }
    const raw = resolveArchiveField(h, key as ArchiveFieldKey);
    if (key === "matchingRate") return formatMatchingRate(raw);
    // Empty customer level: blank (no "—"); hide in list / badge when unset.
    if (key === "customerLevel") {
      const v = (raw || "").trim();
      if (!v || v === "-" || v === "—") return "";
      return v;
    }
    return displayValue(raw);
  };

  const renderAssayCategories = (hospital: Hospital) => {
    const names = (hospital.assayNames || []).filter(Boolean);
    if (!names.length) return null;
    return (
      <span className="flex flex-wrap items-center gap-1" title={names.join("、")}>
        {names.slice(0, 3).map((name) => (
          <span
            key={name}
            className="rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[11px] text-sky-800 dark:text-sky-300"
          >
            {name}
          </span>
        ))}
        {names.length > 3 && (
          <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">
            +{names.length - 3}
          </span>
        )}
      </span>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="shrink-0 space-y-2.5 px-3 py-3 xl:px-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight">医院列表</h2>
            <Badge
              variant="secondary"
              className="rounded-full bg-primary/10 tabular-nums text-primary"
            >
              {summary.total}
            </Badge>
            {selectedProvince ? <Badge variant="outline">{selectedProvince}</Badge> : null}
            {selectedStageLabel ? (
              <Badge
                variant="outline"
                className="gap-1 border-[#c4161c]/40 font-normal text-[#c4161c]"
              >
                阶段：{selectedStageLabel}
                {onClearStageFilter ? (
                  <button
                    type="button"
                    aria-label="清除阶段筛选"
                    className="ml-0.5 inline-flex size-3.5 items-center justify-center rounded-sm hover:bg-[#c4161c]/10"
                    onClick={onClearStageFilter}
                  >
                    <span className="text-[10px] leading-none">×</span>
                  </button>
                ) : null}
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="default" className="shrink-0" aria-label="去采集" asChild>
              <Link href="/dashboard/surveys/campaigns">
                <ClipboardList className="h-4 w-4" />
                <span className="hidden sm:inline">去采集</span>
              </Link>
            </Button>
            {onCollapse ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="hidden shrink-0 md:inline-flex"
                onClick={onCollapse}
                title="收起医院列表"
                aria-label="收起医院列表"
              >
                <PanelRightClose className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="搜索医院列表"
              placeholder="搜索医院、城市、机型…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 rounded-lg bg-muted/40 pl-8 shadow-none md:h-9"
            />
          </div>
          <Button
            size="sm"
            variant={expandedCols ? "secondary" : "outline"}
            className="hidden h-9 shrink-0 md:inline-flex"
            aria-pressed={expandedCols}
            onClick={() => setExpandedCols((v) => !v)}
          >
            <Columns2 className="h-4 w-4" />
            {expandedCols ? "列表" : "更多列"}
          </Button>
        </div>
        <HospitalFilters
          {...{
            packages,
            packageCounts,
            selectedPackageCode,
            onPackageChange,
            deviceBrandOptions,
            selectedDeviceBrands,
            onDeviceBrandsChange,
          }}
          total={totalHospitalCount ?? hospitals.length}
        />
      </div>
      <Separator />

      {isMobile || !expandedCols ? (
        <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {filtered.length === 0 ? (
            <div className="flex h-40 items-center justify-center px-4 text-sm text-muted-foreground">
              暂无匹配医院
            </div>
          ) : (
            <ul className="divide-y">
              {filtered.map((hospital) => {
                const name = cellValue(hospital, "customerName");
                const level = cellValue(hospital, "customerLevel");
                const region = cellValue(hospital, "region");
                const branch = cellValue(hospital, "branchOffice");
                const active = selectedId === hospital.id && detailOpen;
                return (
                  <li key={hospital.id}>
                    <button
                      type="button"
                      className={cn(
                        "group flex w-full items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-primary/[0.035] focus-visible:bg-accent active:bg-accent",
                        active && "bg-muted",
                      )}
                      onClick={() => openDetail(hospital.id)}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold leading-snug [overflow-wrap:anywhere] group-hover:text-primary">
                            {name}
                          </span>
                          {level ? (
                            <Badge
                              variant="outline"
                              className="shrink-0 border-primary/15 bg-primary/5 font-medium text-primary"
                            >
                              {level}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          {hospital.city && <span>{hospital.city}</span>}
                          <span className="border-l pl-2">
                            {resolveArchiveField(hospital, "customerStage") || "阶段未填"}
                          </span>
                          {isMobile && region !== "—" && <span>{region}</span>}
                          {isMobile && branch !== "—" && <span>{branch}</span>}
                        </div>
                        {renderAssayCategories(hospital)}
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 group-hover:text-primary" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="relative hidden min-h-0 flex-1 md:block">
          <div className="absolute inset-0 overflow-auto">
            <table className={cn("w-full caption-bottom text-sm", expandedCols && "min-w-[920px]")}>
              <TableHeader className="sticky top-0 z-10 bg-muted shadow-[0_1px_0_0_var(--border)]">
                <TableRow className="hover:bg-transparent">
                  {columns.map((key) => (
                    <TableHead key={key} className="h-10 whitespace-nowrap px-3 text-xs">
                      {archiveFieldLabel(key)}
                    </TableHead>
                  ))}
                  <TableHead className="h-10 w-8 px-2" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={columns.length + 1}
                      className="h-36 text-center text-sm text-muted-foreground"
                    >
                      暂无匹配医院
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((hospital) => {
                    const active = selectedId === hospital.id && detailOpen;

                    return (
                      <TableRow
                        key={hospital.id}
                        data-state={active ? "selected" : undefined}
                        className={cn(
                          "group cursor-pointer border-b",
                          "hover:bg-accent/60",
                          active && "bg-muted",
                        )}
                        onClick={() => openDetail(hospital.id)}
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") openDetail(hospital.id);
                        }}
                      >
                        {columns.map((key) => (
                          <TableCell
                            key={key}
                            className={cn(
                              "max-w-[160px] px-3 py-2 text-sm",
                              key !== "assays" && "truncate",
                              key === "customerName" && "font-medium",
                              key === "assays" && "max-w-[110px] xl:max-w-[145px]",
                              key === "customerCode" && "font-mono text-xs text-muted-foreground",
                            )}
                            title={cellValue(hospital, key)}
                          >
                            {key === "assays" ? (
                              renderAssayCategories(hospital)
                            ) : key === "customerName" ? (
                              <>
                                <div className="whitespace-normal">{cellValue(hospital, key)}</div>
                                <div className="truncate text-[11px] font-normal text-muted-foreground">
                                  {[
                                    hospital.city,
                                    resolveArchiveField(hospital, "customerStage") || "阶段未填",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              </>
                            ) : (
                              cellValue(hospital, key)
                            )}
                          </TableCell>
                        ))}
                        <TableCell className="w-8 px-2 py-3">
                          <ChevronRight
                            className={cn(
                              "h-4 w-4 text-muted-foreground transition-opacity",
                              active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                            )}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </table>
          </div>
        </div>
      )}
      <Separator className="hidden md:block" />

      <div className="hidden shrink-0 items-center bg-muted/40 px-4 py-2.5 md:flex">
        <span className="text-xs text-muted-foreground">
          已记录机型 {summary.withModel} 家 / 共 {summary.total} 家
        </span>
      </div>

      <HospitalDetailSheet hospitalId={selectedId} open={detailOpen} onOpenChange={setDetailOpen} />
    </div>
  );
}
