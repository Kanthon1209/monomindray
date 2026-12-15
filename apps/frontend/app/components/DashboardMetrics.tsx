import { useMemo } from "react";
import { Building2, MonitorCheck, HeartHandshake, Layers3 } from "lucide-react";
import type { Hospital } from "@/lib/types";
import { resolveCustomerStageKey } from "./CityStageCardsOverlay";

function rate(value: number, total: number) {
  return total ? `${((100 * value) / total).toFixed(1)}%` : "—";
}

export function DashboardMetrics({
  hospitals,
  scope,
  loading,
}: {
  hospitals: Hospital[];
  scope: string;
  loading: boolean;
}) {
  const metrics = useMemo(() => {
    let devices = 0,
      installed = 0,
      satisfied = 0,
      recognized = 0;
    for (const hospital of hospitals) {
      devices += hospital.deviceCount;
      if (hospital.deviceCount > 0) installed++;
      const stage = resolveCustomerStageKey(hospital);
      if (stage === "客户满意" || stage === "客户认可") satisfied++;
      if (stage === "客户认可") recognized++;
    }
    const total = hospitals.length;
    return [
      {
        label: "档案客户",
        icon: Building2,
        value: total.toLocaleString("zh-CN"),
        note: scope,
        color: "bg-white/15 text-white",
      },
      {
        label: "设备总数",
        icon: Layers3,
        value: devices.toLocaleString("zh-CN"),
        note: installed ? `已装机客户平均 ${(devices / installed).toFixed(1)} 台` : "暂无装机记录",
        color: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
      },
      {
        label: "装机客户占比",
        icon: MonitorCheck,
        ratio: total ? installed / total : 0,
        value: rate(installed, total),
        note: `已装机 ${installed} 家`,
        color: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
      },
      {
        label: "满意及以上占比",
        icon: HeartHandshake,
        ratio: total ? satisfied / total : 0,
        value: rate(satisfied, total),
        note: `满意 ${satisfied - recognized} · 认可 ${recognized}`,
        color: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      },
    ];
  }, [hospitals, scope]);

  return (
    <dl
      aria-label="当前筛选结果"
      aria-busy={loading}
      className="grid shrink-0 grid-cols-2 gap-2 md:grid-cols-4 xl:gap-3"
    >
      {metrics.map(({ label, value, note, ratio, icon: Icon, color }, index) => (
        <div
          key={label}
          className={`relative min-w-0 overflow-hidden rounded-xl border px-3 py-2 shadow-xs lg:pr-15 xl:pl-4 xl:py-3 ${index ? "bg-card" : "border-transparent bg-linear-to-br from-[#d32632] to-[#a00f23] text-white"}`}
        >
          <dt
            className={`flex items-center gap-2 text-xs font-medium ${index ? "text-muted-foreground" : "text-white/90"}`}
          >
            <span
              aria-hidden="true"
              className={`absolute right-3 top-1/2 hidden -translate-y-1/2 place-items-center rounded-full size-11 lg:grid ${color}`}
            >
              {ratio !== undefined && !loading && (
                <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 40 40">
                  <circle
                    cx="20"
                    cy="20"
                    r="18"
                    strokeWidth="3"
                    stroke="currentColor"
                    fill="none"
                    pathLength="100"
                    strokeDasharray={`${100 * ratio} 100`}
                  />
                </svg>
              )}
              <Icon size={18} />
            </span>
            {label}
          </dt>
          <dd className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums lg:text-2xl">
            {loading ? "—" : value}
            {!loading && index < 2 && (
              <span className="ml-1 text-xs font-normal opacity-80">{index ? "台" : "家"}</span>
            )}
          </dd>
          <dd
            title={note}
            className={`truncate text-[11px] xl:text-xs ${index ? "text-muted-foreground" : "text-white/85"}`}
          >
            {loading ? "加载中…" : note}
          </dd>
        </div>
      ))}
    </dl>
  );
}
