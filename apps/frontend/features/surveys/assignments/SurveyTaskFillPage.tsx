"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CircleCheck, Loader2, Save, Send } from "lucide-react";

import {
  getMySurveyAssignment,
  saveSurveyDraft,
  submitSurveyAssignment,
  type SurveyAssignment,
} from "@/features/surveys/assignments/api";
import { SurveyAnswersForm } from "@/features/surveys/answers/SurveyAnswersForm";
import { isHospitalNameField } from "@/features/surveys/answers/fields";
import { normalizeSurveyFormAnswers, validateSurveyAnswersClient } from "@/features/surveys/answers/validation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import { canFill } from "./taskGroups";
import { FillGuide } from "./FillGuide";

function assignmentStatusLabel(status: string): string {
  switch (status) {
    case "todo":
      return "待填写";
    case "in_progress":
      return "填写中";
    case "submitted":
      return "已提交";
    case "rejected":
      return "驳回";
    case "approved":
      return "已通过";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}

export default function SurveyTaskFillPage() {
  const params = useParams();
  return <TaskFill id={String(params.id || "")} />;
}

type Preview = {
  load: () => ReturnType<typeof getMySurveyAssignment>;
  onBack: () => void;
};

export function TaskFill({ id, preview }: { id: string; preview?: Preview }) {
  const router = useRouter();
  const [receipt, setReceipt] = useState<{
    id: string;
    name: string;
    nextId?: string;
  } | null>(null);
  const [assignment, setAssignment] = useState<SurveyAssignment | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const actionFeedbackRef = useRef<HTMLDivElement | null>(null);
  const [linkedHospitalId, setLinkedHospitalId] = useState<number | undefined>(
    undefined,
  );

  const showActionFeedback = (kind: "error" | "message", value: string) => {
    if (kind === "error") setError(value);
    else setMessage(value);
    window.setTimeout(() => {
      actionFeedbackRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 50);
  };

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    const res = await (preview ? preview.load() : getMySurveyAssignment(id));
    if (res.error) {
      setError(res.error);
      setAssignment(null);
      setLoading(false);
      return;
    }
    if (res.assignment) {
      setAssignment(res.assignment);
      const boundName =
        res.assignment.hospitalId && res.assignment.hospitalName
          ? res.assignment.hospitalName
          : undefined;
      const next = normalizeSurveyFormAnswers(
        res.assignment.schema?.fields || [],
        res.assignment.answers,
        boundName,
      );
      // Bound hospital name is always forced, even if a stale value is stored.
      if (boundName) {
        for (const f of res.assignment.schema?.fields || []) {
          if (f.type === "repeat") continue;
          if (isHospitalNameField(f)) next[f.key] = boundName;
        }
      }
      setAnswers(next);
      setLinkedHospitalId(
        res.assignment.hospitalId
          ? Number(res.assignment.hospitalId)
          : undefined,
      );
    }
    setLoading(false);
  }, [id, preview]);

  useEffect(() => {
    setReceipt(null);
    setMessage(null);
    load();
  }, [load]);

  const readOnly = !!preview || !assignment || !canFill(assignment);
  const hospitalBound = !!(
    assignment?.hospitalId && Number(assignment.hospitalId) > 0
  );
  const lockedKeys = useMemo(() => {
    const s = new Set(assignment?.lockedKeys || []);
    if (hospitalBound) {
      for (const f of assignment?.schema?.fields || []) {
        if (f.type === "repeat") continue;
        if (isHospitalNameField(f)) s.add(f.key);
      }
    }
    return s;
  }, [assignment, hospitalBound]);

  const onSaveDraft = async () => {
    if (readOnly || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    const res = await saveSurveyDraft(id, {
      answers,
      hospitalId:
        linkedHospitalId ??
        (assignment?.hospitalId ? Number(assignment.hospitalId) : undefined),
    });
    setSaving(false);
    if (res.error) showActionFeedback("error", res.error);
    else {
      const savedHid = res.submission?.hospitalId
        ? Number(res.submission.hospitalId)
        : undefined;
      showActionFeedback("message", "草稿已保存");
      await load();
      if (savedHid && savedHid > 0) {
        setLinkedHospitalId(savedHid);
      }
    }
  };

  const onSubmit = async () => {
    if (!assignment || readOnly || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    const resolvedHospitalId =
      linkedHospitalId ??
      (assignment?.hospitalId ? Number(assignment.hospitalId) : undefined);
    const clientError = await validateSurveyAnswersClient({
      fields: assignment?.schema?.fields || [],
      answers,
      hospitalBound,
      hospitalOpen: assignment?.hospitalOpen,
      linkedHospitalId: resolvedHospitalId,
    });
    if (clientError) {
      setSaving(false);
      showActionFeedback("error", clientError);
      return;
    }
    const res = await submitSurveyAssignment(id, {
      answers,
      hospitalId: resolvedHospitalId,
    });
    setSaving(false);
    if (res.error || !res.submission) {
      showActionFeedback("error", res.error || "提交失败");
      return;
    }
    const nameField = assignment.schema?.fields.find(isHospitalNameField);
    const name = res.submission.hospitalName || assignment.hospitalName ||
      (nameField ? String(answers[nameField.key] || "").trim() : "");
    setAnswers(res.submission.answers);
    setAssignment({ ...assignment, status: "submitted", reviewNote: undefined });
    setReceipt({ id, name, nextId: assignment.hospitalOpen ? res.nextAssignmentId : undefined });
  };

  if (loading || (assignment && assignment.id !== id)) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="p-6">
        <p className="text-sm text-destructive">{error || "任务不存在"}</p>
        <Button variant="outline" className="mt-4" onClick={preview?.onBack ?? (() => router.push("/dashboard/surveys/tasks"))}>
          返回
        </Button>
      </div>
    );
  }

  if (receipt?.id === id) {
    return (
      <div className="flex flex-1 items-start justify-center overflow-auto p-4 md:p-10">
        <Card className="w-full max-w-lg gap-5 px-5 py-8 text-center">
          <CircleCheck className="mx-auto size-12 text-emerald-600" />
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">已提交审核</h1>
            <p className="break-words font-medium">{receipt.name}</p>
            <p className="text-sm break-words text-muted-foreground">{assignment.campaignTitle}</p>
          </div>
          <div className="flex flex-col justify-center gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild>
              <Link href="/dashboard/surveys/tasks">返回任务列表</Link>
            </Button>
            <Button variant="outline" onClick={() => setReceipt(null)}>查看本次答卷</Button>
            {receipt.nextId && (
              <Button asChild variant="outline">
                <Link href={`/dashboard/surveys/tasks/${receipt.nextId}`}>继续采集下一家</Link>
              </Button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-auto p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="min-h-10"
          onClick={preview?.onBack ?? (() => router.push("/dashboard/surveys/tasks"))}>
          <ArrowLeft className="mr-1 h-4 w-4" />
          返回
        </Button>
        {assignment.status === "rejected" ? (
          <Badge variant="destructive">{assignmentStatusLabel(assignment.status)}</Badge>
        ) : (
          <Badge variant="outline">{assignmentStatusLabel(assignment.status)}</Badge>
        )}
        {assignment.hospitalName ? (
          <Badge variant="secondary">{assignment.hospitalName}</Badge>
        ) : assignment.hospitalOpen ? (
          <Badge variant="outline">自由采集 · {assignment.distributionMode === "collector_single" ? "仅一家" : "多家"}</Badge>
        ) : null}
        {assignment.campaignStatus === "closed" ? (
          <Badge variant="secondary">发放已关闭</Badge>
        ) : null}
        <div className="ml-auto"><FillGuide /></div>
      </div>

      <Card className="gap-4 border-none bg-transparent py-0 shadow-none">
        <CardHeader className="rounded-xl border bg-card px-5 py-4 shadow-sm">
          <CardTitle className="break-words">
            <span className="mr-2 text-sm font-normal text-muted-foreground">任务</span>
            {assignment.campaignTitle}
          </CardTitle>
          {assignment.templateTitle !== assignment.campaignTitle && (
            <CardDescription>{assignment.templateTitle || assignment.templateCode}</CardDescription>
          )}
          {assignment.status === "rejected" && assignment.reviewNote && (
            <p className="text-sm text-destructive">驳回意见 · {assignment.reviewNote}</p>
          )}
        </CardHeader>
        <CardContent className="space-y-5 px-0 pb-6">
          <SurveyAnswersForm
            fields={assignment.schema?.fields || []}
            sections={assignment.schema?.sections}
            answers={answers}
            onAnswersChange={preview ? () => {} : setAnswers}
            disabled={readOnly || saving}
            lockedKeys={lockedKeys}
            hospitalBound={hospitalBound}
            hospitalName={assignment.hospitalName}
            assignmentId={preview ? undefined : assignment.id}
            campaignTitle={assignment.campaignTitle}
            linkedHospitalId={linkedHospitalId}
            onLinkedHospitalIdChange={setLinkedHospitalId}
          />

          {!readOnly ? (
            <div className="space-y-3">
              <div
                ref={actionFeedbackRef}
                className="space-y-1"
                aria-live="polite"
              >
                {error ? (
                  <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
                {message ? (
                  <p className="rounded-lg border border-emerald-600/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                    {message}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm sm:flex-row sm:flex-wrap sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full sm:w-auto"
                  disabled={saving}
                  onClick={onSaveDraft}
                >
                  {saving ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  保存草稿
                </Button>
                <Button
                  type="button"
                  className="min-h-11 w-full sm:w-auto"
                  disabled={saving}
                  onClick={onSubmit}
                >
                  {saving ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 h-4 w-4" />
                  )}
                  提交审核
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              onClick={preview?.onBack ?? (() => router.push("/dashboard/surveys/tasks"))}
            >
              返回任务列表
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
