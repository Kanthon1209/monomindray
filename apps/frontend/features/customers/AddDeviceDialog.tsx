import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { deviceLabel } from "@/features/customers/presentation";
import { categoryLabel, categories } from "@/features/customers/formOptions";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { CustomersState } from "./useCustomers";

export function AddDeviceDialog({ state }: { state: CustomersState }) {
  const {
    addDeviceOpen,
    setAddDeviceOpen,
    deviceMode,
    setDeviceMode,
    poolKeyword,
    setPoolKeyword,
    poolLoading,
    pool,
    hospitalDevicesIds,
    selectedPoolId,
    setSelectedPoolId,
    saving,
    onAttachExisting,
    onCreateDevice,
    deviceForm,
    setDeviceForm,
  } = state;
  return (
    <>
      <Dialog
        open={addDeviceOpen}
        onOpenChange={(open) => {
          if (!saving) setAddDeviceOpen(open);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
            <DialogTitle>添加设备</DialogTitle>
            <DialogDescription>关联已有设备或录入新设备。</DialogDescription>
          </DialogHeader>

          <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            <div className="flex gap-1 rounded-xl border bg-muted/50 p-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="flex-1 aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-xs"
                aria-pressed={deviceMode === "pick"}
                disabled={saving}
                onClick={() => setDeviceMode("pick")}
              >
                已有设备
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="flex-1 aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-xs"
                aria-pressed={deviceMode === "create"}
                disabled={saving}
                onClick={() => setDeviceMode("create")}
              >
                新建设备
              </Button>
            </div>

            {deviceMode === "pick" ? (
              <div className="space-y-3">
                <Input
                  placeholder="搜索品牌 / 型号 / 序列号 / 客户"
                  value={poolKeyword}
                  onChange={(e) => setPoolKeyword(e.target.value)}
                />
                <div className="max-h-64 overflow-auto rounded-xl border">
                  {poolLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  ) : pool.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      未找到设备实例，可切换到「新建设备」
                    </p>
                  ) : (
                    <ul className="divide-y">
                      {pool.map((d) => {
                        const already = hospitalDevicesIds.has(d.id);
                        const selected = selectedPoolId === d.id;
                        return (
                          <li key={d.id}>
                            <button
                              type="button"
                              disabled={already}
                              className={`flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50 ${
                                selected ? "bg-muted" : ""
                              }`}
                              onClick={() => setSelectedPoolId(d.id)}
                            >
                              <span className="font-medium">{deviceLabel(d)}</span>
                              <span className="text-xs text-muted-foreground">
                                {categoryLabel[d.category] || d.category}
                                {already ? " · 已在本院" : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                <DialogFooter className="gap-2 sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setAddDeviceOpen(false)}>
                    取消
                  </Button>
                  <Button
                    type="button"
                    disabled={!selectedPoolId || saving}
                    onClick={onAttachExisting}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    关联到本院
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <form onSubmit={onCreateDevice} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>品牌</Label>
                    <Input
                      value={deviceForm.brand}
                      onChange={(e) => setDeviceForm({ ...deviceForm, brand: e.target.value })}
                      placeholder="迈瑞 / 罗氏 / …"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>类别</Label>
                    <Select
                      value={deviceForm.category}
                      onValueChange={(v) => setDeviceForm({ ...deviceForm, category: v })}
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
                  <div className="space-y-1.5">
                    <Label>型号</Label>
                    <Input
                      required
                      value={deviceForm.model}
                      onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                      placeholder="如 CL-8000"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>序列号（可选）</Label>
                    <Input
                      value={deviceForm.serialNo}
                      onChange={(e) =>
                        setDeviceForm({
                          ...deviceForm,
                          serialNo: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2 sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setAddDeviceOpen(false)}>
                    取消
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    创建并关联
                  </Button>
                </DialogFooter>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
