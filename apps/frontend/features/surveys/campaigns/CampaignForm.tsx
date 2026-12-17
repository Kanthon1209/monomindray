import { useState } from "react";
import { ChevronDown, Loader2, Send } from "lucide-react";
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
  const name = title.trim() || template?.title || "";
  const newMembers = plan.members.length - plan.original.length;

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || plan.readOnly) return;
    setFormError(null);
    if (!managing && !template?.schema.fields.length) return setFormError("请选择包含题目的模板");
    if (!plan.members.length) return setFormError("请选择采集员");
    if (managing && !plan.allocations.length) return setFormError("请添加采集员或客户");
    if (plan.single && /医院|卫生院|院区/.test(title) && !(await confirmDlg.ask({
      title: "需要指定客户吗？",
      description: "专项采集可以为采集员指定客户，自由采集由采集员自行选择。",
      confirmLabel: "仍用自由采集",
      cancelLabel: "改为专项采集",
      destructive: false,
    }))) {
      state.setDistributionMode("hospital");
      return;
    }
    setSaving(true);
    try {
      const result = managing
        ? await addCampaignAssignments(managing.id, plan.allocations)
        : await createSurveyCampaign({
            title: name, templateId: Number(templateId), distributionMode,
            dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
            description: description.trim() || undefined,
            ...(plan.single ? { assigneeId: Number(plan.members[0]) } : { allocations: plan.allocations }),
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
                <Label htmlFor="campaign-topic">任务名称</Label>
                <Input id="campaign-topic" value={title} onChange={(e) => setTitle(e.target.value)}
                  maxLength={200} placeholder={plan.single ? "如全市设备调查" : "如第三季度血球情况采集"} />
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
          <CampaignAllocation plan={plan} />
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
        {state.formError ? (
          <p role="alert" className="mr-auto text-sm text-destructive">{state.formError}</p>
        ) : (
          <p className="mr-auto min-w-0 text-xs text-muted-foreground" aria-live="polite">
            {plan.readOnly ? "任务已关闭" : managing ? `新增 ${newMembers} 人 · ${plan.newCount} 家客户`
              : plan.single ? (plan.members[0] ? `发给${plan.nameOf(plan.members[0])}` : "请选择采集员")
                : `${plan.members.length} 人 · ${plan.newCount} 家客户`}
          </p>
        )}
        <Button type="button" variant="outline" disabled={saving} onClick={() => state.setShowForm(false)}>
          {plan.readOnly ? "返回" : "取消"}
        </Button>
        {!plan.readOnly && (
          <Button type="submit" disabled={saving || (!!managing && !plan.allocations.length)}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            {managing ? "保存分配" : plan.single ? "确认发放" : "创建任务"}
          </Button>
        )}
      </div>
    </form>
  );
}
