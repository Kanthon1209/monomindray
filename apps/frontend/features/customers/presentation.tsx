import { Badge } from "@/components/ui/badge";
import { type Device } from "@/features/devices/api";

export function statusBadge(status: string) {
  if (status === "active") return <Badge variant="success">运营中</Badge>;
  if (status === "pending") return <Badge variant="warning">待确认</Badge>;
  return <Badge variant="secondary">停用</Badge>;
}

export function deviceLabel(d: Device) {
  const parts = [d.brand, d.model, d.serialNo].filter(Boolean);
  const where = d.hospitalName ? ` · ${d.hospitalName}` : "";
  return `${parts.join(" / ")}${where}`;
}
