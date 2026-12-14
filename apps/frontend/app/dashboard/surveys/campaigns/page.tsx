"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ClipboardCopy,
  Download,
  FileImage,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";

import { useAuth } from "@/lib/auth";
import {
  closeSurveyCampaign,
  createSurveyCampaign,
  deleteSurveyCampaign,
  listCollectorProgressExport,
  listSurveyCampaigns,
  listSurveyTemplates,
  searchHospitalsForSurvey,
  type HospitalSearchOption,
  type SurveyCampaign,
  type SurveyTemplate,
} from "@/lib/business";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  exportCollectorProgress,
  type ProgressExportKind,
} from "@/lib/survey-progress-export";
import { API_BASE, getAuthToken, mapUser, type User } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
} from "@/components/mobile-data-list";
import { CampaignProgressPanel } from "./campaign-progress-panel";
import { formatShanghaiDateTime } from "@/lib/datetime";

function formatCampaignCreatedAt(value?: string) {
  return formatShanghaiDateTime(value);
}

function campaignCollectorNames(c: SurveyCampaign) {
  const fromSummary = (c.assigneeNames || []).map((n) => n.trim()).filter(Boolean);
  if (fromSummary.length > 0) return fromSummary;
  return [
    ...new Set(
      (c.assignments || [])
        .map((a) => (a.assigneeName || a.assigneeEmail || "").trim())
        .filter(Boolean),
    ),
  ];
}

function campaignAssigneeLabel(c: SurveyCampaign) {
  const names = campaignCollectorNames(c);
  return names.length > 0 ? names.join("、") : "—";
}

const CAMPAIGN_PAGE_SIZE = 20;

const CAMPAIGN_STATUS_FILTERS = [
  { value: "pending_review", label: "待审核" },
  { value: "approved", label: "已通过" },
  { value: "rejected", label: "已驳回" },
  { value: "active", label: "进行中" },
  { value: "closed", label: "已关闭" },
] as const;

function reviewProgressLabel(c: SurveyCampaign) {
  const approved = c.approvedCount ?? 0;
  const pending = c.pendingReviewCount ?? 0;
  const rejected = c.rejectedCount ?? 0;
  return `待审核 ${pending} · 已通过 ${approved} · 驳回 ${rejected}`;
}

function campaignProgressStatus(c: SurveyCampaign) {
  if (c.progressStatus) return c.progressStatus;
  if (c.status === "closed") return "closed";
  if (c.status === "draft") return "draft";
  const pending = c.pendingReviewCount ?? 0;
  const approved = c.approvedCount ?? 0;
  const rejected = c.rejectedCount ?? 0;
  const openSlots = c.openSlotCount ?? 0;
  if (pending > 0) return "pending_review";
  const unfinished =
    (c.assignmentCount ?? 0) - approved - rejected - pending - openSlots;
  if (unfinished <= 0 && approved > 0) return "approved";
  if (unfinished <= 0 && rejected > 0) return "rejected";
  return "active";
}

function campaignStatusBadge(c: SurveyCampaign) {
  switch (campaignProgressStatus(c)) {
    case "pending_review":
      return <Badge variant="warning">待审核</Badge>;
    case "approved":
      return <Badge variant="success">已通过</Badge>;
    case "rejected":
      return <Badge variant="destructive">已驳回</Badge>;
    case "closed":
      return <Badge variant="outline">已关闭</Badge>;
    case "draft":
      return <Badge variant="secondary">草稿</Badge>;
    case "active":
      return <Badge variant="secondary">进行中</Badge>;
    default:
      return <Badge variant="secondary">{c.status}</Badge>;
  }
}

