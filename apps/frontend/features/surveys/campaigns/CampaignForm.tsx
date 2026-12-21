import { useState } from "react";
import { Check, ChevronDown, Copy, Loader2, Send } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CampaignAllocation } from "./CampaignAllocation";
import { useAllocation } from "./useAllocation";
import { addCampaignAssignments, createSurveyCampaign } from "./api";
import type { CampaignsState } from "./useCampaigns";

export function CampaignForm({ state }: { state: CampaignsState }) {
  const { managing, saving, setSaving, setFormError, templates, distributionMode, confirmDlg } = state;
  const [title, setTitle] = useState("");
  const [templateId, setTemplateId] = useState(templates[0]?.id || "");
  const [dueAt, setDueAt] = useState("");
  const [description, setDescription] = useState("");
  const plan = useAllocation(state);
  const template = templates.find((item) => item.id === templateId);
  const name = managing?.title || title.trim() || template?.title || "";
  const [attempted, setAttempted] = useState(false);
  const missing = attempted && plan.unassigned[0];
  const error = missing ? `请为${plan.nameOf(missing)}分配至少一家客户。由采集员自选客户时，请使用自由采集。` : state.formError;
  const [copied, setCopied] = useState(false);
  const copyName = async () => {
    try {
      await navigator.clipboard.writeText(name);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setFormError("复制失败，请手动复制任务名称");
    }
  };
  const newMembers = plan.members.length - plan.original.length;

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || plan.readOnly) return;
    setFormError(null);
    if (!managing && !template?.schema.fields.length) return setFormError("请选择包含题目的模板");
    if (!plan.members.length) return setFormError("请选择采集员");
    if (plan.unassigned.length) {
      const id = plan.unassigned[0];
      plan.setActiveId(id);
      setAttempted(true);
      if (!managing && plan.members.length === 1 && await confirmDlg.ask({
        title: "尚未分配客户",
        description: "专项采集至少分配一家客户。若由采集员自选客户，可改为自由采集。",
        confirmLabel: "改为自由采集",
        cancelLabel: "继续分配",
        destructive: false,
      })) {
        state.setDistributionMode("collector_single");
        setFormError(null);
      }
      return;
    }
    if (managing && !plan.allocations.length) return setFormError("请先添加客户");
    setSaving(true);
    try {
      const result = managing
        ? await addCampaignAssignments(managing.id, plan.allocations)
        : await createSurveyCampaign({
            title: name, templateId: Number(templateId), distributionMode,
            dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
            description: description.trim() || undefined,
            ...(plan.free ? { assigneeId: Number(plan.members[0]) } : { allocations: plan.allocations }),
          });
      if (result.error) return setFormError(result.error);
      await state.afterSave();
    } catch {
      setFormError("保存失败，请刷新任务核对后重试");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSave} className="flex min-h-0 flex-col">
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <fieldset disabled={saving} className="min-w-0 space-y-5 p-5 sm:px-6 [&_input]:accent-primary">
          {!managing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="campaign-topic">任务名称</Label>
                  <button type="button" onClick={copyName} disabled={!name}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary" aria-label="复制任务名称">
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied ? "已复制" : "复制"}
                  </button>
                </div>
                <Input id="campaign-topic" value={title} onChange={(e) => setTitle(e.target.value)}
                  maxLength={200} placeholder={plan.free ? "如全市设备调查" : "如第三季度血球情况采集"} />
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="template">问卷模板</Label>
                <Select value={templateId} onValueChange={setTemplateId}>
                  <SelectTrigger id="template"><SelectValue placeholder="选择模板" /></SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.title}（{t.schema.fields.length} 题）</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          {plan.free && (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="采集数量">
              {(["collector_single", "collector_open"] as const).map((mode) => (
                <button key={mode} type="button" aria-pressed={mode === distributionMode}
                  onClick={() => state.setDistributionMode(mode)}
                  className="rounded-xl border p-3 text-left text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary">
                  {mode === "collector_single" ? "仅一家" : "多家"}
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    {mode === "collector_single" ? "提交后完成采集" : "可继续采集下一家"}
                  </span>
                </button>
              ))}
            </div>
          )}
          <CampaignAllocation plan={plan} name={name} />
          {!managing && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground">
                <ChevronDown className="size-4 -rotate-90 group-open:rotate-0" />截止时间与说明
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Input aria-label="截止时间" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
                <Input aria-label="说明" placeholder="填写说明（可选）" value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            </details>
          )}
        </fieldset>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
        {error ? (
          <p role="alert" className="mr-auto w-full text-sm text-destructive">{error}</p>
        ) : (
          <p className="mr-auto min-w-0 text-xs text-muted-foreground" aria-live="polite">
            {plan.readOnly ? "任务已结束" : managing ? `新增 ${newMembers} 人 · ${plan.newCount} 家客户`
              : plan.free ? (plan.members[0] ? `发给${plan.nameOf(plan.members[0])}` : "请选择采集员")
                : `${plan.members.length} 人 · ${plan.newCount} 家客户`}
          </p>
        )}
        <Button type="button" variant="outline" disabled={saving} onClick={() => state.setShowForm(false)}>
          {plan.readOnly ? "返回" : "取消"}
        </Button>
        {!plan.readOnly && (
          <Button type="submit" disabled={saving || (!!managing && !plan.allocations.length)}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {managing ? "保存分配" : plan.free ? "确认发放" : "创建任务"}
          </Button>
        )}
      </div>
    </form>
  );
}
