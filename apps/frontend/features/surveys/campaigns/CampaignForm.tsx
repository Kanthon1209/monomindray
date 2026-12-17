import { useState } from "react";
import { ChevronDown, Loader2, Search, Send, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { CampaignsState } from "./useCampaigns";

function HospitalPicker({ state }: { state: CampaignsState }) {
  const {
    chosenHospitals, toggleHospital, hospitalKeyword, setHospitalKeyword, filteredHospitals, hospitalSearching,
  } = state;
  return (
    <div className="space-y-2">
      <Label htmlFor="hospital-query">采集医院</Label>
      {chosenHospitals.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chosenHospitals.map((h) => (
            <button key={h.id} type="button" onClick={() => toggleHospital(h)}
              aria-label={`移除${h.name}`}
              className="flex max-w-full items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-left text-sm text-primary hover:bg-primary/15">
              <span>{h.name} <span className="text-xs">{h.city}</span></span>
              <X className="size-3.5 shrink-0" />
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
        <Input
          id="hospital-query" className="pl-9" autoComplete="off"
          placeholder={chosenHospitals.length ? "继续添加医院" : "输入医院名称搜索"}
          value={hospitalKeyword}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (!e.nativeEvent.isComposing && !hospitalSearching && filteredHospitals.length === 1) {
              toggleHospital(filteredHospitals[0]);
            }
          }}
          onChange={(e) => setHospitalKeyword(e.target.value)}
        />
      </div>
      {hospitalKeyword.trim() && (
        <div className="max-h-40 overflow-y-auto rounded-lg border p-1">
          {hospitalSearching || !filteredHospitals.length ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">{hospitalSearching ? "搜索中…" : "没有可添加的医院"}</p>
          ) : filteredHospitals.map((h) => (
            <button key={h.id} type="button" onClick={() => toggleHospital(h)}
              className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
              {h.name}
              <span className="text-xs text-muted-foreground">{[h.province, h.city, h.district].filter(Boolean).join(" ")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CollectorPicker({ state }: { state: CampaignsState }) {
  const [keyword, setKeyword] = useState("");
  const { distributionMode, collectors, selectedCollectorIds, setSelectedCollectorIds, assigneeId, setAssigneeId } = state;
  const single = distributionMode === "hospital";
  const matches = collectors.filter((user) =>
    `${user.name} ${user.email}`.toLowerCase().includes(keyword.trim().toLowerCase()));
  const assignee = collectors.find((user) => user.id === assigneeId);
  return (
    <div className="space-y-2">
      <Label htmlFor="collector-query">采集员{!single && ` · 已选 ${selectedCollectorIds.length} 人`}</Label>
      {single && assignee ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-1 text-sm">
          <span className="truncate">{assignee.name} <span className="text-xs text-muted-foreground">{assignee.email}</span></span>
          <Button variant="ghost" size="sm" type="button" onClick={() => setAssigneeId("")}>更换</Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Input id="collector-query" className="rounded-none border-0 border-b shadow-none focus-visible:ring-inset"
            autoComplete="off" placeholder="搜索姓名或邮箱" value={keyword}
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            onChange={(e) => setKeyword(e.target.value)} />
          <div className="max-h-32 overflow-y-auto p-1">
            {!matches.length && <p className="p-2 text-sm text-muted-foreground">未找到采集员</p>}
            {matches.map((user) => (
              <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted has-[:checked]:bg-primary/5">
                <input type={single ? "radio" : "checkbox"} name="collector"
                  checked={single ? user.id === assigneeId : selectedCollectorIds.includes(user.id)}
                  onChange={() => {
                    if (single) {
                      setAssigneeId(user.id);
                      setKeyword("");
                    } else {
                      setSelectedCollectorIds((prev) => prev.includes(user.id)
                        ? prev.filter((id) => id !== user.id) : [...prev, user.id]);
                    }
                  }} />
                <span className="shrink-0">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CampaignForm({ state }: { state: CampaignsState }) {
  const {
    onCreate, distributionMode, title, setTitle, templateId, setTemplateId, templates, dueAt, setDueAt,
    description, setDescription, selectedCollectorIds, selectedHospitals, saving, taskTitle,
  } = state;
  const single = distributionMode === "hospital";
  return (
    <form onSubmit={onCreate} className="flex min-h-0 flex-col">
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <fieldset disabled={saving} className="min-w-0 space-y-5 p-5 sm:px-6 [&_input]:accent-primary">
          {single && <HospitalPicker state={state} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="campaign-topic">{single ? "采集内容" : "任务名称"}</Label>
              <Input id="campaign-topic" value={title} onChange={(e) => setTitle(e.target.value)}
                placeholder={single ? "如血球、免疫" : "如全市血球设备调查"} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="template">问卷模板</Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger id="template"><SelectValue placeholder="选择模板" /></SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.title}（{t.schema?.fields?.length ?? 0} 题）</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <CollectorPicker state={state} />
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground">
              <ChevronDown className="size-4 -rotate-90 group-open:rotate-0" />截止时间与说明
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Input aria-label="截止时间" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
              <Input aria-label="说明" placeholder="填写说明（可选）" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </details>
          <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-sm" aria-live="polite">
            <p className="text-xs text-muted-foreground">任务预览</p>
            <p className="mt-1 font-medium break-words">{taskTitle || "请选择模板"}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {single ? `${selectedHospitals.length} 家医院 · 每家一份` : `${selectedCollectorIds.length} 名采集员 · 可填报多家医院`}
            </p>
          </div>
        </fieldset>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
        {state.formError && <p role="alert" className="mr-auto text-sm text-destructive">{state.formError}</p>}
        <Button type="button" variant="outline" disabled={saving} onClick={() => state.setShowForm(false)}>取消</Button>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}确认发放
        </Button>
      </div>
    </form>
  );
}
