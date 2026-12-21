import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createHospital } from "@/features/hospitals/api";
import { searchHospitalsForSurvey, type HospitalSearchOption } from "../hospital-prefill";

export function NewClientDialog({ name, collector, onCancel, onCreated }: {
  name: string;
  collector: string;
  onCancel: () => void;
  onCreated: (client: HospitalSearchOption) => void;
}) {
  const [value, setValue] = useState(name);
  const customerName = value.trim();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!customerName || saving) return;
    setSaving(true);
    setError("");
    try {
      const matches = await searchHospitalsForSurvey(customerName);
      if (matches.error) return setError(matches.error);
      if (matches.items.some((item) => item.name === customerName)) {
        return setError("已有同名客户，请返回搜索并选择");
      }
      const res = await createHospital({ name: customerName, status: "pending" });
      if (!res.hospital) return setError(res.error || "创建失败，请稍后重试");
      onCreated(res.hospital);
    } catch {
      setError("创建失败，请重新搜索客户");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onCancel(); }}>
      <DialogContent className="gap-5 p-5 sm:max-w-md sm:p-6" showCloseButton={!saving}>
        <DialogHeader className="pr-7">
          <DialogTitle>新建客户</DialogTitle>
          <DialogDescription>仅需客户名称，其余资料由采集员补充。</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="new-client-name">客户名称</Label>
          <Input id="new-client-name" value={value} disabled={saving} maxLength={200}
            onChange={(event) => { setValue(event.target.value); setError(""); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void create();
              }
            }} />
          <p className="break-words text-sm text-muted-foreground">分配给 <span className="font-medium text-foreground">{collector}</span></p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="space-y-3 border-t pt-4">
          <p className="text-xs text-muted-foreground">建档后即使取消发放，客户档案也会保留。</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>取消</Button>
            <Button type="button" disabled={saving || !customerName} onClick={create}>
              {saving ? "创建中…" : "创建并分配"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
