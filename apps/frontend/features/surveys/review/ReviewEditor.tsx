import { type SurveySubmission } from "@/features/surveys/review/api";
import { type DraftState } from "@/features/surveys/review/types";
import { type Dispatch, type SetStateAction } from "react";
import { SurveyAnswersForm } from "@/features/surveys/answers/SurveyAnswersForm";
import { Button } from "@/components/ui/button";
import { Loader2, Save, Check, X, Undo2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SurveyAnswersView } from "@/features/surveys/answers/SurveyAnswersView";

export function ReviewEditor({
  item,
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

  return (
    <div className="space-y-3">
      <div className="border-b border-border/60 pb-3 text-sm">
        <div>
          <span className="text-muted-foreground">客户：</span>
          <span className="font-medium">{item.hospitalName || "—"}</span>
        </div>
        {item.campaignTitle ? (
          <div className="mt-1 text-muted-foreground">发放：{item.campaignTitle}</div>
        ) : null}
        {item.assigneeName || item.collectorName ? (
          <div className="mt-1 text-muted-foreground">
            采集员：{item.assigneeName || item.collectorName}
            {item.assigneeEmail ? `（${item.assigneeEmail}）` : ""}
          </div>
        ) : null}
      </div>

      {isPending ? (
        <>
          <SurveyAnswersForm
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
          {error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
              {message}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 sm:min-h-8"
              disabled={acting}
              onClick={onSave}
            >
              {acting ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-1 h-4 w-4" />
              )}
              保存修改
            </Button>
            <Button
              type="button"
              size="sm"
              className="min-h-10 sm:min-h-8"
              disabled={acting}
              onClick={onApprove}
            >
              {acting ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Check className="mr-1 h-4 w-4" />
              )}
              通过
            </Button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Input
              className="w-full sm:max-w-md"
              placeholder="驳回原因（必填）"
              value={rejectNote}
              onChange={(e) => onRejectNoteChange(e.target.value)}
            />
            <Button
              variant="destructive"
              size="sm"
              className="min-h-10 sm:min-h-8"
              disabled={acting}
              onClick={onReject}
            >
              <X className="mr-1 h-4 w-4" />
              驳回
            </Button>
          </div>
        </>
      ) : (
        <>
          <SurveyAnswersView
            answers={item.answers || {}}
            fields={item.schema?.fields}
            sections={item.schema?.sections}
          />
          {item.reviewNote ? (
            <p className="text-sm text-muted-foreground">审核备注：{item.reviewNote}</p>
          ) : null}
          {error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
              {message}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="min-h-10 sm:min-h-8"
              disabled={acting}
              onClick={onUnapprove}
            >
              {acting ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Undo2 className="mr-1 h-4 w-4" />
              )}
              撤销
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
