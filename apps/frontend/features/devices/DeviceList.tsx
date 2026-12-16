import { Loader2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Device } from "./api";
import { DeviceStatusBadge } from "./DeviceStatusBadge";

const categoryLabel: Record<string, string> = {
  biochem: "生化",
  immuno: "免疫",
  hematology: "血液",
  coag: "凝血",
  urine: "尿沉渣",
};

const layout = "grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-4 gap-y-3 px-4 @min-[700px]/devices:grid-cols-[1.2fr_1fr_0.65fr_4rem_8rem_2.5rem]";

type Props = {
  items: Device[];
  loading: boolean;
  onEdit: (device: Device) => void;
  onDelete: (id: string) => void;
};

export function DeviceList({ items, loading, onEdit, onDelete }: Props) {
  return (
    <div className="@container/devices overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="hidden border-b bg-muted/60 text-xs font-medium text-muted-foreground @min-[700px]/devices:block">
        <div className={`${layout} py-3`}>
          <span>医院与位置</span>
          <span>机型与序列号</span>
          <span>品牌与产线</span>
          <span>状态</span>
          <span>安装与到期日期</span>
          <span className="text-center">操作</span>
        </div>
      </div>
      {loading || !items.length ? (
        <div className="grid h-32 place-items-center text-sm text-muted-foreground" role="status">
          {loading ? <Loader2 aria-label="加载中" className="size-5 animate-spin" /> : "暂无设备"}
        </div>
      ) : (
        <ul className="divide-y text-sm">
          {items.map((device) => (
            <li key={device.id} className={`${layout} relative group py-3.5 [overflow-wrap:anywhere] transition-colors hover:bg-primary/5`}>
              <div>
                <button type="button" onClick={() => onEdit(device)}
                  className="cursor-pointer text-left font-semibold group-hover:text-primary after:absolute after:inset-0 after:z-[1] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary"
                  aria-label={`编辑设备 ${device.hospitalName || ""} ${device.model} ${device.serialNo || ""}`}>
                  {device.hospitalName || "医院名称未填"}
                </button>
                <div className="mt-1 text-xs text-muted-foreground">{device.usageLocation || "位置未填"}</div>
              </div>
              <div>
                <div className="font-medium">{device.model}</div>
                <div className="mt-1 font-mono text-xs text-muted-foreground">SN {device.serialNo || "—"}</div>
              </div>
              <div>
                <Badge variant="outline" className={device.brand === "迈瑞" ? "border-primary/15 bg-primary/5 text-primary" : ""}>
                  {device.brand || "竞品"}
                </Badge>
                <div className="mt-1 text-xs text-muted-foreground">
                  {categoryLabel[device.category] || device.category}
                </div>
              </div>
              <div className="max-w-max whitespace-nowrap @max-[700px]/devices:col-start-2 @max-[700px]/devices:row-start-1">
                <DeviceStatusBadge status={device.status} />
              </div>
              <div className="space-y-1 text-xs whitespace-nowrap tabular-nums">
                <div><span className="mr-2 text-muted-foreground">安装</span>{device.installedAt || "—"}</div>
                <div><span className="mr-2 text-muted-foreground">到期</span>{device.enabledAt || "—"}</div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="relative z-10 justify-self-end text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                title="删除设备"
                aria-label={`删除设备 ${device.model} ${device.serialNo || ""}`}
                onClick={() => onDelete(device.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
