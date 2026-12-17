import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAuth, type User, getAuthToken, mapUser } from "@/lib/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  type SurveyCampaign,
  listSurveyCampaigns,
  createSurveyCampaign,
  closeSurveyCampaign,
  deleteSurveyCampaign,
} from "@/features/surveys/campaigns/api";
import { type SurveyTemplate, listSurveyTemplates } from "@/features/surveys/templates/api";
import {
  type HospitalSearchOption,
  searchHospitalsForSurvey,
} from "@/features/surveys/hospital-prefill";
import { request } from "@/lib/api";
import {
  campaignCollectorNames,
  campaignProgressStatus,
  CAMPAIGN_PAGE_SIZE,
} from "@/features/surveys/campaigns/presentation";
import {
  type ProgressExportKind,
  exportCollectorProgress,
} from "@/features/surveys/progress/survey-progress-export";
import { listCollectorProgressExport } from "@/features/surveys/progress/api";

export function useCampaigns() {
  const confirmDlg = useConfirmDialog();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") === "progress" ? "progress" : "overview";
  const [progressNonce, setProgressNonce] = useState(0);
  const [exporting, setExporting] = useState(false);

  const setTab = (next: "overview" | "progress") => {
    const url =
      next === "progress"
        ? "/dashboard/surveys/campaigns?tab=progress"
        : "/dashboard/surveys/campaigns";
    router.replace(url, { scroll: false });
  };

  const [items, setItems] = useState<SurveyCampaign[]>([]);
  const [templates, setTemplates] = useState<SurveyTemplate[]>([]);
  const [collectors, setCollectors] = useState<User[]>([]);
  const [hospitalOptions, setHospitalOptions] = useState<HospitalSearchOption[]>([]);
  const [hospitalSearching, setHospitalSearching] = useState(false);
  const [selectedHospitalMap, setSelectedHospitalMap] = useState<
    Record<string, HospitalSearchOption>
  >({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const setShowForm = (open: boolean) => {
    setFormError(null);
    setOpen(open);
  };
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [selectedCollectorIds, setSelectedCollectorIds] = useState<string[]>([]);
  const [distributionMode, setDistributionMode] = useState<"hospital" | "collector_open">(
    "hospital",
  );
  const [selectedHospitals, setSelectedHospitals] = useState<string[]>([]);
  const [hospitalKeyword, setHospitalKeyword] = useState("");
  const [collectorFilter, setCollectorFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [listPage, setListPage] = useState(1);

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard/surveys/tasks");
    }
  }, [user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [campRes, tplRes] = await Promise.all([listSurveyCampaigns(), listSurveyTemplates()]);
    if (campRes.error) setError(campRes.error);
    setItems(campRes.items);
    setTotal(campRes.total);
    setTemplates(tplRes.items);
    setTemplateId((prev) => prev || tplRes.items[0]?.id || "");

    const token = getAuthToken();
    if (token) {
      try {
        const resp = await request("ListUsers", {
          query: { status: "approved", page: 1, pageSize: 100 },
          token,
        });
        if (resp.ok) {
          const data = await resp.json();
          setCollectors((data.items || []).map(mapUser).filter((u: User) => u.role !== "admin"));
        }
      } catch {
        /* ignore */
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user?.role === "admin") load();
  }, [user, load]);

  // Server-side hospital search — do NOT preload a capped page (1500+ rows;
  // pageSize 200 previously hid newly created hospitals past rank ~200).
  useEffect(() => {
    if (!showForm) return;
    const kw = hospitalKeyword.trim();
    if (!kw) {
      setHospitalOptions([]);
      setHospitalSearching(false);
      return;
    }
    let cancelled = false;
    setHospitalSearching(true);
    const t = window.setTimeout(async () => {
      const res = await searchHospitalsForSurvey(kw, 40);
      if (cancelled) return;
      setHospitalSearching(false);
      if (!res.error) setHospitalOptions(res.items);
      else setHospitalOptions([]);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [hospitalKeyword, showForm]);

  const filteredHospitals = useMemo(() => {
    const byId = new Map<string, HospitalSearchOption>();
    for (const id of selectedHospitals) {
      const pinned = selectedHospitalMap[id];
      if (pinned) byId.set(id, pinned);
    }
    for (const h of hospitalOptions) byId.set(h.id, h);
    return Array.from(byId.values());
  }, [hospitalOptions, selectedHospitals, selectedHospitalMap]);

  const toggleHospital = (h: HospitalSearchOption) => {
    setSelectedHospitals((prev) => {
      if (prev.includes(h.id)) {
        setSelectedHospitalMap((m) => {
          const next = { ...m };
          delete next[h.id];
          return next;
        });
        return prev.filter((x) => x !== h.id);
      }
      setSelectedHospitalMap((m) => ({ ...m, [h.id]: h }));
      return [...prev, h.id];
    });
  };

  const selectedTpl = templates.find((t) => t.id === templateId);
  const topic = title.trim() || selectedTpl?.title.trim() || "";
  const hospital = distributionMode === "hospital" && selectedHospitals.length === 1
    ? selectedHospitalMap[selectedHospitals[0]]?.name
    : undefined;
  const taskTitle = hospital && topic && !topic.includes(hospital)
    ? `${hospital}（${topic}）`
    : topic;

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!taskTitle || !templateId) {
      setFormError("请选择问卷模板");
      return;
    }
    if (distributionMode === "hospital") {
      if (!assigneeId || selectedHospitals.length === 0) {
        setFormError("请选择采集员和医院");
        return;
      }
    } else if (selectedCollectorIds.length === 0) {
      setFormError("请至少选择一名采集员");
      return;
    }
    const fieldCount = selectedTpl?.schema?.fields?.length ?? 0;
    if (fieldCount === 0) {
      setFormError("所选模板没有字段，请先在「问卷模板」中添加字段");
      return;
    }
    if (distributionMode === "collector_open" && /医院|卫生院|院区/.test(title) &&
      !(await confirmDlg.ask({
        title: "需要指定医院吗？",
        description: "自选医院时，采集员可以填报多家医院。只采集一家时，请选择「指定医院」。",
        confirmLabel: "仍用自选医院",
        cancelLabel: "返回修改",
        destructive: false,
      }))) return;
    setSaving(true);
    setFormError(null);
    let dueAtIso: string | undefined;
    if (dueAt.trim()) {
      const d = new Date(dueAt);
      if (Number.isNaN(d.getTime())) {
        setSaving(false);
        setFormError("截止时间格式无效");
        return;
      }
      dueAtIso = d.toISOString();
    }
    try {
      const res = await createSurveyCampaign(
        distributionMode === "hospital"
          ? {
              templateId: Number(templateId),
              title: taskTitle,
              description: description.trim() || undefined,
              dueAt: dueAtIso,
              distributionMode: "hospital",
              assigneeId: Number(assigneeId),
              hospitalIds: selectedHospitals.map(Number),
            }
          : {
              templateId: Number(templateId),
              title: taskTitle,
              description: description.trim() || undefined,
              dueAt: dueAtIso,
              distributionMode: "collector_open",
              assigneeIds: selectedCollectorIds.map(Number),
            },
      );
      if (res.error) {
        setFormError(res.error);
        return;
      }
    } catch {
      setFormError("发放失败，请刷新列表核对后重试");
      return;
    } finally {
      setSaving(false);
    }
    setShowForm(false);
    setTitle("");
    setDescription("");
    setDueAt("");
    setAssigneeId("");
    setSelectedCollectorIds([]);
    setDistributionMode("hospital");
    setSelectedHospitals([]);
    setSelectedHospitalMap({});
    setHospitalKeyword("");
    setHospitalOptions([]);
    await load();
  };

  const onClose = async (id: string) => {
    setSaving(true);
    const res = await closeSurveyCampaign(id);
    setSaving(false);
    if (res.error) setError(res.error);
    else await load();
  };

  const onDelete = async (c: SurveyCampaign) => {
    const approved = c.approvedCount ?? 0;
    const pending = c.pendingReviewCount ?? 0;
    const tip =
      `确定删除发放「${c.title}」？\n` +
      `将同时删除其全部任务与答卷（任务 ${c.assignmentCount} · 待审核 ${pending} · 已通过 ${approved} · 驳回 ${c.rejectedCount ?? 0}）。\n` +
      `注意：已审核并写入客户/设备的数据不会回滚。`;
    const ok = await confirmDlg.ask({
      title: "删除发放",
      description: tip,
      confirmLabel: "删除",
    });
    if (!ok) return;
    setSaving(true);
    setError(null);
    const res = await deleteSurveyCampaign(c.id);
    setSaving(false);
    if (res.error) setError(res.error);
    else await load();
  };

  const templateLabel = useMemo(() => {
    const map = new Map(templates.map((t) => [t.id, t.title]));
    return (id: string, fallback?: string) => map.get(id) || fallback || id;
  }, [templates]);

  const collectorFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of items) {
      for (const name of campaignCollectorNames(c)) names.add(name);
    }
    if (collectorFilter !== "all") names.add(collectorFilter);
    return [...names].sort((a, b) => a.localeCompare(b, "zh-CN"));
  }, [items, collectorFilter]);

  const filtersActive = collectorFilter !== "all" || statusFilter !== "all";

  const visibleItems = useMemo(() => {
    return items.filter((c) => {
      if (collectorFilter !== "all" && !campaignCollectorNames(c).includes(collectorFilter)) {
        return false;
      }
      if (statusFilter !== "all" && campaignProgressStatus(c) !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [items, collectorFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(visibleItems.length / CAMPAIGN_PAGE_SIZE));
  const currentPage = Math.min(listPage, pageCount);
  const pagedItems = visibleItems.slice(
    (currentPage - 1) * CAMPAIGN_PAGE_SIZE,
    currentPage * CAMPAIGN_PAGE_SIZE,
  );

  useEffect(() => {
    setListPage(1);
  }, [collectorFilter, statusFilter]);

  const onExport = async (kind: ProgressExportKind) => {
    if (exporting) return;
    setExporting(true);
    setError(null);
    try {
      const res = await listCollectorProgressExport();
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.items.length === 0) {
        setError("暂无采集任务可导出");
        return;
      }
      await exportCollectorProgress(kind, res.items, res.details);
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败");
    } finally {
      setExporting(false);
    }
  };

  return {
    onCreate,
    taskTitle,
    distributionMode,
    setDistributionMode,
    title,
    setTitle,
    templateId,
    setTemplateId,
    templates,
    assigneeId,
    setAssigneeId,
    collectors,
    dueAt,
    setDueAt,
    description,
    setDescription,
    selectedCollectorIds,
    setSelectedCollectorIds,
    selectedHospitals,
    hospitalKeyword,
    setHospitalKeyword,
    filteredHospitals,
    toggleHospital,
    hospitalSearching,
    saving,
    collectorFilter,
    setCollectorFilter,
    collectorFilterOptions,
    statusFilter,
    setStatusFilter,
    loading,
    items,
    visibleItems,
    pagedItems,
    templateLabel,
    onClose,
    onDelete,
    currentPage,
    pageCount,
    setListPage,
    user,
    tab,
    total,
    filtersActive,
    setShowForm,
    showForm,
    formError,
    exporting,
    onExport,
    setTab,
    setProgressNonce,
    load,
    error,
    progressNonce,
    confirmDlg,
  };
}
export type CampaignsState = ReturnType<typeof useCampaigns>;
