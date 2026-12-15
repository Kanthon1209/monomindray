import { type SurveySchema, parseSchema } from "@/features/surveys/schema";
import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

export interface SurveySubmission {
  id: string;
  assignmentId: string;
  campaignTitle?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  collectorName?: string;
  hospitalId?: string;
  /** Bound hospital display name from assignment/hospital master. */
  hospitalName?: string;
  answers: Record<string, any>;
  /** Template schema snapshot when API provides it (for review labels). */
  schema?: SurveySchema;
  status: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export function mapSubmission(raw: Schema["SurveySubmissionInfo"]): SurveySubmission {
  return {
    id: String(raw.id),
    assignmentId: String(raw.assignmentId),
    campaignTitle: raw.campaignTitle || undefined,
    assigneeName: raw.assigneeName || undefined,
    assigneeEmail: raw.assigneeEmail || undefined,
    collectorName: raw.collectorName || undefined,
    hospitalId: raw.hospitalId != null ? String(raw.hospitalId) : undefined,
    hospitalName: raw.hospitalName || undefined,
    answers: raw.answers || {},
    schema: raw.schema ? parseSchema(raw.schema) : undefined,
    status: raw.status,
    submittedAt: raw.submittedAt || undefined,
    reviewedAt: raw.reviewedAt || undefined,
    reviewNote: raw.reviewNote || undefined,
  };
}

export async function listSurveySubmissions(params?: {
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListSurveySubmissions", {
    omitAll: true,
    query: {
      status: params?.status ?? "submitted",
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 100,
    },
  });
  if (error) return { error, items: [] as SurveySubmission[], total: 0 };
  return {
    items: (data?.items || []).map(mapSubmission),
    total: data?.total || 0,
  };
}

export async function updateSurveySubmissionAnswers(
  id: string,
  payload: Schema["SaveSurveyAnswersRequest"],
) {
  const { data, error } = await apiFetch("UpdateSurveySubmissionAnswers", {
    path: { id },
    body: payload,
  });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export type ApprovePreviewChange = Schema["ApprovePreviewChange"];

export type ApproveSurveyPreview = Schema["ApproveSurveyPreviewResponse"];

export async function previewApproveSurveySubmission(
  id: string,
  opts?: Schema["ReviewSurveySubmissionRequest"],
) {
  const body: Schema["ReviewSurveySubmissionRequest"] = { note: opts?.note || "" };
  if (opts?.answers) body.answers = opts.answers;
  if (opts?.hospitalId != null) body.hospitalId = opts.hospitalId;
  const { data, error } = await apiFetch("PreviewApproveSurveySubmission", { path: { id }, body });
  if (error) return { error };
  return {
    preview: {
      action: data?.action || "",
      requiresConfirm: !!data?.requiresConfirm,
      message: data?.message || "",
      hospital: data?.hospital || { name: "" },
      changes: Array.isArray(data?.changes) ? data!.changes : [],
    } satisfies ApproveSurveyPreview,
  };
}

export async function approveSurveySubmission(
  id: string,
  opts?: Schema["ReviewSurveySubmissionRequest"],
) {
  const body: Schema["ReviewSurveySubmissionRequest"] = { note: opts?.note || "" };
  if (opts?.answers) body.answers = opts.answers;
  if (opts?.hospitalId != null) body.hospitalId = opts.hospitalId;
  const { data, error } = await apiFetch("ApproveSurveySubmission", { path: { id }, body });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function rejectSurveySubmission(id: string, note: string) {
  const { data, error } = await apiFetch("RejectSurveySubmission", {
    path: { id },
    body: { note },
  });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function unapproveSurveySubmission(id: string) {
  const { data, error } = await apiFetch("UnapproveSurveySubmission", { path: { id } });
  if (error) return { error };
  return {
    submission: data?.submission ? mapSubmission(data.submission) : undefined,
    publishRollback: data?.publishRollback || "",
    message: data?.message || "",
  };
}
