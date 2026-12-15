import { useMemo, useState } from "react";
import { Popover } from "radix-ui";
import { ChevronDown, Layers, Building2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AssayPackage, packageChipClass } from "@/features/assays/packages";
import { cn, filterChipSelectedClass } from "@/lib/utils";
type Props = {
  packages: AssayPackage[];
  packageCounts: Record<string, number>;
  selectedPackageCode: string;
  onPackageChange?: (code: string) => void;
  deviceBrandOptions: { brand: string; count: number }[];
  selectedDeviceBrands: string[];
  onDeviceBrandsChange?: (brands: string[]) => void;
  total: number;
};
export function HospitalFilters({
  packages,
  packageCounts,
  selectedPackageCode,
  onPackageChange,
  deviceBrandOptions,
  selectedDeviceBrands,
  onDeviceBrandsChange,
  total,
}: Props) {
  const [query, setQuery] = useState("");
  /** Group 套餐 chips by 检测线 for one-row-per-line layout */
  const packagesByLine = useMemo(() => {
    const order: string[] = [];
    const map = new Map<string, { lineCode: string; lineName: string; packages: AssayPackage[] }>();
    for (const pkg of packages) {
      const key = pkg.lineCode || pkg.lineName;
      if (!map.has(key)) {
        order.push(key);
        map.set(key, { lineCode: pkg.lineCode, lineName: pkg.lineName, packages: [] });
      }
      map.get(key)!.packages.push(pkg);
    }
    return order.map((k) => map.get(k)!);
  }, [packages]);

  const selectedPackage = useMemo(
    () => packages.find((x) => x.code === selectedPackageCode) || null,
    [packages, selectedPackageCode],
  );

  const match = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const brands = deviceBrandOptions.filter((b) => match(b.brand));
  const chip =
    "flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors hover:bg-muted data-[state=open]:border-primary/40";
  const panel =
    "z-50 flex max-h-[min(26rem,var(--radix-popover-content-available-height))] w-[min(23rem,calc(100vw-2rem))] flex-col gap-3 rounded-xl border bg-popover p-4 text-sm text-popover-foreground shadow-xl";
  const active = "border-primary/25 bg-primary/5 text-primary";
  return (
    <>
      <div className="flex gap-2">
        {onPackageChange && packages.length > 0 && (
          <Popover.Root>
            <Popover.Trigger className={cn(chip, selectedPackage && active)}>
              <Layers className="size-3.5 shrink-0" />
              <span className="truncate">{selectedPackage?.name || "检测套餐"}</span>
              <ChevronDown className="size-3.5 shrink-0" />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                sideOffset={6}
                collisionPadding={10}
                align="start"
                className={panel}
                aria-label="筛选检测套餐"
              >
                <div className="flex items-center justify-between">
                  <strong>检测套餐</strong>
                  <Button size="sm" variant="ghost" onClick={() => onPackageChange("")}>
                    全部（{total}）
                  </Button>
                </div>
                <div className="space-y-3 overflow-y-auto overscroll-contain p-1">
                  {selectedPackage && (
                    <div className="space-y-1 rounded-lg bg-muted/60 p-2 text-xs">
                      <strong>
                        {selectedPackage.name} · {selectedPackage.items.length} 项
                      </strong>
                      <p className="text-muted-foreground">
                        {selectedPackage.items.map((i) => i.name).join("、") || "暂无细项"}
                      </p>
                    </div>
                  )}
                  {packagesByLine.map((line) => (
                    <div key={line.lineCode || line.lineName}>
                      <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                        {line.lineName}
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {line.packages.map((pkg) => (
                          <button
                            key={pkg.code}
                            aria-pressed={selectedPackageCode === pkg.code}
                            className={cn(
                              "rounded-md border px-2 py-1.5 text-xs",
                              packageChipClass(pkg),
                              selectedPackageCode === pkg.code && filterChipSelectedClass,
                            )}
                            onClick={() =>
                              onPackageChange(selectedPackageCode === pkg.code ? "" : pkg.code)
                            }
                          >
                            {pkg.name} · {packageCounts[pkg.code] ?? 0}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
        {onDeviceBrandsChange && (
          <Popover.Root onOpenChange={() => setQuery("")}>
            <Popover.Trigger className={cn(chip, selectedDeviceBrands.length > 0 && active)}>
              <Building2 className="size-3.5 shrink-0" />
              <span className="truncate">
                {selectedDeviceBrands.length === 1
                  ? selectedDeviceBrands[0]
                  : selectedDeviceBrands.length
                    ? "已选 " + selectedDeviceBrands.length + " 家"
                    : "设备公司"}
              </span>
              <ChevronDown className="size-3.5 shrink-0" />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                collisionPadding={10}
                sideOffset={6}
                className={panel}
                aria-label="筛选设备公司"
              >
                <div className="flex items-center justify-between">
                  <strong>设备公司 · 可多选</strong>
                  <Button variant="ghost" size="sm" onClick={() => onDeviceBrandsChange([])}>
                    清空
                  </Button>
                </div>
                <Input
                  type="search"
                  placeholder="搜索设备公司"
                  aria-label="搜索设备公司"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <div className="overflow-y-auto overscroll-contain">
                  {brands.map(({ brand, count }) => {
                    const checked = selectedDeviceBrands.includes(brand);
                    return (
                      <button
                        key={brand}
                        aria-pressed={checked}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted aria-pressed:bg-primary/5 aria-pressed:text-primary"
                        onClick={() =>
                          onDeviceBrandsChange(
                            checked
                              ? selectedDeviceBrands.filter((b) => b !== brand)
                              : [...selectedDeviceBrands, brand],
                          )
                        }
                      >
                        <span className="grid size-4 shrink-0 place-items-center rounded border">
                          {checked && <Check className="size-3" />}
                        </span>
                        {brand}
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                          {count} 家
                        </span>
                      </button>
                    );
                  })}
                  {!brands.length && (
                    <p className="p-3 text-center text-muted-foreground">暂无匹配公司</p>
                  )}
                </div>
                <Popover.Close asChild>
                  <Button size="sm">完成</Button>
                </Popover.Close>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
        {(selectedPackageCode || selectedDeviceBrands.length > 0) && (
          <Button
            variant="ghost"
            size="icon-sm"
            title="清除套餐和公司筛选"
            aria-label="清除套餐和公司筛选"
            onClick={() => {
              onDeviceBrandsChange?.([]);
              onPackageChange?.("");
            }}
          >
            <X />
          </Button>
        )}
      </div>
    </>
  );
}
