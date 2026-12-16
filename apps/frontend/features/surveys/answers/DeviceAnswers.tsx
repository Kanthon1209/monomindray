"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { fetchAssayTree, type AssayTreeNode } from "@/features/assays/api";
import {
  DEVICE_SUB_FIELD_LABELS,
  deviceSummaryLine,
  leafItemsUnderLine,
  normalizeDeviceBlockAnswer,
  normalizeDeviceSubFieldOrder,
} from "@/features/devices/deviceBlock";

export function DeviceAnswers({ value, order }: { value: unknown; order?: string[] }) {
  const { devices } = normalizeDeviceBlockAnswer(value);
  const keys = normalizeDeviceSubFieldOrder(order);
  const [tree, setTree] = useState<AssayTreeNode[]>([]);

  useEffect(() => {
    let active = true;
    void fetchAssayTree().then(({ items }) => {
      if (active && items) setTree(items);
    });
    return () => { active = false; };
  }, []);

  if (!devices.length) return <p className="text-muted-foreground">暂无设备</p>;

  return (
    <div className="space-y-2">
      {devices.map((row, index) => {
        const line = tree.find((node) => node.code === row.assayLineCode);
        const names = new Map(
          leafItemsUnderLine(tree, row.assayLineCode).map((item) => [item.code, item.name]),
        );
        return (
          <details key={index} className="group rounded-lg border">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-3 hover:bg-muted/50">
              <span className="shrink-0 rounded bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                设备 {index + 1}
              </span>
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                {deviceSummaryLine(row, tree)}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
            </summary>
            <dl className="grid grid-cols-1 gap-x-5 gap-y-4 border-t px-4 py-4 sm:grid-cols-2">
              {keys.map((key) => (
                <div key={key} className={key === "itemCodes" ? "col-span-full" : "min-w-0"}>
                  <dt className="text-xs text-muted-foreground">{DEVICE_SUB_FIELD_LABELS[key]}</dt>
                  <dd className="mt-1 font-medium wrap-anywhere">
                    {key === "itemCodes" ? (
                      <div className="flex flex-wrap gap-1.5">
                        {row.itemCodes.length ? row.itemCodes.map((code, i) => (
                          <span key={i} className="rounded-md bg-muted px-2 py-1 text-xs">
                            {names.get(code) || code}
                          </span>
                        )) : "—"}
                      </div>
                    ) : (key === "assayLineCode" ? line?.name || row[key] : row[key]) || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        );
      })}
    </div>
  );
}
