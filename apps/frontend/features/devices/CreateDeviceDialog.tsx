import { useEffect, useState } from "react";
import { Cpu, Loader2 } from "lucide-react";
import { DeviceAssays } from "./DeviceAssays";
import { createDeviceGlobal, updateDevice, type Device } from "./api";
import { listHospitals } from "@/features/hospitals/api";
import {
  DEVICE_USAGE_LOCATION_OPTIONS,
  DEVICE_SERVICE_EVALUATION_OPTIONS,
} from "@/lib/hospital-archive";
import { filterOptions } from "@/lib/mock-data";
import { Button } from "@/components/ui/button";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { DateMaskInput } from "@/components/ui/date-mask-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
const categories = filterOptions.deviceCategory.filter((x) => x.value !== "all");
export function CreateDeviceDialog({
  device,
  showForm,
  setShowForm,
  brandOptions,
  onSaved,
}: {
  device: Device | null;
  showForm: boolean;
  setShowForm: (open: boolean) => void;
  brandOptions: string[];
  onSaved: () => void;
}) {
  const [formError, setFormError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [hospitals, setHospitals] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({
    hospitalId: device?.hospitalId ?? "",
    brand: device?.brand ?? "迈瑞",
    category: device?.category || "immuno",
    model: device?.model ?? "",
    serialNo: device?.serialNo ?? "",
    status: device?.status || "active",
    installedAt: device?.installedAt ?? "",
    enabledAt: device?.enabledAt ?? "",
    usageLocation: device?.usageLocation ?? "",
    reagentBrand: device?.reagentBrand ?? "",
    monthlySampleVolume: device?.monthlySampleVolume ?? "",
    deptHead: device?.deptHead ?? "",
    channelCsa: device?.channelCsa ?? "",
    remark: device?.remark ?? "",
    serviceEvaluation: device?.serviceEvaluation ?? "",
    assayLineCode: device?.assayLineCode ?? "",
    itemCodes: device?.itemCodes ?? [],
  });

  useEffect(() => {
    let active = true;
    async function loadHospitals() {
      const all = [];
      for (let page = 1; active; page++) {
        const res = await listHospitals({ page, pageSize: 200 });
        if (!active) return;
        if (res.error) throw new Error();
        all.push(...res.items.map(({ id, name }) => ({ id, name })));
        if (!res.items.length || all.length >= res.total) break;
      }
      if (device && !all.some((h) => h.id === device.hospitalId)) {
        all.unshift({ id: device.hospitalId, name: device.hospitalName || "当前医院" });
      }
      setHospitals(all);
    }
    void loadHospitals().catch(() => {
      if (active) setFormError("医院列表加载失败，请重新打开");
    });
    return () => {
      active = false;
    };
  }, [device]);

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.hospitalId || !form.model.trim()) {
      setFormError("请选择医院并填写机型");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        assayLineCode: form.assayLineCode || undefined,
        itemCodes: form.itemCodes,
        serviceEvaluation: form.serviceEvaluation || undefined,
        hospitalId: Number(form.hospitalId),
        brand: form.brand.trim() || device?.brand || "迈瑞",
        category: form.category,
        model: form.model.trim(),
        serialNo: form.serialNo.trim() || undefined,
        status: form.status,
        installedAt: form.installedAt || undefined,
        enabledAt: form.enabledAt || undefined,
        usageLocation: form.usageLocation.trim() || undefined,
        reagentBrand: form.reagentBrand.trim() || undefined,
        monthlySampleVolume: form.monthlySampleVolume.trim() || undefined,
        deptHead: form.deptHead.trim() || undefined,
        channelCsa: form.channelCsa.trim() || undefined,
        remark: form.remark.trim() || undefined,
      };
      const res = device
        ? await updateDevice(device.id, payload)
        : await createDeviceGlobal(payload);

      if (res.error) {
        setFormError(res.error);
        return;
      }
    } catch {
      setFormError("保存失败，请刷新后核对设备");
      return;
    } finally {
      setSaving(false);
    }
    setShowForm(false);
    onSaved();
  };

  return (
    <Dialog
      open={showForm}
      onOpenChange={(open) => {
        if (!saving) {
          setFormError(null);
          setShowForm(open);
        }
      }}
    >
      <DialogContent className="flex flex-col gap-0 overflow-hidden sm:max-w-[min(48rem,calc(100vw-2rem))]">
        <DialogHeader className="shrink-0 flex-row items-center gap-3 border-b px-5 py-4 pr-12">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Cpu className="size-5" />
          </div>
          <div className="space-y-1">
            <DialogTitle>{device ? "编辑设备" : "新建设备"}</DialogTitle>
            <DialogDescription>
              {device
                ? [device.hospitalName, device.model].filter(Boolean).join(" · ")
                : "选择医院并填写设备信息"}
            </DialogDescription>
          </div>
        </DialogHeader>
        <form onSubmit={onSave} className="flex min-h-0 flex-col">
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <fieldset
              disabled={saving}
              className="min-w-0 space-y-4 p-5 [&_label]:text-xs [&_label]:text-muted-foreground [&_input]:shadow-none [&_button]:shadow-none"
            >
              <h3 className="text-sm font-semibold">设备信息</h3>
              <div className="grid gap-3 sm:grid-cols-2 [&>div]:min-w-0">
                <div className="space-y-2 sm:col-span-2">
                  <Label>
                    医院 <span className="text-primary">*</span>
                  </Label>
                  <Select
                    value={form.hospitalId}
                    onValueChange={(v) => setForm((f) => ({ ...f, hospitalId: v }))}
                  >
                    <SelectTrigger aria-label="医院">
                      <SelectValue placeholder={device?.hospitalName || "选择医院"} />
                    </SelectTrigger>
                    <SelectContent>
                      {hospitals.map((h) => (
                        <SelectItem key={h.id} value={h.id}>
                          {h.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>所属公司</Label>
                  <ComboboxInput
                    value={form.brand}
                    options={brandOptions}
                    placeholder="输入或选择公司（可自定义）"
                    onChange={(v) => setForm((f) => ({ ...f, brand: v }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>产线</Label>
                  <Select
                    value={form.category}
                    onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>
                    机型 <span className="text-primary">*</span>
                  </Label>
                  <Input
                    value={form.model}
                    onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>序列号</Label>
                  <Input
                    value={form.serialNo}
                    onChange={(e) => setForm((f) => ({ ...f, serialNo: e.target.value }))}
                  />
                </div>
              </div>
              <h3 className="border-t pt-4 text-sm font-semibold">装机信息</h3>
              <div className="grid gap-3 sm:grid-cols-3 [&>div]:min-w-0">
                <div className="space-y-2">
                  <Label>安装日期</Label>
                  <DateMaskInput
                    label="安装日期"
                    value={form.installedAt}
                    onChange={(next) => setForm((f) => ({ ...f, installedAt: next }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>到期时间</Label>
                  <DateMaskInput
                    label="到期时间"
                    value={form.enabledAt}
                    onChange={(next) => setForm((f) => ({ ...f, enabledAt: next }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>使用位置</Label>
                  <ComboboxInput
                    value={form.usageLocation}
                    options={[...DEVICE_USAGE_LOCATION_OPTIONS]}
                    onChange={(v) => setForm((f) => ({ ...f, usageLocation: v }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>设备状态</Label>
                  <Select
                    value={form.status}
                    onValueChange={(status) => setForm((f) => ({ ...f, status }))}
                  >
                    <SelectTrigger aria-label="设备状态">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">在用</SelectItem>
                      <SelectItem value="maintenance">维护</SelectItem>
                      <SelectItem value="inactive">停用</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>客户服务评价</Label>
                  <Select
                    value={form.serviceEvaluation || "none"}
                    onValueChange={(v) =>
                      setForm((f) => ({ ...f, serviceEvaluation: v === "none" ? "" : v }))
                    }
                  >
                    <SelectTrigger aria-label="客户服务评价">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">未评价</SelectItem>
                      {DEVICE_SERVICE_EVALUATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DeviceAssays
                line={form.assayLineCode}
                codes={form.itemCodes}
                onChange={(assayLineCode, itemCodes) =>
                  setForm((f) => ({ ...f, assayLineCode, itemCodes }))
                }
              />
              <h3 className="border-t pt-4 text-sm font-semibold">使用与联系信息</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>试剂品牌</Label>
                  <Input
                    value={form.reagentBrand}
                    onChange={(e) => setForm((f) => ({ ...f, reagentBrand: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>月样本量</Label>
                  <Input
                    value={form.monthlySampleVolume}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        monthlySampleVolume: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>科室负责人</Label>
                  <Input
                    value={form.deptHead}
                    onChange={(e) => setForm((f) => ({ ...f, deptHead: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>渠道CSA</Label>
                  <Input
                    value={form.channelCsa}
                    onChange={(e) => setForm((f) => ({ ...f, channelCsa: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>备注</Label>
                <Input
                  value={form.remark}
                  onChange={(e) => setForm((f) => ({ ...f, remark: e.target.value }))}
                />
              </div>
            </fieldset>
          </div>
          <DialogFooter className="shrink-0 flex-row flex-wrap items-center justify-end border-t bg-card px-5 py-3">
            {formError && (
              <p role="alert" className="mr-auto text-sm text-destructive">
                {formError}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setFormError(null);
                setShowForm(false);
              }}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
