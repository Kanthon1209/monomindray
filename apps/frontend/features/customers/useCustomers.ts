import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type CustomersTab,
  emptyForm,
  emptyDeviceForm,
  kindFromType,
} from "@/features/customers/formOptions";
import { useRef, useState, useEffect, useCallback, useMemo } from "react";
import {
  type ChinaPcaData,
  loadChinaPca,
  CHINA_PROVINCES,
  citiesForProvince,
  allCities,
  districtsForCity,
} from "@/lib/china-regions";
import { type Hospital } from "@/lib/types";
import {
  type Device,
  listDevices,
  listAllDevices,
  updateDevice,
  createDeviceGlobal,
  deleteDevice,
} from "@/features/devices/api";
import {
  listHospitals,
  getHospital,
  updateHospital,
  createHospital,
  deleteHospital,
} from "@/features/hospitals/api";

export function useCustomers() {
  const confirmDlg = useConfirmDialog();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab: CustomersTab = searchParams.get("tab") === "manage" ? "manage" : "stages";
  const setTab = (next: CustomersTab) => {
    router.replace(next === "manage" ? "/dashboard/customers?tab=manage" : "/dashboard/customers", {
      scroll: false,
    });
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
  const [keyword, setSearch] = useState("");
  const requestId = useRef(0);
  const setKeyword = (value: string) => {
    setSearch(value);
    setPage(1);
  };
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
    const id = ++requestId.current;
    try {
      // sort=updated: newest edits/creates first so 客户管理新建 immediately visible
      const res = await listHospitals({
        keyword: keyword.trim() || undefined,
        sort: "updated",
        page,
        pageSize,
      });
      if (id !== requestId.current) return;
      if (res.error) setError(res.error);
      else if (page > 1 && !res.items.length) {
        setPage(Math.max(1, Math.ceil(res.total / pageSize)));
        return;
      }
      setItems(res.items);
      setTotal(res.total);
    } catch {
      if (id === requestId.current) setError("客户加载失败，请重试");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [keyword, page, pageSize, setPage]);
  useEffect(() => {
    requestId.current++;
    const timer = setTimeout(load, keyword ? 250 : 0);
    return () => {
      clearTimeout(timer);
    };
  }, [load, keyword]);

  const editSession = useRef(0);
  const [profileLoading, setProfileLoading] = useState(false);
  const loadDevices = useCallback(async (hospitalId: string) => {
    const session = editSession.current;
    setDevicesLoading(true);
    try {
      const res = await listDevices(hospitalId);
      if (session !== editSession.current) return;
      if (res.error) setError(res.error);
      setDevices(res.items);
    } catch {
      if (session === editSession.current) setError("设备加载失败");
    } finally {
      if (session === editSession.current) setDevicesLoading(false);
    }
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

  const hospitalDevicesIds = useMemo(() => new Set(devices.map((d) => d.id)), [devices]);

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
          (!form.province || h.province === form.province) && (!form.city || h.city === form.city),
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
    const session = ++editSession.current;
    setProfileLoading(true);
    void loadDevices(h.id);
    try {
      const detail = await getHospital(h.id);
      if (session !== editSession.current) return;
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
    } catch {
      if (session === editSession.current) setError("客户详情加载失败");
    } finally {
      if (session === editSession.current) setProfileLoading(false);
    }
  };

  const closeDialog = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      editSession.current++;
      setProfileLoading(false);
      setDevicesLoading(false);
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
      setForm((prev) => ({ ...prev, status: res.hospital.status }));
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

  return {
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
    onAttachExisting,
    onCreateDevice,
    deviceForm,
    setDeviceForm,
    tab,
    total,
    keyword,
    setKeyword,
    openCreate,
    setTab,
    setStageNonce,
    load,
    loading,
    stageNonce,
    openEdit,
    items,
    onDelete,
    page,
    pageSize,
    setPage,
    confirmDlg,
  };
}
export type CustomersState = ReturnType<typeof useCustomers>;
