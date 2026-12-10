"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

import {
  createDeviceGlobal,
  createHospital,
  deleteDevice,
  deleteHospital,
  getHospital,
  listAllDevices,
  listDevices,
  listHospitals,
  updateDevice,
  updateHospital,
  type Device,
} from "@/lib/business";
import { filterOptions } from "@/lib/mock-data";
import type { Hospital } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DesktopTable,
  MobileCardItem,
  MobileCardList,
  PageToolbar,
} from "@/components/mobile-data-list";
import {
  CHINA_PROVINCES,
  allCities,
  citiesForProvince,
  districtsForCity,
  loadChinaPca,
  type ChinaPcaData,
} from "@/lib/china-regions";
import {
  CUSTOMER_STAGE_OPTIONS,
} from "@/lib/hospital-archive";
import { CustomerStagePanel } from "./customer-stage-panel";

type CustomersTab = "stages" | "manage";

const levels = filterOptions.hospitalLevel
  .filter((x) => x.value !== "all")
  .map((x) => x.label);
const hospitalTypes = filterOptions.hospitalType
  .filter((x) => x.value !== "all")
  .map((x) => x.label);
const institutionTypes = [
  "第三方实验室",
  "疾控中心",
  "体检中心",
  "科研院所",
  "其他机构",
];
const categories = filterOptions.deviceCategory.filter((x) => x.value !== "all");

type CustomerKind = "hospital" | "institution";

function kindFromType(type: string): CustomerKind {
  return institutionTypes.includes(type) ? "institution" : "hospital";
}

function kindLabel(kind: CustomerKind) {
  return kind === "institution" ? "机构" : "医院";
}

const categoryLabel: Record<string, string> = {
  biochem: "生化",
  immuno: "免疫",
  hematology: "血液",
  coag: "凝血",
  urine: "尿沉渣",
};

const emptyForm = {
  kind: "hospital" as CustomerKind,
  name: "",
  province: "",
  city: "",
  district: "",
  level: "三级甲等",
  type: "综合医院",
  status: "active",
  address: "",
  remark: "",
  customerStage: "",
  pendingIssues: "",
};

function withKind(
  prev: typeof emptyForm,
  kind: CustomerKind,
): typeof emptyForm {
  if (kind === "institution") {
    return {
      ...prev,
      kind,
      type: institutionTypes.includes(prev.type) ? prev.type : institutionTypes[0],
      level: "不适用",
    };
  }
  return {
    ...prev,
    kind,
    type: hospitalTypes.includes(prev.type) ? prev.type : "综合医院",
    level: prev.level && prev.level !== "不适用" ? prev.level : "三级甲等",
  };
}

const emptyDeviceForm = {
  brand: "迈瑞",
  category: "immuno",
  model: "",
  serialNo: "",
  status: "active",
};

function statusBadge(status: string) {
  if (status === "active") return <Badge variant="success">运营中</Badge>;
  if (status === "pending") return <Badge variant="warning">待确认</Badge>;
  return <Badge variant="secondary">停用</Badge>;
}

function deviceLabel(d: Device) {
  const parts = [d.brand, d.model, d.serialNo].filter(Boolean);
  const where = d.hospitalName ? ` · ${d.hospitalName}` : "";
  return `${parts.join(" / ")}${where}`;
}

