import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CHINA_PROVINCES, citiesForProvince } from "@/lib/china-regions";
import { hospitalTypes, institutionTypes, levels } from "@/features/customers/formOptions";
import { createHospital } from "@/features/hospitals/api";
import { searchHospitalsForSurvey, type HospitalSearchOption } from "../hospital-prefill";

export function NewClientDialog({ name, collector, onCancel, onCreated }: {
  name: string;
  collector: string;
  onCancel: () => void;
  onCreated: (client: HospitalSearchOption) => void;
}) {
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [type, setType] = useState("");
  const [level, setLevel] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const institution = institutionTypes.includes(type);
  const fields = [
    { label: "省份", value: province, options: CHINA_PROVINCES, change: (value: string) => {
      setProvince(value);
      setCity("");
    } },
    { label: "城市", value: city, options: province ? citiesForProvince(province) : [], change: setCity },
    { label: "客户类型", value: type, options: [...hospitalTypes, ...institutionTypes], change: setType },
    ...(institution ? [] : [{ label: "医院级别", value: level, options: levels, change: setLevel }]),
  ];
  async function create() {
    setSaving(true);
    setError("");
    try {
      const matches = await searchHospitalsForSurvey(name);
      if (matches.error) return setError(matches.error);
      const existing = matches.items.find((item) => item.name === name &&
        (!province || !city || (item.province === province && item.city === city)));
      if (existing) return setError("已有同名客户，请返回选择或补充省市");
      const res = await createHospital({
        name, province, city, type, level: institution ? "不适用" : level,
        status: fields.every((field) => field.value) ? "active" : "pending",
      });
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
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>新建客户</DialogTitle>
          <DialogDescription>仅凭名称即可建档，其他资料可稍后补全。取消发放仍会保留客户档案。</DialogDescription>
        </DialogHeader>
        <p className="break-words font-medium">{name}</p>
        <p className="text-sm text-muted-foreground">分配给{collector}</p>
        <div className="grid grid-cols-2 gap-3">
          {fields.map(({ label, value, options, change }) => (
            <label key={label} className="space-y-1 text-sm">{label}
              <select className="block h-9 w-full rounded-md border bg-background px-2" value={value}
                disabled={saving || !options.length} onChange={(e) => change(e.target.value)}>
                <option value="">待补全</option>
                {options.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>取消</Button>
          <Button type="button" disabled={saving || !name.trim()} onClick={create}>
            {saving ? "创建中…" : "创建并分配"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
