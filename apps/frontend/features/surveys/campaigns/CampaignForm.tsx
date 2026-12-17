import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { CampaignsState } from "./useCampaigns";

export function CampaignForm({ state }: { state: CampaignsState }) {
  const {
    onCreate,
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
  } = state;
  return (
    <>
      <form onSubmit={onCreate} className="flex min-h-0 flex-col">
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <fieldset
            disabled={saving}
            className="min-w-0 space-y-4 p-5 sm:px-6 [&_input]:accent-primary"
          >
            <div className="space-y-2">
              <Label>发放方式</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex flex-1 cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input
                    type="radio"
                    name="distributionMode"
                    className="mt-1"
                    checked={distributionMode === "hospital"}
                    onChange={() => setDistributionMode("hospital")}
                  />
                  <span>
                    <span className="font-medium">指定医院</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      每家填一次，医院名称自动带入
                    </span>
                  </span>
                </label>
                <label className="flex flex-1 cursor-pointer items-start gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input
                    type="radio"
                    name="distributionMode"
                    className="mt-1"
                    checked={distributionMode === "collector_open"}
                    onChange={() => setDistributionMode("collector_open")}
                  />
                  <span>
                    <span className="font-medium">自选医院</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      采集员逐家填报，可采集多家
                    </span>
                  </span>
                </label>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="campaign-topic">采集内容</Label>
                <Input
                  id="campaign-topic"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="如血球，留空使用模板名"
                />
              </div>
              <div className="space-y-2">
                <Label>模板</Label>
                <Select value={templateId} onValueChange={setTemplateId}>
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder="选择模板" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => {
                      const n = t.schema?.fields?.length ?? 0;
                      return (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title}（{n} 题）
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
                    <SelectTrigger className="w-full min-w-0">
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
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            {distributionMode === "collector_open" ? (
              <div className="space-y-2">
                <Label>
                  采集员（已选 {selectedCollectorIds.length} 人）
                </Label>
                <div className="max-h-48 overflow-auto rounded-md border p-2">
                  {collectors.length === 0 ? (
                    <p className="p-2 text-sm text-muted-foreground">暂无已审核的非管理员用户</p>
                  ) : (
                    collectors.map((c) => (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm break-all hover:bg-muted has-[:checked]:bg-primary/5"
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
                          <span className="ml-2 text-muted-foreground">{c.email}</span>
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>医院（已选 {selectedHospitals.length} 家）</Label>
                <Input
                  placeholder="输入医院名称搜索"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  value={hospitalKeyword}
                  onChange={(e) => setHospitalKeyword(e.target.value)}
                />
                <div className="max-h-48 overflow-auto rounded-md border p-2">
                  {filteredHospitals.map((h) => (
                    <label
                      key={h.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm break-all hover:bg-muted has-[:checked]:bg-primary/5"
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
                          : "输入关键词搜索医院"}
                    </p>
                  ) : null}
                </div>
              </div>
            )}
            {state.taskTitle ? (
              <div className="rounded-md bg-muted px-3 py-2 text-sm break-words">
                <span className="mr-2 text-muted-foreground">任务名称</span>
                {state.taskTitle}
              </div>
            ) : null}
          </fieldset>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-card px-5 py-4">
          {state.formError ? (
            <p role="alert" className="mr-auto text-sm text-destructive">
              {state.formError}
            </p>
          ) : (
            <span className="mr-auto text-sm text-muted-foreground">
              将创建{" "}
              {distributionMode === "hospital"
                ? selectedHospitals.length
                : selectedCollectorIds.length}{" "}
              条任务
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => state.setShowForm(false)}
          >
            取消
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            创建发放
          </Button>
        </div>
      </form>
    </>
  );
}
