import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Send,
  Hospital,
  Users,
  ArrowUpRight,
  Loader2,
  Download,
  ChevronDown,
  FileText,
  FileSpreadsheet,
  FileImage,
  ClipboardCopy,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { CampaignProgressPanel } from "../progress/campaign-progress-panel";
import { Suspense } from "react";
import { useCampaigns } from "./useCampaigns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CampaignForm } from "./CampaignForm";
import { CampaignTable } from "./CampaignTable";

function SurveyCampaignsPage() {
  const state = useCampaigns();
  const {
    user,
    tab,
    total,
    filtersActive,
    visibleItems,
    setShowForm,
    showForm,
    exporting,
    onExport,
    setTab,
    setProgressNonce,
    load,
    loading,
    error,
    progressNonce,
    confirmDlg,
  } = state;
  if (!user || user.role !== "admin") return null;

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:p-6">
      <Card className="@container/survey gap-5 border-none bg-transparent py-0 shadow-none">
        <CardHeader className="px-0 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                <Send className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle className="mb-1 text-lg leading-tight">问卷发放</CardTitle>
                <CardDescription>
                  {tab === "progress"
                    ? "查看任务达成情况和客户明细"
                    : `共 ${total} 次发放${filtersActive ? ` · 筛选后 ${visibleItems.length} 次` : ""}`}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
                    {tab === "progress" && (state.progressFilters.campaign || state.progressFilters.search.trim() || state.progressFilters.followUp)
                      ? "导出筛选结果" : "导出"}
                    <ChevronDown className="ml-1 h-4 w-4 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    {tab === "progress" ? "导出进度报表" : "导出格式"}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={exporting} onSelect={() => void onExport("pdf")}>
                    <FileText className="text-primary" />
                    <div className="flex flex-col">
                      <span>导出 PDF</span>
                      <span className="text-xs text-muted-foreground">适合打印、转发查看</span>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={exporting}
                    onSelect={() => void onExport("pdf-compact")}
                  >
                    <FileText className="text-primary" />
                    <div className="flex flex-col">
                      <span>PDF 精简版</span>
                      <span className="text-xs text-muted-foreground">每人一行，看任务达成情况</span>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={exporting} onSelect={() => void onExport("excel")}>
                    <FileSpreadsheet className="text-emerald-700" />
                    <div className="flex flex-col">
                      <span>导出 Excel</span>
                      <span className="text-xs text-muted-foreground">
                        可筛选、统计的表格（.xlsx）
                      </span>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={exporting} onSelect={() => void onExport("image")}>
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
              <div className="flex rounded-xl border bg-muted/60 p-1">
                <Button
                  type="button"
                  size="sm"
                  aria-pressed={tab === "overview"}
                  variant={tab === "overview" ? "secondary" : "ghost"}
                  className="h-8 rounded-lg aria-pressed:bg-card aria-pressed:shadow-sm"
                  onClick={() => setTab("overview")}
                >
                  总览
                </Button>
                <Button
                  type="button"
                  size="sm"
                  aria-pressed={tab === "progress"}
                  variant={tab === "progress" ? "secondary" : "ghost"}
                  className="h-8 rounded-lg aria-pressed:bg-card aria-pressed:shadow-sm"
                  onClick={() => setTab("progress")}
                >
                  进度
                </Button>
              </div>
              <Button
                variant="outline"
                size="icon"
                aria-label="刷新列表"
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
            <CampaignProgressPanel refreshNonce={progressNonce} filters={state.progressFilters}
              onFilter={state.setProgressFilters} />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ["hospital", Hospital, "专项采集", "按人分配客户，每人至少一家"],
                  ["collector_single", Users, "自由采集", "采集员自选客户，可选持续或单次"],
                ] as const).map(([mode, Icon, label, hint]) => (
                  <button type="button" key={mode} disabled={state.saving || loading} onClick={() => state.openForm(mode)}
                    className="group flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring">
                    <span className={mode === "hospital"
                      ? "grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
                      : "grid size-11 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-400"}>
                      <Icon className="size-5" />
                    </span>
                    <span className="flex-1">
                      <span className="block font-semibold">{label}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
                    </span>
                    <ArrowUpRight className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" />
                  </button>
                ))}
              </div>
              <h2 className="pt-2 text-sm font-semibold">发放记录</h2>
              <CampaignTable state={state} />
            </>
          )}
        </CardContent>
      </Card>
      {confirmDlg.dialog}
      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          if (!state.saving) setShowForm(open);
        }}
      >
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] sm:max-w-[min(46rem,calc(100%-2rem))] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-5 pr-10">
            <DialogTitle className="break-words">
              {state.managing?.status === "active" ? "编辑专项采集" : state.managing?.title || (state.distributionMode === "hospital" ? "新建专项采集" : "自由采集")}
            </DialogTitle>
            <DialogDescription>
              {state.managing
                ? state.managing.status === "active"
                  ? `${state.managing.templateTitle || "专项采集"} · 可修改任务名称，或选择采集员调整客户。`
                  : `${state.managing.templateTitle || "专项采集"} · ${state.managing.memberIds.length} 人 · ${state.managing.assignmentCount} 家客户`
                : state.distributionMode === "hospital"
                  ? "每名采集员至少分配一家客户，发放后可调整待填写的客户。"
                  : "一名采集员，自行选择或填写客户。"}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-col">
            {showForm && <CampaignForm state={state} />}
          </div>
        </DialogContent>
      </Dialog>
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
