import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Hospital } from "@/lib/types";

const options = [
  { key: "unsubmitted", label: "屏蔽未提交", hint: "隐藏客户阶段未填写的客户" },
  { key: "test", label: "屏蔽测试", hint: "隐藏名称含“测试”或独立 test 的客户" },
] as const;
const defaults = { unsubmitted: false, test: false };
type Filters = typeof defaults;

export function matchesStageSettings(h: Hospital, filters: Filters) {
  const stage = h.attributes?.customer_stage?.trim();
  if (filters.unsubmitted && (!stage || stage === "未填写" || stage === "未提交")) return false;
  return !filters.test || !/测试|(?:^|[^a-z])test(?:$|[^a-z])/i.test(h.name);
}

export function useStageSettings(userId?: string) {
  const key = userId && "customer-stage-filters:" + userId;
  const [filters, setFilters] = useState(defaults);
  const [saveError, setSaveError] = useState(false);
  useEffect(() => {
    setSaveError(false);
    try {
      const saved = key && JSON.parse(localStorage.getItem(key) || "null");
      setFilters({ unsubmitted: saved?.unsubmitted === true, test: saved?.test === true });
    } catch {
      setFilters(defaults);
    }
  }, [key]);

  function update(next: Filters) {
    setFilters(next);
    try {
      if (key) localStorage.setItem(key, JSON.stringify(next));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }
  return { filters, update, saveError };
}

export function StageSettings({ filters, onChange }: {
  filters: Filters;
  onChange: (next: Filters) => void;
}) {
  const count = Object.values(filters).filter(Boolean).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={count ? `设置，已启用 ${count} 项屏蔽` : "设置"}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ${count ? "border-primary/40 bg-primary/5 text-primary" : "bg-background"}`}
        >
          <Settings2 size={16} />
          <span className="hidden sm:inline">设置</span>
          {count > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{count}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>客户阶段显示设置</DropdownMenuLabel>
        {options.map(({ key, label, hint }) => (
          <DropdownMenuCheckboxItem
            key={key}
            checked={filters[key]}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => onChange({ ...filters, [key]: checked === true })}
          >
            <span className="grid gap-1">
              {label}
              <span className="text-xs text-muted-foreground">{hint}</span>
            </span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
