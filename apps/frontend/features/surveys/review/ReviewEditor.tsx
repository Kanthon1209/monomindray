import { type SurveySubmission } from "@/features/surveys/review/api";
import { type DraftState } from "@/features/surveys/review/types";
import { type Dispatch, type SetStateAction } from "react";
import { SurveyAnswersForm } from "@/features/surveys/answers/SurveyAnswersForm";
import { Button } from "@/components/ui/button";
import { useId, useState } from "react";
import { ClipboardCheck, Loader2, Save, Check, X, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatAlignedDateTime } from "@/lib/users-admin";
import { groupBySection } from "../answers/fields";
import { Input } from "@/components/ui/input";
import { SurveyAnswersView } from "@/features/surveys/answers/SurveyAnswersView";

export function ReviewEditor({
  item,
  onClose,
  isPending,
  acting,
  rejectNote,
  onRejectNoteChange,
  draft,
  onDraftChange,
  error,
  message,
  onSave,
  onApprove,
  onReject,
  onUnapprove,
}: {
  item: SurveySubmission;
  onClose: () => void;
  isPending: boolean;
  acting: boolean;
  rejectNote: string;
  onRejectNoteChange: (value: string) => void;
  draft: DraftState;
  onDraftChange: (next: DraftState | ((prev: DraftState) => DraftState)) => void;
  error?: string | null;
  message?: string | null;
  onSave: () => void;
  onApprove: () => void;
  onReject: () => void;
  onUnapprove?: () => void;
}) {
  const hospitalBound = !!(item.hospitalId && Number(item.hospitalId) > 0);
  const setAnswers: Dispatch<SetStateAction<Record<string, any>>> = (update) => {
    onDraftChange((prev) => ({
      ...prev,
      answers: typeof update === "function" ? update(prev.answers) : update,
    }));
  };

  const prefix = useId();
  const [rejecting, setRejecting] = useState(Boolean(rejectNote));
  const fields = item.schema?.fields || [];
  const groups = groupBySection(fields, item.schema?.sections).map(([name]) => name);
  const devices = fields.find((f) => f.type === "repeat" && f.key === "devices");
  if (devices) groups.push(devices.label || "设备");

  function jumpTo(index: number) {
    const section = document.getElementById(`${prefix}-${index}`);
    const toggle = section?.querySelector<HTMLButtonElement>("button[aria-expanded]");
    if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
    toggle?.focus({ preventScroll: true });
    requestAnimationFrame(() => section?.scrollIntoView({ block: "start" }));
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !acting) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[92dvh] w-[96vw] max-w-none flex-col gap-0 overflow-hidden rounded-2xl bg-card sm:max-w-[64rem]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(prefix)?.focus();
        }}
      >
        <header className="flex shrink-0 items-start gap-3 border-b p-4 sm:px-6 sm:py-5">
          <div className="hidden size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:grid">
            <ClipboardCheck className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-lg leading-tight [overflow-wrap:anywhere]">
                {item.hospitalName || item.campaignTitle || "答卷审阅"}
              </DialogTitle>
              <Badge variant={isPending ? "warning" : "success"}>{isPending ? "待审核" : "已通过"}</Badge>
            </div>
            <DialogDescription className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {item.hospitalName && item.campaignTitle && <span>{item.campaignTitle}</span>}
              <span title={item.assigneeEmail}>采集员 · {item.assigneeName || item.collectorName || "—"}</span>
              {item.submittedAt && <span>提交于 {formatAlignedDateTime(item.submittedAt)}</span>}
            </DialogDescription>
          </div>
          <Button id={prefix} variant="ghost" size="icon" disabled={acting} onClick={onClose} aria-label="关闭审阅">
            <X className="size-5" />
          </Button>
        </header>
        {isPending && groups.length > 1 && (
          <nav aria-label="答卷分组" className="flex shrink-0 gap-2 overflow-x-auto border-b px-4 py-2 sm:px-6">
            {groups.map((name, index) => (
              <Button key={index} size="sm" variant="ghost" onClick={() => jumpTo(index)}>
                <span className="text-xs tabular-nums text-primary">{String(index + 1).padStart(2, "0")}</span>
                {name}
              </Button>
            ))}
          </nav>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/45 p-3 sm:p-5">
          {isPending ? (
            <SurveyAnswersForm
              sectionIdPrefix={prefix}
              className="space-y-4 [&>div]:scroll-mt-4 [&>div]:rounded-xl [&>div]:bg-card [&>div]:shadow-sm [&>div>button]:text-primary [&_label]:text-muted-foreground"
              fields={item.schema?.fields || []}
              sections={item.schema?.sections}
              answers={draft.answers}
              onAnswersChange={setAnswers}
              allowLockedEdit
              hospitalBound={hospitalBound}
              hospitalName={item.hospitalName}
              assignmentId={item.assignmentId}
              linkedHospitalId={draft.hospitalId}
              onLinkedHospitalIdChange={(id) =>
                onDraftChange((prev) => ({ ...prev, hospitalId: id }))
              }
            />
          ) : (
            <div className="space-y-4 rounded-xl border bg-card p-4 shadow-sm">
              <SurveyAnswersView answers={item.answers || {}} fields={item.schema?.fields} sections={item.schema?.sections} />
              {item.reviewNote && <p className="text-sm text-muted-foreground">审核备注：{item.reviewNote}</p>}
            </div>
          )}
        </div>
        <footer className="max-h-[38dvh] shrink-0 space-y-2 overflow-y-auto border-t p-3 sm:px-6 sm:py-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {acting && <Loader2 className="size-4 animate-spin" />}
            {isPending ? rejecting ? (
              <>
                <Input
                  autoFocus
                  className="min-w-40 flex-1"
                  aria-label="驳回原因"
                  placeholder="请填写驳回原因"
                  value={rejectNote}
                  disabled={acting}
                  onChange={(e) => onRejectNoteChange(e.target.value)}
                />
                <Button variant="ghost" disabled={acting} onClick={() => setRejecting(false)}>取消</Button>
                <Button variant="destructive" disabled={acting || !rejectNote.trim()} onClick={onReject}>确认驳回</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" className="mr-auto text-destructive" disabled={acting} onClick={() => setRejecting(true)}>
                  <Undo2 />驳回
                </Button>
                <Button variant="outline" disabled={acting} onClick={onSave}><Save />保存修改</Button>
                <Button disabled={acting} onClick={onApprove}><Check />通过</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" className="mr-auto text-destructive" disabled={acting} onClick={onUnapprove}>
                  <Undo2 />撤销通过
                </Button>
                <Button variant="outline" disabled={acting} onClick={onClose}>关闭</Button>
              </>
            )}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