function SurveyCampaignsPage() {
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
  const [hospitalOptions, setHospitalOptions] = useState<HospitalSearchOption[]>(
    [],
  );
  const [hospitalSearching, setHospitalSearching] = useState(false);
  const [selectedHospitalMap, setSelectedHospitalMap] = useState<
    Record<string, HospitalSearchOption>
  >({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [selectedCollectorIds, setSelectedCollectorIds] = useState<string[]>([]);
  const [distributionMode, setDistributionMode] = useState<
    "hospital" | "collector_open"
  >("hospital");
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
    const [campRes, tplRes] = await Promise.all([
      listSurveyCampaigns(),
      listSurveyTemplates(),
    ]);
    if (campRes.error) setError(campRes.error);
    setItems(campRes.items);
    setTotal(campRes.total);
    setTemplates(tplRes.items);
    setTemplateId((prev) => prev || tplRes.items[0]?.id || "");

    const token = getAuthToken();
    if (token) {
      try {
        const resp = await fetch(
          `${API_BASE}/admin/users?status=approved&page=1&pageSize=100`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (resp.ok) {
          const data = await resp.json();
          setCollectors(
            (data.items || [])
              .map(mapUser)
              .filter((u: User) => u.role !== "admin"),
          );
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

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !templateId) {
      setError("请填写标题并选择模板");
      return;
    }
    if (distributionMode === "hospital") {
      if (!assigneeId || selectedHospitals.length === 0) {
        setError("按医院派发：请选择采集员，并至少选择一家医院");
        return;
      }
    } else if (selectedCollectorIds.length === 0) {
      setError("发给采集员：请至少选择一名采集员");
      return;
    }
    const selectedTpl = templates.find((t) => t.id === templateId);
    const fieldCount = selectedTpl?.schema?.fields?.length ?? 0;
    if (fieldCount === 0) {
      setError("所选模板没有字段，请先在「问卷模板」中添加字段");
      return;
    }
    setSaving(true);
    setError(null);
    let dueAtIso: string | undefined;
    if (dueAt.trim()) {
      const d = new Date(dueAt);
      if (Number.isNaN(d.getTime())) {
        setSaving(false);
        setError("截止时间格式无效");
        return;
      }
      dueAtIso = d.toISOString();
    }
    const res = await createSurveyCampaign(
      distributionMode === "hospital"
        ? {
            templateId: Number(templateId),
            title: title.trim(),
            description: description.trim() || undefined,
            dueAt: dueAtIso,
            distributionMode: "hospital",
            assigneeId: Number(assigneeId),
            hospitalIds: selectedHospitals.map(Number),
          }
        : {
            templateId: Number(templateId),
            title: title.trim(),
            description: description.trim() || undefined,
            dueAt: dueAtIso,
            distributionMode: "collector_open",
            assigneeIds: selectedCollectorIds.map(Number),
          },
    );
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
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

  if (!user || user.role !== "admin") return null;

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="border-none shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                <Send className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <CardTitle>问卷发放</CardTitle>
                <CardDescription>
                  {tab === "progress"
                    ? "按采集员查看收集进度。"
                    : `支持「按医院锁定」或「发给采集员自选医院（可重复填）」。当前共 ${total} 次发放${filtersActive ? `，已筛选出 ${visibleItems.length} 次` : ""}。`}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tab === "overview" ? (
                <Button
                  className="min-h-10 shrink-0"
                  onClick={() => setShowForm((v) => !v)}
                >
                  {showForm ? (
                    <>
                      <X className="mr-1 h-4 w-4" />
                      取消
                    </>
                  ) : (
                    <>
                      <Plus className="mr-1 h-4 w-4" />
                      新建发放
                    </>
                  )}
                </Button>
              ) : null}
              <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-9 shrink-0"
                      disabled={exporting}
                    >
                      {exporting ? (
                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="mr-1 h-4 w-4" />
                      )}
                      导出
                      <ChevronDown className="ml-1 h-4 w-4 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      导出格式
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={exporting}
                      onSelect={() => void onExport("pdf")}
                    >
                      <FileText className="text-primary" />
                      <div className="flex flex-col">
                        <span>导出 PDF</span>
                        <span className="text-xs text-muted-foreground">
                          适合打印、转发查看
                        </span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exporting}
                      onSelect={() => void onExport("pdf-compact")}
                    >
                      <FileText className="text-primary" />
                      <div className="flex flex-col">
                        <span>PDF 精简版</span>
                        <span className="text-xs text-muted-foreground">
                          每人一行，看提交进度
                        </span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exporting}
                      onSelect={() => void onExport("excel")}
                    >
                      <FileSpreadsheet className="text-emerald-700" />
                      <div className="flex flex-col">
                        <span>导出 Excel</span>
                        <span className="text-xs text-muted-foreground">
                          可筛选、统计的表格（.xlsx）
                        </span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exporting}
                      onSelect={() => void onExport("image")}
                    >
                      <FileImage className="text-blue-600" />
                      <div className="flex flex-col">
                        <span>导出图片</span>
                        <span className="text-xs text-muted-foreground">
                          一张长图，方便发到群里（.png）
                        </span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exporting}
                      onSelect={() => void onExport("clipboard")}
                    >
                      <ClipboardCopy className="text-violet-700" />
                      <div className="flex flex-col">
                        <span>复制图片</span>
                        <span className="text-xs text-muted-foreground">
                          复制到剪贴板，可直接粘贴
                        </span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              <div className="flex rounded-lg border p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={tab === "overview" ? "secondary" : "ghost"}
                  className="h-8"
                  onClick={() => setTab("overview")}
                >
                  总览
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={tab === "progress" ? "secondary" : "ghost"}
                  className="h-8"
                  onClick={() => setTab("progress")}
                >
                  进度
                </Button>
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  if (tab === "progress") setProgressNonce((n) => n + 1);
                  else void load();
                }}
                disabled={tab === "overview" && loading}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {tab === "progress" ? (
            <CampaignProgressPanel refreshNonce={progressNonce} />
          ) : (
            <>

          {showForm ? (
            <form
              onSubmit={onCreate}
              className="space-y-4 rounded-lg border p-4"
            >
              <div className="space-y-2">
                <Label>发放方式</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label className="flex flex-1 cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted/50">
                    <input
                      type="radio"
                      name="distributionMode"
                      className="mt-1"
                      checked={distributionMode === "hospital"}
                      onChange={() => setDistributionMode("hospital")}
                    />
                    <span>
                      <span className="font-medium">按医院派发</span>
                      <span className="mt-0.5 block text-muted-foreground">
                        选定医院后锁定客户名，每家一条任务
                      </span>
                    </span>
                  </label>
                  <label className="flex flex-1 cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted/50">
                    <input
                      type="radio"
                      name="distributionMode"
                      className="mt-1"
                      checked={distributionMode === "collector_open"}
                      onChange={() => setDistributionMode("collector_open")}
                    />
                    <span>
                      <span className="font-medium">发给采集员（自选医院）</span>
                      <span className="mt-0.5 block text-muted-foreground">
                        不锁客户名；填报时联想数据库已有医院，可重复提交
                      </span>
                    </span>
                  </label>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>标题</Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：2024 化学发光装机盘点"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>模板</Label>
                  <Select value={templateId} onValueChange={setTemplateId}>
                    <SelectTrigger>
                      <SelectValue placeholder="选择模板" />
                    </SelectTrigger>
                    <SelectContent>
                      {templates.map((t) => {
                        const n = t.schema?.fields?.length ?? 0;
                        return (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}（{t.code} · {n} 字段）
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
                {distributionMode === "hospital" ? (
                  <div className="space-y-2">
                    <Label>采集员</Label>
                    <Select value={assigneeId} onValueChange={setAssigneeId}>
                      <SelectTrigger>
                        <SelectValue placeholder="选择采集员" />
                      </SelectTrigger>
                      <SelectContent>
                        {collectors.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} ({c.email})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label>截止时间（可选）</Label>
                  <Input
                    type="datetime-local"
                    value={dueAt}
                    onChange={(e) => setDueAt(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>说明（可选）</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              {distributionMode === "collector_open" ? (
                <div className="space-y-2">
                  <Label>
                    采集员（已选 {selectedCollectorIds.length} 人，每人一条可重复填报任务）
                  </Label>
                  <div className="max-h-48 overflow-auto rounded-md border p-2">
                    {collectors.length === 0 ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        暂无已审核的非管理员用户
                      </p>
                    ) : (
                      collectors.map((c) => (
                        <label
                          key={c.id}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted"
                        >
                          <input
                            type="checkbox"
                            checked={selectedCollectorIds.includes(c.id)}
                            onChange={() => {
                              setSelectedCollectorIds((prev) =>
                                prev.includes(c.id)
                                  ? prev.filter((x) => x !== c.id)
                                  : [...prev, c.id],
                              );
                            }}
                          />
                          <span>
                            {c.name}
                            <span className="ml-2 text-muted-foreground">
                              {c.email}
                            </span>
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>
                    医院（已选 {selectedHospitals.length} 家，每家生成一条任务）
                  </Label>
                  <Input
                    placeholder="输入医院名称搜索"
                    value={hospitalKeyword}
                    onChange={(e) => setHospitalKeyword(e.target.value)}
                  />
                  <div className="max-h-48 overflow-auto rounded-md border p-2">
                    {filteredHospitals.map((h) => (
                      <label
                        key={h.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          checked={selectedHospitals.includes(h.id)}
                          onChange={() => toggleHospital(h)}
                        />
                        <span>
                          {h.name}
                          <span className="ml-2 text-muted-foreground">
                            {[h.province, h.city].filter(Boolean).join(" ")}
                          </span>
                        </span>
                      </label>
                    ))}
                    {filteredHospitals.length === 0 ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        {hospitalSearching
                          ? "搜索中…"
                          : hospitalKeyword.trim()
                            ? "无匹配医院"
                            : "输入关键字搜索已有医院（含客户管理新建）"}
                      </p>
                    ) : null}
                  </div>
                </div>
              )}
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                创建发放
              </Button>
            </form>
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <Select value={collectorFilter} onValueChange={setCollectorFilter}>
              <SelectTrigger className="w-full sm:w-[160px]" aria-label="按采集者筛选">
                <SelectValue placeholder="采集者" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部采集者</SelectItem>
                {collectorFilterOptions.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[140px]" aria-label="按状态筛选">
                <SelectValue placeholder="状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {CAMPAIGN_STATUS_FILTERS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DesktopTable className="rounded-md">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>标题</TableHead>
                  <TableHead>模板</TableHead>
                  <TableHead>任务数</TableHead>
                  <TableHead>采集者</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>审核</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="w-[160px]">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground">
                      加载中…
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground">
                      暂无发放
                    </TableCell>
                  </TableRow>
                ) : visibleItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground">
                      没有符合筛选条件的发放
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedItems.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">
                        <div>{c.title}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {c.distributionMode === "collector_open"
                            ? "自选医院 · 可重复填"
                            : "按医院锁定"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {templateLabel(c.templateId, c.templateTitle)}
                      </TableCell>
                      <TableCell>{c.assignmentCount}</TableCell>
                      <TableCell className="max-w-[180px] text-sm">
                        {campaignAssigneeLabel(c)}
                      </TableCell>
                      <TableCell>{campaignStatusBadge(c)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {reviewProgressLabel(c)}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">{formatCampaignCreatedAt(c.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          {c.status === "active" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={saving}
                              onClick={() => onClose(c.id)}
                            >
                              关闭
                            </Button>
                          ) : null}
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:bg-destructive/10"
                            disabled={saving}
                            onClick={() => onDelete(c)}
                          >
                            <Trash2 className="mr-1 h-3.5 w-3.5" />
                            删除
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </DesktopTable>

          <MobileCardList>
            {loading ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                加载中…
              </li>
            ) : items.length === 0 ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                暂无发放
              </li>
            ) : visibleItems.length === 0 ? (
              <li className="flex h-24 items-center justify-center text-sm text-muted-foreground">
                没有符合筛选条件的发放
              </li>
            ) : (
              pagedItems.map((c) => (
                <MobileCardItem key={c.id}>
                  <div className="font-medium">{c.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.distributionMode === "collector_open"
                      ? "自选医院 · 可重复填"
                      : "按医院锁定"}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {templateLabel(c.templateId, c.templateTitle)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-muted-foreground">
                      {c.assignmentCount} 条任务
                    </span>
                    {campaignStatusBadge(c)}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    采集者：{campaignAssigneeLabel(c)}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {reviewProgressLabel(c)}
                  </div>
                  <div className="font-mono text-xs tabular-nums text-muted-foreground">
                    {formatCampaignCreatedAt(c.createdAt)}
                  </div>
                  <div className="flex flex-col gap-2">
                    {c.status === "active" ? (
                      <Button
                        variant="outline"
                        className="min-h-10 w-full"
                        disabled={saving}
                        onClick={() => onClose(c.id)}
                      >
                        关闭
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      className="min-h-10 w-full text-destructive hover:bg-destructive/10"
                      disabled={saving}
                      onClick={() => onDelete(c)}
                    >
                      <Trash2 className="mr-1 h-4 w-4" />
                      删除
                    </Button>
                  </div>
                </MobileCardItem>
              ))
            )}
          </MobileCardList>

          {!loading && visibleItems.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>
                第 {currentPage} / {pageCount} 页 · 本页 {pagedItems.length} 次
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setListPage(currentPage - 1)}
                >
                  上一页
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= pageCount}
                  onClick={() => setListPage(currentPage + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          ) : null}
            </>
          )}
        </CardContent>
      </Card>
      {confirmDlg.dialog}
    </div>
  );
}

export default function SurveyCampaignsPageEntry() {
  return (
    <Suspense fallback={null}>
      <SurveyCampaignsPage />
    </Suspense>
  );
}
