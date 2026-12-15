import { Badge } from "@/components/ui/badge";

export function DeviceStatusBadge({ status }: { status: string }) {
  if (status === "active") return <Badge variant="success">在用</Badge>;
  if (status === "maintenance") return <Badge variant="warning">维护</Badge>;
  return <Badge variant="secondary">停用</Badge>;
}
