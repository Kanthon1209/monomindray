"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RotateCcw, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FilterOptions } from "@/lib/types";

interface FilterBarProps {
  city?: string;
  cities: string[];
  onCityChange: (city?: string) => void;
  onReset: () => void;
  onRefresh: () => void;
  loading: boolean;
  filters: FilterOptions;
  onFilterChange: (key: keyof FilterOptions, value: string) => void;
  modelOptions: string[];
  levelOptions: string[];
}

const regionOptions = [
  { label: "全省", value: "all" },
  { label: "皖北", value: "wanbei" },
  { label: "皖中", value: "wanzhong" },
  { label: "皖南", value: "wannan" },
];

export function FilterBar({
  filters,
  city,
  cities,
  onCityChange,
  onReset,
  onRefresh,
  loading,
  onFilterChange,
  modelOptions,
  levelOptions,
}: FilterBarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="flex w-full items-center justify-between gap-3 lg:w-auto">
        <h1 className="text-lg font-semibold tracking-tight">安徽客户看板</h1>
        <div className="flex items-center gap-1 lg:hidden">
          <Button size="sm" variant="ghost" onClick={onReset}>
            <RotateCcw />
            重置
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="刷新数据"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 w-full grid-cols-4 gap-1.5 lg:flex lg:w-auto lg:items-center">
        <FilterSelect
          label="大区"
          value={filters.region}
          onChange={(v) => onFilterChange("region", v)}
          options={regionOptions}
        />
        <FilterSelect
          label="城市"
          value={city || "all"}
          onChange={(v) => onCityChange(v === "all" ? undefined : v)}
          options={[
            { label: "全部城市", value: "all" },
            ...cities.map((name) => ({ label: name, value: name })),
          ]}
        />
        <FilterSelect
          label="客户等级"
          value={filters.customerLevel}
          onChange={(v) => onFilterChange("customerLevel", v)}
          options={[
            { label: "全部等级", value: "all" },
            ...levelOptions.map((x) => ({ label: x, value: x })),
          ]}
        />
        <FilterSelect
          label="机型"
          value={filters.model}
          onChange={(v) => onFilterChange("model", v)}
          options={[
            { label: "全部机型", value: "all" },
            ...modelOptions.map((x) => ({ label: x, value: x })),
          ]}
        />
        <Button className="hidden lg:inline-flex" size="sm" variant="ghost" onClick={onReset}>
          <RotateCcw />
          重置
        </Button>
        <Button
          className="hidden lg:inline-flex"
          size="icon-sm"
          variant="outline"
          aria-label="刷新数据"
          title="刷新数据"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </Button>
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { label: string; value: string }[];
}) {
  return (
    <div className="min-w-0 lg:w-26 xl:w-30">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-label={label}
          title={label}
          className="w-full gap-1 bg-background px-2 text-xs shadow-xs sm:text-sm"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
