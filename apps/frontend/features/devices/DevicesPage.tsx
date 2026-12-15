"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Cpu,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import {
  createDeviceGlobal,
  deleteDevice,
  fetchDeviceBrandSuggestions,
  listAllDevices,
  type Device,
} from "@/features/devices/api";
import { listHospitals } from "@/features/hospitals/api";
import { DEVICE_USAGE_LOCATION_OPTIONS } from "@/lib/hospital-archive";
import { filterOptions } from "@/lib/mock-data";
import { DeviceList } from "./DeviceList";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageToolbar } from "@/components/mobile-data-list";

const pageSize = 25;
const categories = filterOptions.deviceCategory.filter((x) => x.value !== "all");

export default function DevicesPage() {
  const confirm = useConfirmDialog();
  const [items, setItems] = useState<Device[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const latestRequest = useRef(0);
  const [keyword, setKeyword] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [brandOptions, setBrandOptions] = useState<string[]>(["迈瑞", "罗氏", "雅培", "西门子", "贝克曼", "Ortho", "希森美康", "积水"]);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hospitals, setHospitals] = useState<
    { id: string; name: string }[]
  >([]);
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

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    setError(null);
    const res = await listAllDevices({
      keyword: keyword || undefined,
      brand: brandFilter === "all" ? undefined : brandFilter,
      category: categoryFilter === "all" ? undefined : categoryFilter,
      page,
      pageSize,
    });
    if (request !== latestRequest.current) return;
    if (!res.error && page > 1 && !res.items.length) {
      setPage(Math.max(1, Math.ceil(res.total / pageSize)));
      return;
    }
    if (res.error) setError(res.error);
    setItems(res.items);
    setTotal(res.total);
    setLoading(false);
  }, [keyword, brandFilter, categoryFilter, page]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetchDeviceBrandSuggestions("", 80);
      if (cancelled || res.error) return;
      if (res.items.length) setBrandOptions(res.items);
    })();
    return () => {
      cancelled = true;
    };
  }, []);


  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    listHospitals({ page: 1, pageSize: 200 }).then((res) => {
      setHospitals((res.items || []).map((h) => ({ id: h.id, name: h.name })));
    });
  }, []);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.hospitalId || !form.model.trim()) {
      setError("请选择医院并填写机型");
      return;
    }
    setSaving(true);
    setError(null);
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
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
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
    if (page === 1) await load();
    else setPage(1);
  };

  const onDelete = async (id: string) => {
    const ok = await confirm.ask({
      title: "删除设备",
      description: "确认删除该设备？此操作不可撤销。",
      confirmLabel: "删除",
    });
    if (!ok) return;
    const res = await deleteDevice(id);
    if (res.error) setError(res.error);
    else await load();
  };

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="gap-5 border-none bg-transparent py-0 shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <Cpu className="size-5 text-primary" />
              </div>
              <div>
                <CardTitle className="mb-1 text-lg leading-tight">设备管理</CardTitle>
                <CardDescription>
                  共 {total} 台设备
                </CardDescription>
              </div>
            </div>
            <PageToolbar>
              <Button
                variant="outline"
                size="icon"
                aria-label="刷新设备"
                className="h-10 w-10 shrink-0"
                onClick={load}
                disabled={loading}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
              <Button
                className="min-h-10 w-full sm:w-auto"
                onClick={() => setShowForm((v) => !v)}
              >
                {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
                {showForm ? "取消" : "新建设备"}
              </Button>
            </PageToolbar>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-[1_1_16rem]">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="bg-card pl-9"
                type="search"
                aria-label="搜索设备"
                placeholder="搜索医院、机型、序列号或品牌"
                value={keyword}
                onChange={(e) => {
                  setPage(1);
                  setKeyword(e.target.value);
                }}
              />
            </div>
            <Select value={brandFilter} onValueChange={(value) => {
              setPage(1);
              setBrandFilter(value);
            }}>
              <SelectTrigger className="flex-1 bg-card sm:w-36 sm:flex-none">
                <SelectValue placeholder="品牌" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部品牌</SelectItem>
                <SelectItem value="迈瑞">迈瑞</SelectItem>
                <SelectItem value="竞品">竞品（非迈瑞）</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={(value) => {
              setPage(1);
              setCategoryFilter(value);
            }}>
              <SelectTrigger className="flex-1 bg-card sm:w-36 sm:flex-none">
                <SelectValue placeholder="产线" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部产线</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {showForm ? (
            <form onSubmit={onCreate} className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>医院</Label>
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
                  <Label>机型</Label>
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
                <div className="space-y-2">
                  <Label>安装日期</Label>
                  <DateMaskInput
                    label="安装日期"
                    value={form.installedAt}
                    onChange={(next) =>
                      setForm((f) => ({ ...f, installedAt: next }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>到期时间</Label>
                  <DateMaskInput
                    label="到期时间"
                    value={form.enabledAt}
                    onChange={(next) =>
                      setForm((f) => ({ ...f, enabledAt: next }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>使用位置</Label>
                  <Select
                    value={form.usageLocation || undefined}
                    onValueChange={(v) =>
                      setForm((f) => ({ ...f, usageLocation: v }))
                    }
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
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>试剂品牌</Label>
                  <Input
                    value={form.reagentBrand}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, reagentBrand: e.target.value }))
                    }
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
                    onChange={(e) =>
                      setForm((f) => ({ ...f, deptHead: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>渠道CSA</Label>
                  <Input
                    value={form.channelCsa}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, channelCsa: e.target.value }))
                    }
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
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                保存
              </Button>
            </form>
          ) : null}

          {pageCount > 1 && (
            <nav aria-label="设备分页" className="flex items-center justify-between gap-2 text-xs tabular-nums text-muted-foreground">
              <span>第 {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} 台</span>
              <div className="flex items-center gap-3">
                <Button size="sm" variant="outline" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>
                  上一页
                </Button>
                <span>{page} / {pageCount}</span>
                <Button size="sm" variant="outline" disabled={loading || page >= pageCount} onClick={() => setPage(page + 1)}>
                  下一页
                </Button>
              </div>
            </nav>
          )}
          <DeviceList items={items} loading={loading} onDelete={onDelete} />
        </CardContent>
      </Card>
      {confirm.dialog}
    </div>
  );
}
