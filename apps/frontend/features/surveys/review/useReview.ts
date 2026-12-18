import { useAuth } from "@/lib/auth";
import { useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { type ReviewTab, type DraftState } from "@/features/surveys/review/types";
import {
  type SurveySubmission,
  listSurveySubmissions,
  updateSurveySubmissionAnswers,
  previewApproveSurveySubmission,
  approveSurveySubmission,
  rejectSurveySubmission,
  unapproveSurveySubmission,
} from "@/features/surveys/review/api";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useApproveOverwriteDialog } from "@/features/surveys/review/ApproveOverwriteDialog";
import { normalizeSurveyFormAnswers } from "@/features/surveys/answers/validation";
import { validateSurveyAnswersClient } from "@/features/surveys/answers/validation";

export function useReview() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<ReviewTab>("pending");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState<SurveySubmission[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [panelMessage, setPanelMessage] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const confirm = useConfirmDialog();
  const overwriteConfirm = useApproveOverwriteDialog();

  useEffect(() => {
    if (user && user.role !== "admin") {
      router.replace("/dashboard/surveys/tasks");
    }
  }, [user, router]);

  const load = () => {
    setExpandedId(null);
    setRefresh((value) => value + 1);
  };

  const changePage = (next: number) => {
    setExpandedId(null);
    setPanelMessage(null);
    setPage(next);
  };

  const changeTab = (next: ReviewTab) => {
    if (next === tab) return;
    setTab(next);
    changePage(1);
    setDrafts({});
  };

  const changePageSize = (size: number) => {
    setPageSize(size);
    changePage(1);
  };

  useEffect(() => {
    if (user?.role !== "admin") return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const status = tab === "pending" ? "submitted" : "approved";
    listSurveySubmissions({ status, page, pageSize }).then((res) => {
      if (cancelled) return;
      const lastPage = Math.max(1, Math.ceil(res.total / pageSize));
      if (!res.error && page > lastPage) {
        setPage(lastPage);
        return;
      }
      if (res.error) setError(res.error);
      setItems(res.items);
      setTotal(res.total);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user, tab, page, pageSize, refresh]);

  const initDraft = (item: SurveySubmission): DraftState => {
    const existing = draftsRef.current[item.id];
    if (existing) return existing;
    const hospitalId = item.hospitalId ? Number(item.hospitalId) : undefined;
    return {
      answers: normalizeSurveyFormAnswers(
        item.schema?.fields || [],
        item.answers,
        item.hospitalName,
      ),
      hospitalId: hospitalId && hospitalId > 0 ? hospitalId : undefined,
    };
  };

  const ensureDraft = (item: SurveySubmission) => {
    if (draftsRef.current[item.id]) return;
    const next = initDraft(item);
    setDrafts((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: next }));
  };

  const toggleExpand = (item: SurveySubmission) => {
    setPanelMessage(null);
    setError(null);
    setExpandedId((cur) => {
      if (cur === item.id) return null;
      ensureDraft(item);
      return item.id;
    });
  };

  const getDraftPayload = (item: SurveySubmission) => {
    const draft = draftsRef.current[item.id] ?? initDraft(item);
    return {
      answers: draft.answers,
      hospitalId: draft.hospitalId && draft.hospitalId > 0 ? draft.hospitalId : undefined,
    };
  };

  const onSave = async (item: SurveySubmission) => {
    const payload = getDraftPayload(item);
    const clientError = await validateSurveyAnswersClient({
      fields: item.schema?.fields || [],
      answers: payload.answers,
      hospitalBound: !!(item.hospitalId && Number(item.hospitalId) > 0),
      hospitalOpen: !(item.hospitalId && Number(item.hospitalId) > 0),
      linkedHospitalId: payload.hospitalId,
    });
    if (clientError) {
      setPanelMessage(null);
      setError(clientError);
      return;
    }
    setActingId(item.id);
    setError(null);
    setPanelMessage(null);
    const res = await updateSurveySubmissionAnswers(item.id, payload);
    setActingId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.submission) {
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, ...res.submission, schema: res.submission.schema || row.schema }
            : row,
        ),
      );
      setDrafts((prev) => ({
        ...prev,
        [item.id]: {
          answers: normalizeSurveyFormAnswers(
            (res.submission.schema || item.schema)?.fields || [],
            res.submission.answers,
            res.submission.hospitalName || item.hospitalName,
          ),
          hospitalId: res.submission.hospitalId
            ? Number(res.submission.hospitalId)
            : payload.hospitalId,
        },
      }));
    }
    setPanelMessage("修改已保存，答卷仍待审核");
  };

  const onApprove = async (item: SurveySubmission, withEdits: boolean) => {
    const payload = withEdits || draftsRef.current[item.id] ? getDraftPayload(item) : undefined;
    if (payload) {
      const clientError = await validateSurveyAnswersClient({
        fields: item.schema?.fields || [],
        answers: payload.answers,
        hospitalBound: !!(item.hospitalId && Number(item.hospitalId) > 0),
        hospitalOpen: !(item.hospitalId && Number(item.hospitalId) > 0),
        linkedHospitalId: payload.hospitalId,
      });
      if (clientError) {
        setPanelMessage(null);
        setError(clientError);
        if (expandedId !== item.id) {
          ensureDraft(item);
          setExpandedId(item.id);
        }
        return;
      }
    }
    const approveOpts = payload
      ? { answers: payload.answers, hospitalId: payload.hospitalId }
      : undefined;
    setActingId(item.id);
    setError(null);
    setPanelMessage(null);
    const previewRes = await previewApproveSurveySubmission(item.id, approveOpts);
    if (previewRes.error) {
      setActingId(null);
      setError(previewRes.error);
      if (expandedId !== item.id) {
        ensureDraft(item);
        setExpandedId(item.id);
      }
      return;
    }
    if (previewRes.preview?.action === "create") {
      const ok = await confirm.ask({
        title: "确认新建客户？",
        description: previewRes.preview.message,
        confirmLabel: "新建并通过",
        cancelLabel: "返回核对",
        destructive: false,
      });
      if (!ok) {
        setActingId(null);
        ensureDraft(item);
        setExpandedId(item.id);
        return;
      }
    } else if (previewRes.preview?.requiresConfirm) {
      setActingId(null);
      if (!(await overwriteConfirm.ask(previewRes.preview))) {
        return;
      }
      setActingId(item.id);
      setError(null);
      setPanelMessage(null);
    }
    const res = await approveSurveySubmission(item.id, approveOpts);
    setActingId(null);
    if (res.error) setError(res.error);
    else load();
  };

  const onReject = async (item: SurveySubmission) => {
    const note = (rejectNotes[item.id] || "").trim();
    if (!note) {
      setError("驳回请填写原因");
      return;
    }
    setActingId(item.id);
    setError(null);
    setPanelMessage(null);
    const res = await rejectSurveySubmission(item.id, note);
    setActingId(null);
    if (res.error) setError(res.error);
    else load();
  };

  const onUnapprove = async (item: SurveySubmission) => {
    if (
      !(await confirm.ask({
        title: "撤销通过？",
        description:
          "撤销后，这份答卷会回到待审核，答案恢复为管理员修改前的内容，并尝试把客户资料回滚到此次通过之前。此操作需要再次审核通过才会重新发布。",
        confirmLabel: "撤销",
        destructive: true,
      }))
    ) {
      return;
    }
    setActingId(item.id);
    setError(null);
    setPanelMessage(null);
    const res = await unapproveSurveySubmission(item.id);
    setActingId(null);
    if (res.error) {
      setError(res.error);
      if (expandedId !== item.id) {
        setExpandedId(item.id);
      }
      return;
    }
    setPanelMessage(res.message || "答卷已回到待审核");
    load();
  };

  return {
    user,
    tab,
    total,
    page,
    setPage: changePage,
    pageSize,
    changePageSize,
    setTab: changeTab,
    load,
    loading,
    error,
    expandedId,
    panelMessage,
    items,
    toggleExpand,
    actingId,
    onApprove,
    onUnapprove,
    rejectNotes,
    setRejectNotes,
    drafts,
    initDraft,
    setDrafts,
    onSave,
    onReject,
    confirm,
    overwriteConfirm,
  };
}
export type ReviewState = ReturnType<typeof useReview>;
