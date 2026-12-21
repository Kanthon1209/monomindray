import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAuth, type User, mapUser } from "@/lib/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  type SurveyCampaign,
  listSurveyCampaigns,
  getSurveyCampaign,
  closeSurveyCampaign,
  deleteSurveyCampaign,
} from "@/features/surveys/campaigns/api";
import { type SurveyTemplate, listSurveyTemplates } from "@/features/surveys/templates/api";
import { apiFetch } from "@/lib/authorized-api";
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

import { filterProgress, initialFilters } from "../progress/progress";

export function useCampaigns() {
  const [progressFilters, setProgressFilters] = useState(initialFilters);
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
  const [managing, setManaging] = useState<SurveyCampaign | null>(null);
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
  const [distributionMode, setDistributionMode] = useState<"hospital" | "collector_single" | "collector_open">(
    "hospital",
  );
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("all");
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

    const users: User[] = [];
    for (let page = 1; ; page++) {
      const { data, error } = await apiFetch("ListUsers", {
        query: { status: "approved", page, pageSize: 100 },
      });
      if (error) {
        setError("采集员加载失败，请刷新重试");
        break;
      }
      if (!data?.items?.length) break;
      users.push(...data.items.map(mapUser));
      if (users.length >= data.total) break;
    }
    setCollectors(users.filter((u) => u.role !== "admin"));
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user?.role === "admin") load();
  }, [user, load]);

  const openForm = (mode: "hospital" | "collector_single" | "collector_open") => {
    setManaging(null);
    setDistributionMode(mode);
    setShowForm(true);
  };

  const manageCampaign = async (id: string) => {
    setSaving(true);
    setError(null);
    const res = await getSurveyCampaign(id);
    setSaving(false);
    if (!res.campaign) {
      setError(res.error || "无法加载任务");
      return;
    }
    setManaging(res.campaign);
    setDistributionMode("hospital");
    setShowForm(true);
  };

  const afterSave = async () => {
    setShowForm(false);
    if (!managing) {
      setCollectorFilter("all");
      setStatusFilter("all");
      setModeFilter("all");
      setSearch("");
      setListPage(1);
    }
    await load();
  };

  const onClose = async (id: string) => {
    if (!await confirmDlg.ask({
      title: "结束采集？",
      description: "结束后不能再填报、修改或追加客户，已有任务和答卷会保留。",
      confirmLabel: "结束采集",
      destructive: false,
    })) return;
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
      `确定永久删除「${c.title}」？\n` +
      `将同时删除所有分配记录和答卷（待审核 ${pending} · 已通过 ${approved} · 驳回 ${c.rejectedCount ?? 0}）。\n` +
      `已写入客户和设备档案的数据将保留。`;
    const ok = await confirmDlg.ask({
      title: "永久删除任务及答卷？",
      description: tip,
      confirmLabel: "永久删除",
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

  const filtersActive = collectorFilter !== "all" || statusFilter !== "all" ||
    modeFilter !== "all" || search.trim().length > 0;

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((c) => {
      if (modeFilter === "hospital" && c.distributionMode !== "hospital") return false;
      if (modeFilter === "free" && c.distributionMode === "hospital") return false;
      if (term && ![c.title, templateLabel(c.templateId, c.templateTitle), ...campaignCollectorNames(c),
        ...(c.assignments || []).map((item) => item.hospitalName || "")]
        .some((value) => value.toLowerCase().includes(term))) return false;
      if (collectorFilter !== "all" && !campaignCollectorNames(c).includes(collectorFilter)) {
        return false;
      }
      if (statusFilter !== "all" && campaignProgressStatus(c) !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [items, collectorFilter, statusFilter, modeFilter, search, templateLabel]);

  const pageCount = Math.max(1, Math.ceil(visibleItems.length / CAMPAIGN_PAGE_SIZE));
  const currentPage = Math.min(listPage, pageCount);
  const pagedItems = visibleItems.slice(
    (currentPage - 1) * CAMPAIGN_PAGE_SIZE,
    currentPage * CAMPAIGN_PAGE_SIZE,
  );

  useEffect(() => {
    setListPage(1);
  }, [collectorFilter, statusFilter, modeFilter, search]);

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
      const data = tab === "progress" ? filterProgress(res.items, res.details, progressFilters) : res;
      if (data.items.length === 0) {
        setError("暂无采集任务可导出");
        return;
      }
      await exportCollectorProgress(kind, data.items, data.details);
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败");
    } finally {
      setExporting(false);
    }
  };

  return {
    openForm,
    manageCampaign,
    managing,
    afterSave,
    search,
    setSearch,
    modeFilter,
    setModeFilter,
    distributionMode,
    setDistributionMode,
    templates,
    collectors,
    saving,
    setSaving,
    setFormError,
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
    progressFilters,
    setProgressFilters,
    confirmDlg,
  };
}
export type CampaignsState = ReturnType<typeof useCampaigns>;
