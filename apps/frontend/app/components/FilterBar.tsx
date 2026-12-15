"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RotateCcw, RefreshCw, LayoutDashboard } from "lucide-react";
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
    <header className="grid shrink-0 grid-cols-[1fr_auto] items-center gap-2 rounded-xl border bg-card p-2 shadow-xs @min-[730px]:grid-cols-[auto_1fr_auto]">
      <h1 className="flex items-center gap-2 pl-1 text-base font-semibold tracking-tight xl:text-lg">
        <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
          <LayoutDashboard className="size-4" />
        </span>
        安徽客户看板
      </h1>
      <div className="col-span-full grid min-w-0 grid-cols-2 gap-1 rounded-lg bg-muted/60 p-1 @min-[460px]:grid-cols-4 @max-[730px]:order-last @min-[730px]:col-span-1 @min-[730px]:ml-auto @min-[730px]:w-full @min-[730px]:max-w-[40rem] @min-[730px]:grid-cols-[0.8fr_1fr_1fr_1.25fr]">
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
      </div>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" onClick={onReset} title="重置全部筛选">
          <RotateCcw />
          重置
        </Button>
        <Button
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
    </header>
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
    <div className="min-w-0">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-label={label}
          title={options.find((o) => o.value === value)?.label || label}
          className={`h-8 w-full gap-1 px-2 text-xs shadow-none transition-colors sm:text-sm [&>span]:truncate ${value === "all" ? "border-transparent hover:bg-background" : "border-primary/20 bg-background font-medium text-primary shadow-xs"}`}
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