function CustomersPage() {
  const confirmDlg = useConfirmDialog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: CustomersTab =
    searchParams.get("tab") === "manage" ? "manage" : "stages";
  const setTab = (next: CustomersTab) => {
    router.replace(
      next === "manage" ? "/dashboard/customers?tab=manage" : "/dashboard/customers",
      { scroll: false },
    );
  };
  const [stageNonce, setStageNonce] = useState(0);
  const [pca, setPca] = useState<ChinaPcaData | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadChinaPca()
      .then((d) => {
        if (!cancelled) setPca(d);
      })
      .catch(() => {
        if (!cancelled) setPca(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const [items, setItems] = useState<Hospital[]>([]);
  const [total, setTotal] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [devices, setDevices] = useState<Device[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);

  const [addDeviceOpen, setAddDeviceOpen] = useState(false);
  const [deviceMode, setDeviceMode] = useState<"pick" | "create">("pick");
  const [poolKeyword, setPoolKeyword] = useState("");
  const [pool, setPool] = useState<Device[]>([]);
  const [poolLoading, setPoolLoading] = useState(false);
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [deviceForm, setDeviceForm] = useState(emptyDeviceForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    // sort=updated: newest edits/creates first so 客户管理新建 immediately visible
    const res = await listHospitals({
      keyword: keyword.trim() || undefined,
      sort: "updated",
      page,
      pageSize,
    });
    if (res.error) setError(res.error);
    setItems(res.items);
    setTotal(res.total);
    setLoading(false);
  }, [keyword, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  // Reset to first page when search changes
  useEffect(() => {
    setPage(1);
  }, [keyword]);

  const loadDevices = useCallback(async (hospitalId: string) => {
    setDevicesLoading(true);
    const res = await listDevices(hospitalId);
    if (res.error) setError(res.error);
    setDevices(res.items);
    setDevicesLoading(false);
  }, []);

  const loadPool = useCallback(async (kw: string) => {
    setPoolLoading(true);
    const res = await listAllDevices({
      keyword: kw || undefined,
      page: 1,
      pageSize: 50,
    });
    if (res.error) setError(res.error);
    setPool(res.items);
    setPoolLoading(false);
  }, []);

  useEffect(() => {
    if (!addDeviceOpen || deviceMode !== "pick") return;
    const t = setTimeout(() => loadPool(poolKeyword), 200);
    return () => clearTimeout(t);
  }, [addDeviceOpen, deviceMode, poolKeyword, loadPool]);

  const hospitalDevicesIds = useMemo(
    () => new Set(devices.map((d) => d.id)),
    [devices],
  );

  const provinceOptions = useMemo(() => {
    const fromData = items.map((h) => h.province).filter(Boolean);
    return Array.from(new Set([...CHINA_PROVINCES, ...fromData]));
  }, [items]);

  const cityOptions = useMemo(() => {
    const fromProvince = citiesForProvince(form.province);
    const fromData = items
      .filter((h) => !form.province || h.province === form.province)
      .map((h) => h.city)
      .filter(Boolean);
    const base = fromProvince.length > 0 ? fromProvince : allCities();
    return Array.from(new Set([...base, ...fromData]));
  }, [form.province, items]);

  const districtOptions = useMemo(() => {
    const fromPca = districtsForCity(form.province, form.city, pca);
    const fromData = items
      .filter(
        (h) =>
          (!form.province || h.province === form.province) &&
          (!form.city || h.city === form.city),
      )
      .map((h) => h.district || "")
      .filter(Boolean);
    return Array.from(new Set([...fromPca, ...fromData]));
  }, [form.province, form.city, pca, items]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDevices([]);
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = async (h: Hospital) => {
    setError(null);
    setEditingId(h.id);
    setForm({
      kind: kindFromType(h.type),
      name: h.name,
      province: h.province,
      city: h.city,
      district: h.district || "",
      level: h.level,
      type: h.type,
      status: h.status,
      address: h.address || "",
      remark: h.remark || "",
      customerStage: h.attributes?.customer_stage || "",
      pendingIssues: h.attributes?.pending_issues || "",
    });
    setDialogOpen(true);
    setDevicesLoading(true);
    const detail = await getHospital(h.id);
    if (detail.hospital) {
      const full = detail.hospital;
      setForm({
        kind: kindFromType(full.type),
        name: full.name,
        province: full.province,
        city: full.city,
        district: full.district || "",
        level: full.level,
        type: full.type,
        status: full.status,
        address: full.address || "",
        remark: full.remark || "",
        customerStage: full.attributes?.customer_stage || "",
        pendingIssues: full.attributes?.pending_issues || "",
      });
    } else if (detail.error) {
      setError(detail.error);
    }
    await loadDevices(h.id);
  };

  const closeDialog = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setEditingId(null);
      setForm(emptyForm);
      setDevices([]);
      setAddDeviceOpen(false);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const { kind, customerStage, pendingIssues, ...rest } = form;
    void kind;
    const payload = {
      ...rest,
      attributes: {
        customer_stage: customerStage,
        pending_issues: pendingIssues,
      },
    };
    const res = editingId
      ? await updateHospital(editingId, payload)
      : await createHospital(payload);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (!editingId && res.hospital) {
      setEditingId(res.hospital.id);
      setKeyword("");
      setPage(1);
      await loadDevices(res.hospital.id);
      // Explicit refresh with page=1 / empty keyword (avoid stale closure)
      setLoading(true);
      const listRes = await listHospitals({
        sort: "updated",
        page: 1,
        pageSize,
      });
      if (listRes.error) setError(listRes.error);
      setItems(listRes.items);
      setTotal(listRes.total);
      setLoading(false);
    } else {
      await load();
      if (editingId) closeDialog(false);
    }
    setStageNonce((n) => n + 1);
  };

  const onDelete = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const ok = await confirmDlg.ask({
      title: "删除客户",
      description: "确认删除该客户？关联设备会一并删除。",
      confirmLabel: "删除",
    });
    if (!ok) return;
    const res = await deleteHospital(id);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === id) closeDialog(false);
    await load();
    setStageNonce((n) => n + 1);
  };

  const openAddDevice = () => {
    setDeviceMode("pick");
    setPoolKeyword("");
    setSelectedPoolId(null);
    setDeviceForm(emptyDeviceForm);
    setAddDeviceOpen(true);
  };

  const onAttachExisting = async () => {
    if (!editingId || !selectedPoolId) return;
    const picked = pool.find((d) => d.id === selectedPoolId);
    if (!picked) return;
    if (picked.hospitalId === editingId) {
      setError("该设备已属于当前客户");
      return;
    }
    const from = picked.hospitalName || "其他客户";
    const okMove = await confirmDlg.ask({
      title: "改挂设备",
      description: `将设备「${picked.brand} ${picked.model}${picked.serialNo ? " / " + picked.serialNo : ""}」从「${from}」改挂到当前客户？`,
      confirmLabel: "确认改挂",
      destructive: false,
    });
    if (!okMove) return;
    setSaving(true);
    setError(null);
    const res = await updateDevice(picked.id, {
      hospitalId: Number(editingId),
      brand: picked.brand,
      category: picked.category,
      model: picked.model,
      serialNo: picked.serialNo,
      status: picked.status,
      installedAt: picked.installedAt,
      remark: picked.remark,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setAddDeviceOpen(false);
    await loadDevices(editingId);
    await load();
  };

  const onCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    if (!deviceForm.model.trim()) {
      setError("请填写型号");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await createDeviceGlobal({
      hospitalId: Number(editingId),
      brand: deviceForm.brand,
      category: deviceForm.category,
      model: deviceForm.model.trim(),
      serialNo: deviceForm.serialNo.trim() || undefined,
      status: deviceForm.status,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setAddDeviceOpen(false);
    setDeviceForm(emptyDeviceForm);
    await loadDevices(editingId);
    await load();
  };

  const onDeleteDevice = async (id: string) => {
    const ok = await confirmDlg.ask({
      title: "删除设备",
      description: "确认从该客户移除并删除此设备实例？",
      confirmLabel: "删除",
    });
    if (!ok) return;
    const res = await deleteDevice(id);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId) {
      await loadDevices(editingId);
      await load();
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="border-none shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                <Building2 className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <CardTitle>客户管理</CardTitle>
                <CardDescription>
                  {tab === "stages"
                    ? "查看客户所处阶段分布：覆盖不满足、覆盖满足、客户满意、客户认可。点击阶段可查看对应客户。"
                    : `维护医院与机构客户，以及装机设备。全国共 ${total} 家（数据看板默认仅安徽省，数量会少于此处属正常）。`}
                </CardDescription>
              </div>
            </div>
            <PageToolbar>
              {tab === "manage" ? (
                <Input
                  placeholder="搜索客户/城市"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  className="w-full sm:w-[180px]"
                />
              ) : null}
              {tab === "manage" ? (
                <Button className="min-h-10 w-full sm:w-auto" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  新增客户
                </Button>
              ) : null}
              <div
                className="flex rounded-lg border p-0.5"
                role="tablist"
                aria-label="客户管理视图"
              >
                <Button
                  type="button"
                  role="tab"
                  aria-selected={tab === "stages"}
                  size="sm"
                  variant={tab === "stages" ? "secondary" : "ghost"}
                  className="h-8 flex-1 sm:flex-none"
                  onClick={() => setTab("stages")}
                >
                  客户阶段
                </Button>
                <Button
                  type="button"
                  role="tab"
                  aria-selected={tab === "manage"}
                  size="sm"
                  variant={tab === "manage" ? "secondary" : "ghost"}
                  className="h-8 flex-1 sm:flex-none"
                  onClick={() => setTab("manage")}
                >
                  客户信息
                </Button>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 shrink-0"
                onClick={() => {
                  if (tab === "stages") setStageNonce((n) => n + 1);
                  else void load();
                }}
                disabled={tab === "manage" && loading}
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                />
              </Button>
            </PageToolbar>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          {tab === "stages" ? (
            <CustomerStagePanel
              refreshNonce={stageNonce}
              onEditCustomer={(h) => void openEdit(h)}
            />
          ) : (
            <>
          {error && !dialogOpen ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : null}

          <DesktopTable>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>客户</TableHead>
                  <TableHead>类别/类型</TableHead>
                  <TableHead>设备</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="h-24 text-center text-muted-foreground"
                    >
                      暂无客户
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((h) => (
                    <TableRow
                      key={h.id}
                      className="cursor-pointer"
                      onClick={() => openEdit(h)}
                    >
                      <TableCell>
                        <div className="font-medium">{h.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {kindLabel(kindFromType(h.type))} · {h.province} · {h.city}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {kindFromType(h.type) === "hospital" ? h.level : "机构"}
                        <br />
                        <span className="text-muted-foreground">{h.type}</span>
                      </TableCell>
                      <TableCell className="text-sm">
                        {h.deviceCount} 台
                        <div className="text-xs text-muted-foreground">
                          {(h.deviceModels || []).slice(0, 3).join("、") || "-"}
                        </div>
                      </TableCell>
                      <TableCell>{statusBadge(h.status)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={(e) => onDelete(h.id, e)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </DesktopTable>

          <MobileCardList>
            {loading ? (
              <li className="flex h-24 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </li>
            ) : items.length === 0 ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                暂无客户
              </li>
            ) : (
              items.map((h) => (
                <MobileCardItem key={h.id}>
                  <div className="flex w-full items-start gap-2">
                    <button
                      type="button"
                      className="flex min-h-10 min-w-0 flex-1 flex-col gap-1.5 text-left"
                      onClick={() => openEdit(h)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{h.name}</span>
                        {statusBadge(h.status)}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {kindLabel(kindFromType(h.type))} · {h.province} · {h.city}
                      </span>
                      <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                        <span>
                          {kindFromType(h.type) === "hospital" ? h.level : h.type}
                        </span>
                        <span>{h.deviceCount} 台</span>
                      </div>
                    </button>
                    <Button
                      size="icon"
                      variant="destructive"
                      className="h-10 w-10 shrink-0"
                      onClick={(e) => onDelete(h.id, e)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </MobileCardItem>
              ))
            )}
          </MobileCardList>
            </>
          )}
        </CardContent>
      </Card>

      {tab === "manage" && total > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>
                第 {page} / {Math.max(1, Math.ceil(total / pageSize))} 页 · 本页{" "}
                {items.length} 家
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page * pageSize >= total || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          ) : null}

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

          <form onSubmit={onSubmit} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-5">
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>客户类别</Label>
                <Select
                  value={form.kind}
                  onValueChange={(v) =>
                    setForm((prev) => withKind(prev, v as CustomerKind))
                  }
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
                <Label>城市</Label>
                <ComboboxInput
                  required
                  placeholder="选择或输入城市"
                  value={form.city}
                  options={cityOptions}
                  onChange={(city) =>
                    setForm((prev) => {
                      if (city === prev.city) return prev;
                      const districts = districtsForCity(
                        prev.province,
                        city,
                        pca,
                      );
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
                  onChange={(district) =>
                    setForm({ ...form, district })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>地址</Label>
                <Input
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                />
              </div>
              {form.kind === "hospital" ? (
                <div className="space-y-1.5">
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
              <div className="space-y-1.5">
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
              <div className="space-y-1.5">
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
                  onChange={(e) =>
                    setForm({ ...form, pendingIssues: e.target.value })
                  }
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
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={openAddDevice}
                  >
                    <Plus className="h-4 w-4" />
                    添加设备
                  </Button>
                </div>
                {devicesLoading ? (
                  <div className="flex justify-center py-6">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : devices.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    暂无设备
                  </p>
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
                          <TableCell>
                            {categoryLabel[d.category] || d.category}
                          </TableCell>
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
              <Button
                type="button"
                variant="outline"
                onClick={() => closeDialog(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {editingId ? "保存" : "创建并继续"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={addDeviceOpen} onOpenChange={setAddDeviceOpen}>
        <DialogContent className="max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] gap-0 overflow-y-auto overscroll-contain p-0 sm:max-w-lg">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>添加设备</DialogTitle>
            <DialogDescription>
              优先从已有设备实例中选择；若列表中没有，可即时新建实例。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 px-5 py-4">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={deviceMode === "pick" ? "default" : "outline"}
                onClick={() => setDeviceMode("pick")}
              >
                选择已有实例
              </Button>
              <Button
                type="button"
                size="sm"
                variant={deviceMode === "create" ? "default" : "outline"}
                onClick={() => setDeviceMode("create")}
              >
                即时创建
              </Button>
            </div>

            {deviceMode === "pick" ? (
              <div className="space-y-3">
                <Input
                  placeholder="搜索品牌 / 型号 / 序列号 / 客户"
                  value={poolKeyword}
                  onChange={(e) => setPoolKeyword(e.target.value)}
                />
                <div className="max-h-64 overflow-auto rounded-md border">
                  {poolLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  ) : pool.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      未找到设备实例，可切换到「即时创建」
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
                              <span className="font-medium">
                                {deviceLabel(d)}
                              </span>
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
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddDeviceOpen(false)}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    disabled={!selectedPoolId || saving}
                    onClick={onAttachExisting}
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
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
                      onChange={(e) =>
                        setDeviceForm({ ...deviceForm, brand: e.target.value })
                      }
                      placeholder="迈瑞 / 罗氏 / …"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>类别</Label>
                    <Select
                      value={deviceForm.category}
                      onValueChange={(v) =>
                        setDeviceForm({ ...deviceForm, category: v })
                      }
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
                      onChange={(e) =>
                        setDeviceForm({ ...deviceForm, model: e.target.value })
                      }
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
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddDeviceOpen(false)}
                  >
                    取消
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    创建并关联
                  </Button>
                </DialogFooter>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {confirmDlg.dialog}
    </div>
  );
}

export default function CustomersPageEntry() {
  return (
    <Suspense fallback={null}>
      <CustomersPage />
    </Suspense>
  );
}
