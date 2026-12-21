import { type SurveySchema, parseSchema } from "@/features/surveys/schema";
import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";
import { mapSubmission } from "@/features/surveys/review/api";

export interface SurveyAssignment {
  id: string;
  campaignId: string;
  campaignTitle?: string;
  campaignStatus?: string;
  distributionMode?: string;
  dueAt?: string;
  status: string;
  hospitalId?: string;
  hospitalName?: string;
  /** True when assignment does not pin a hospital (collector picks via typeahead). */
  hospitalOpen?: boolean;
  templateId: string;
  templateCode?: string;
  templateTitle?: string;
  schema?: SurveySchema;
  submissionId?: string;
  submissionStatus?: string;
  answers?: Record<string, any>;
  lockedKeys?: string[];
  reviewNote?: string;
}

export function mapAssignment(raw: Schema["SurveyAssignmentInfo"]): SurveyAssignment {
  const hospitalId = raw.hospitalId != null ? String(raw.hospitalId) : undefined;
  const hospitalOpen =
    raw.hospitalOpen === true || hospitalId == null || hospitalId === "" || hospitalId === "0";
  return {
    id: String(raw.id),
    campaignId: String(raw.campaignId),
    campaignTitle: raw.campaignTitle || undefined,
    campaignStatus: raw.campaignStatus || undefined,
    distributionMode: raw.distributionMode,
    dueAt: raw.dueAt || undefined,
    status: raw.status,
    hospitalId,
    hospitalName: raw.hospitalName || undefined,
    hospitalOpen,
    templateId: String(raw.templateId),
    templateCode: raw.templateCode || undefined,
    templateTitle: raw.templateTitle || undefined,
    schema: parseSchema(raw.schema),
    submissionId: raw.submissionId != null ? String(raw.submissionId) : undefined,
    submissionStatus: raw.submissionStatus || undefined,
    answers: raw.answers || {},
    lockedKeys: Array.isArray(raw.lockedKeys) ? raw.lockedKeys : undefined,
    reviewNote: raw.reviewNote || undefined,
  };
}

export async function listMySurveyAssignments(params?: { status?: string }) {
  const items: SurveyAssignment[] = [];
  let page = 1;
  while (true) {
    const { data, error } = await apiFetch("ListMySurveyAssignments", {
      omitAll: true,
      query: { status: params?.status, page, pageSize: 100 },
    });
    if (error) return { error, items: [] as SurveyAssignment[], total: 0 };
    if (!data?.items?.length) break;
    items.push(...data.items.map(mapAssignment));
    if (items.length >= data.total) break;
    page++;
  }
  return { items, total: items.length };
}

export async function getMySurveyAssignment(id: string) {
  const { data, error } = await apiFetch("GetMySurveyAssignment", { path: { id } });
  if (error) return { error };
  return { assignment: mapAssignment(data!.assignment) };
}

export async function saveSurveyDraft(id: string, payload: Schema["SaveSurveyAnswersRequest"]) {
  const { data, error } = await apiFetch("SaveSurveyDraft", { path: { id }, body: payload });
  if (error) return { error };
  return { submission: mapSubmission(data!.submission) };
}

export async function submitSurveyAssignment(
  id: string,
  payload: Schema["SaveSurveyAnswersRequest"],
) {
  const { data, error } = await apiFetch("SubmitSurveyAssignment", { path: { id }, body: payload });
  if (error) return { error };
  return {
    submission: mapSubmission(data!.submission),
    nextAssignmentId: data?.nextAssignmentId != null ? String(data.nextAssignmentId) : undefined,
  };
}

export async function deleteMySurveySubmission(id: string) {
  return apiFetch("DeleteMySurveySubmission", { path: { id } });
}
