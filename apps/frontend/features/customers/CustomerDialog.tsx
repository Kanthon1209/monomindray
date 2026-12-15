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
import { Tabs } from "radix-ui";
import { Building2, MapPin, NotebookPen, Monitor, Plus, Loader2, Trash2 } from "lucide-react";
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
    profileLoading,
    devicesLoading,
    devices,
    onDeleteDevice,
    saving,
  } = state;
  return (
    <>
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!saving) closeDialog(open);
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(48rem,calc(100vw-2rem))]">
          <DialogHeader className="flex-row items-center gap-3 border-b px-5 py-4 pr-12 text-left">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Building2 className="size-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <DialogTitle>{editingId ? "编辑客户" : "新增客户"}</DialogTitle>
              <DialogDescription className="truncate">
                {editingId ? form.name || "客户档案" : "保存资料后可添加装机设备"}
              </DialogDescription>
            </div>
          </DialogHeader>
          {error && (
            <p role="alert" className="bg-destructive/5 px-5 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Tabs.Root defaultValue="profile" className="flex min-h-0 flex-col">
            {editingId && (
              <Tabs.List
                aria-label="客户档案"
                className="flex shrink-0 gap-5 border-b px-5 text-sm [&_button]:border-b-2 [&_button]:border-transparent [&_button]:py-3 [&_button]:font-medium [&_button]:text-muted-foreground [&_button[data-state=active]]:border-primary [&_button[data-state=active]]:text-primary"
              >
                <Tabs.Trigger value="profile">客户资料</Tabs.Trigger>
                <Tabs.Trigger disabled={saving} value="devices" className="flex items-center gap-2">
                  <Monitor className="size-4" />
                  装机设备{" "}
                  <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
                    {devicesLoading ? "…" : devices.length}
                  </span>
                </Tabs.Trigger>
              </Tabs.List>
            )}
            <Tabs.Content
              value="profile"
              className="flex min-h-0 flex-col data-[state=inactive]:hidden"
            >
              {profileLoading ? (
                <div className="grid h-48 place-items-center">
                  <Loader2 aria-label="正在加载客户资料" className="animate-spin" />
                </div>
              ) : (
                <form onSubmit={onSubmit} className="flex max-h-full min-h-0 flex-col">
                  <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 [&_label]:text-xs [&_label]:text-muted-foreground [&_input]:shadow-none [&_button]:shadow-none">
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold">
                          <Building2 className="size-4 text-primary" />
                          基本信息
                        </h3>
                        <div
                          role="group"
                          aria-label="客户类别"
                          className="flex rounded-lg bg-muted p-1"
                        >
                          {(["hospital", "institution"] as const).map((k) => (
                            <button
                              type="button"
                              key={k}
                              aria-pressed={form.kind === k}
                              className="rounded-md px-4 py-1 text-xs font-medium text-muted-foreground aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-xs"
                              onClick={() => {
                                if (form.kind !== k) setForm((prev) => withKind(prev, k));
                              }}
                            >
                              {k === "hospital" ? "医院" : "机构"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 [&>div]:min-w-0">
                        <div className="space-y-1.5 col-span-2 sm:col-span-4">
                          <Label htmlFor="customer-name">
                            客户名称 <span className="text-primary">*</span>
                          </Label>
                          <Input
                            id="customer-name"
                            placeholder="输入客户全称"
                            required
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                          />
                        </div>
                        <div className="col-span-2 space-y-1.5">
                          <Label>状态</Label>
                          <Select
                            value={form.status}
                            onValueChange={(v) => setForm({ ...form, status: v })}
                          >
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
                        {form.kind === "hospital" ? (
                          <div className="space-y-1.5 sm:col-span-2">
                            <Label>级别</Label>
                            <Select
                              value={form.level}
                              onValueChange={(v) => setForm({ ...form, level: v })}
                            >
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
                        <div
                          className={
                            form.kind === "hospital"
                              ? "space-y-1.5 sm:col-span-2"
                              : "col-span-2 space-y-1.5 sm:col-span-3"
                          }
                        >
                          <Label>类型</Label>
                          <Select
                            value={form.type}
                            onValueChange={(v) => setForm({ ...form, type: v })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(form.kind === "institution" ? institutionTypes : hospitalTypes).map(
                                (t) => (
                                  <SelectItem key={t} value={t}>
                                    {t}
                                  </SelectItem>
                                ),
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                        <div
                          className={
                            form.kind === "hospital"
                              ? "col-span-2 space-y-1.5"
                              : "col-span-2 space-y-1.5 sm:col-span-3"
                          }
                        >
                          <Label>客户阶段</Label>
                          <Select
                            value={form.customerStage || undefined}
                            onValueChange={(v) => setForm({ ...form, customerStage: v })}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="选择客户阶段" />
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
                      </div>
                    </section>
                    <section className="space-y-3 border-t pt-4">
                      <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <MapPin className="size-4 text-primary" />
                        所在地区
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-3 [&>div]:min-w-0">
                        <div className="space-y-1.5">
                          <Label>
                            省份 <span className="text-primary">*</span>
                          </Label>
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
                                  exactKnown &&
                                  cities.length > 0 &&
                                  prev.city &&
                                  !cities.includes(prev.city);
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
                          <Label>
                            城市 <span className="text-primary">*</span>
                          </Label>
                          <ComboboxInput
                            required
                            placeholder="选择或输入城市"
                            value={form.city}
                            options={cityOptions}
                            onChange={(city) =>
                              setForm((prev) => {
                                if (city === prev.city) return prev;
                                const districts = districtsForCity(prev.province, city, pca);
                                const exactKnown =
                                  districts.length > 0 && cityOptions.includes(city);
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
                        <div className="space-y-1.5 sm:col-span-3">
                          <Label htmlFor="customer-address">详细地址</Label>
                          <Input
                            id="customer-address"
                            placeholder="街道、门牌号等"
                            value={form.address}
                            onChange={(e) => setForm({ ...form, address: e.target.value })}
                          />
                        </div>
                      </div>
                    </section>
                    <section className="space-y-3 border-t pt-4">
                      <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <NotebookPen className="size-4 text-primary" />
                        跟进记录
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(["pendingIssues", "remark"] as const).map((key) => (
                          <div className="space-y-1.5" key={key}>
                            <Label htmlFor={key}>
                              {key === "remark" ? "备注" : "待解决问题与需求"}
                            </Label>
                            <textarea
                              id={key}
                              rows={2}
                              className="block w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
                              placeholder={key === "remark" ? "补充客户信息" : "记录客户需求"}
                              value={form[key]}
                              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                  <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t bg-muted/25 px-5 py-3">
                    <Button
                      type="button"
                      disabled={saving}
                      variant="outline"
                      onClick={() => closeDialog(false)}
                    >
                      取消
                    </Button>
                    <Button type="submit" disabled={saving}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {editingId ? "保存" : "创建并继续"}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </Tabs.Content>
            {editingId && (
              <Tabs.Content value="devices" className="min-h-0 overflow-y-auto p-5">
                <div className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">装机设备</div>
                      <div className="text-xs text-muted-foreground">选择已有设备或新增设备。</div>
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
                      <TableHeader className="bg-muted/50">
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
                                variant="ghost"
                                className="text-muted-foreground hover:text-destructive"
                                aria-label={`删除设备${d.model}`}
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
              </Tabs.Content>
            )}
          </Tabs.Root>
        </DialogContent>
      </Dialog>
    </>
  );
}
