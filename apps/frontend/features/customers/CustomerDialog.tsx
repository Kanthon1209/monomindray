import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  withKind,
  type CustomerKind,
  levels,
  institutionTypes,
  hospitalTypes,
  categoryLabel,
} from "@/features/customers/formOptions";
import { Input } from "@/components/ui/input";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { citiesForProvince, CHINA_PROVINCES, districtsForCity } from "@/lib/china-regions";
import { CUSTOMER_STAGE_OPTIONS } from "@/lib/hospital-archive";
import { Button } from "@/components/ui/button";
import { Plus, Loader2, Trash2 } from "lucide-react";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import type { CustomersState } from "./useCustomers";

export function CustomerDialog({ state }: { state: CustomersState }) {
  const {
    dialogOpen,
    closeDialog,
    editingId,
    onSubmit,
    error,
    form,
    setForm,
    provinceOptions,
    cityOptions,
    pca,
    districtOptions,
    openAddDevice,
    devicesLoading,
    devices,
    onDeleteDevice,
    saving,
  } = state;
  return (
    <>
      <Dialog open={dialogOpen} onOpenChange={closeDialog}>
        <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-10">
            <DialogTitle>{editingId ? "编辑客户" : "新增客户"}</DialogTitle>
            <DialogDescription>
              {editingId
                ? "修改客户信息，并从已有设备实例中关联装机。"
                : "填写医院或机构的基础信息，保存后可继续添加设备。"}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={onSubmit}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-5"
          >
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>客户类别</Label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => setForm((prev) => withKind(prev, v as CustomerKind))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hospital">医院</SelectItem>
                    <SelectItem value="institution">机构</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>客户名称</Label>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>省份</Label>
                <ComboboxInput
                  required
                  placeholder="选择或输入省份"
                  value={form.province}
                  options={provinceOptions}
                  onChange={(province) =>
                    setForm((prev) => {
                      if (province === prev.province) return prev;
                      const cities = citiesForProvince(province);
                      // 仅在选中完整已知省时，清掉不兼容的城市；输入过程中保留
                      const exactKnown = CHINA_PROVINCES.includes(province);
                      const cityCleared =
                        exactKnown && cities.length > 0 && prev.city && !cities.includes(prev.city);
                      return {
                        ...prev,
                        province,
                        city: cityCleared ? "" : prev.city,
                        district: cityCleared ? "" : prev.district,
                      };
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>城市</Label>
                <ComboboxInput
                  required
                  placeholder="选择或输入城市"
                  value={form.city}
                  options={cityOptions}
                  onChange={(city) =>
                    setForm((prev) => {
                      if (city === prev.city) return prev;
                      const districts = districtsForCity(prev.province, city, pca);
                      const exactKnown = districts.length > 0 && cityOptions.includes(city);
                      const districtCleared =
                        exactKnown &&
                        prev.district &&
                        districts.length > 0 &&
                        !districts.includes(prev.district);
                      return {
                        ...prev,
                        city,
                        district: districtCleared ? "" : prev.district,
                      };
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>区县</Label>
                <ComboboxInput
                  placeholder={
                    form.city
                      ? districtOptions.length
                        ? "选择或输入区县"
                        : "输入区县"
                      : "请先选择城市"
                  }
                  value={form.district}
                  options={districtOptions}
                  onChange={(district) => setForm({ ...form, district })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>地址</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
              {form.kind === "hospital" ? (
                <div className="space-y-1.5">
                  <Label>级别</Label>
                  <Select value={form.level} onValueChange={(v) => setForm({ ...form, level: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {levels.map((l) => (
                        <SelectItem key={l} value={l}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label>类型</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(form.kind === "institution" ? institutionTypes : hospitalTypes).map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>状态</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">运营中</SelectItem>
                    <SelectItem value="pending">待确认</SelectItem>
                    <SelectItem value="inactive">停用</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>客户所在阶段</Label>
                <Select
                  value={form.customerStage || undefined}
                  onValueChange={(v) => setForm({ ...form, customerStage: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="系统预设阶段（可选）" />
                  </SelectTrigger>
                  <SelectContent>
                    {CUSTOMER_STAGE_OPTIONS.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>客户端待解决问题及需求</Label>
                <Input
                  value={form.pendingIssues}
                  placeholder="自由文本"
                  onChange={(e) => setForm({ ...form, pendingIssues: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>备注</Label>
                <Input
                  value={form.remark}
                  onChange={(e) => setForm({ ...form, remark: e.target.value })}
                />
              </div>
            </div>

            {editingId ? (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium">装机设备</div>
                    <div className="text-xs text-muted-foreground">
                      从已有设备实例中选择；没有则即时创建。
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={openAddDevice}>
                    <Plus className="h-4 w-4" />
                    添加设备
                  </Button>
                </div>
                {devicesLoading ? (
                  <div className="flex justify-center py-6">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : devices.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">暂无设备</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>品牌</TableHead>
                        <TableHead>型号</TableHead>
                        <TableHead>序列号</TableHead>
                        <TableHead>类别</TableHead>
                        <TableHead className="text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {devices.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell>{d.brand}</TableCell>
                          <TableCell>{d.model}</TableCell>
                          <TableCell>{d.serialNo || "-"}</TableCell>
                          <TableCell>{categoryLabel[d.category] || d.category}</TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => onDeleteDevice(d.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            ) : null}

            <DialogFooter className="sticky bottom-0 z-10 -mx-4 gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-5 sm:justify-end sm:px-5 [&>button]:w-full sm:[&>button]:w-auto">
              <Button type="button" variant="outline" onClick={() => closeDialog(false)}>
                取消
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {editingId ? "保存" : "创建并继续"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
