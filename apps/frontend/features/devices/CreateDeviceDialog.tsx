import { useEffect, useState } from "react";
import { Cpu, Loader2 } from "lucide-react";
import { createDeviceGlobal } from "./api";
import { listHospitals } from "@/features/hospitals/api";
import { DEVICE_USAGE_LOCATION_OPTIONS } from "@/lib/hospital-archive";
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
  showForm,
  setShowForm,
  brandOptions,
  onCreated,
}: {
  showForm: boolean;
  setShowForm: (open: boolean) => void;
  brandOptions: string[];
  onCreated: () => void;
}) {
  const [formError, setFormError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [hospitals, setHospitals] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({
    hospitalId: "",
    brand: "迈瑞",
    category: "immuno",
    model: "",
    serialNo: "",
    status: "active",
    installedAt: "",
    enabledAt: "",
    usageLocation: "",
    reagentBrand: "",
    monthlySampleVolume: "",
    deptHead: "",
    channelCsa: "",
    remark: "",
  });

  useEffect(() => {
    listHospitals({ page: 1, pageSize: 200 }).then((res) => {
      setHospitals((res.items || []).map((h) => ({ id: h.id, name: h.name })));
    });
  }, []);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.hospitalId || !form.model.trim()) {
      setFormError("请选择医院并填写机型");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await createDeviceGlobal({
        hospitalId: Number(form.hospitalId),
        brand: form.brand.trim() || "迈瑞",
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
      });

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
    setForm({
      hospitalId: "",
      brand: "迈瑞",
      category: "immuno",
      model: "",
      serialNo: "",
      status: "active",
      installedAt: "",
      enabledAt: "",
      usageLocation: "",
      reagentBrand: "",
      monthlySampleVolume: "",
      deptHead: "",
      channelCsa: "",
      remark: "",
    });
    onCreated();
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
            <DialogTitle>新建设备</DialogTitle>
            <DialogDescription>选择医院并填写设备信息</DialogDescription>
          </div>
        </DialogHeader>
        <form onSubmit={onCreate} className="flex min-h-0 flex-col">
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
                    <SelectTrigger>
                      <SelectValue placeholder="选择医院" />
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
                  <Select
                    value={form.usageLocation || undefined}
                    onValueChange={(v) => setForm((f) => ({ ...f, usageLocation: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择使用位置" />
                    </SelectTrigger>
                    <SelectContent>
                      {DEVICE_USAGE_LOCATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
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
