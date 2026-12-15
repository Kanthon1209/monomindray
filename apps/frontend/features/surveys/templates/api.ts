import { type SurveySchema, parseSchema } from "@/features/surveys/schema";
import { type Schema, request } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";
import { getAuthToken, readError } from "@/lib/auth";

export interface SurveyTemplate {
  id: string;
  code: string;
  title: string;
  description?: string;
  schema: SurveySchema;
  version: number;
  status: string;
}

export function mapTemplate(raw: Schema["SurveyTemplateInfo"]): SurveyTemplate {
  return {
    id: String(raw.id),
    code: raw.code,
    title: raw.title,
    description: raw.description || undefined,
    schema: parseSchema(raw.schema),
    version: raw.version ?? 1,
    status: raw.status,
  };
}

export async function listSurveyTemplates() {
  const { data, error } = await apiFetch("ListSurveyTemplates", {});
  if (error) return { error, items: [] as SurveyTemplate[] };
  return { items: (data?.items || []).map(mapTemplate) };
}

export async function createSurveyTemplate(
  payload: Omit<Schema["CreateSurveyTemplateRequest"], "schema"> & { schema?: SurveySchema },
) {
  const { data, error } = await apiFetch("CreateSurveyTemplate", { body: payload });
  if (error) return { error };
  return { template: mapTemplate(data!.template) };
}

export async function updateSurveyTemplate(
  id: string,
  payload: Omit<Schema["UpdateSurveyTemplateRequest"], "schema"> & { schema: SurveySchema },
) {
  const { data, error } = await apiFetch("UpdateSurveyTemplate", { path: { id }, body: payload });
  if (error) return { error };
  return { template: mapTemplate(data!.template) };
}

/** Soft-delete (archive). If active campaigns reference the template, returns needsForce. */
export async function deleteSurveyTemplate(id: string, force = false) {
  const token = getAuthToken();
  if (!token) return { error: "未登录", needsForce: false as const };
  try {
    const resp = await request("DeleteSurveyTemplate", {
      path: { id },
      query: { force: force ? "1" : undefined },
      token,
    });
    if (resp.status === 409) {
      return { error: await readError(resp), needsForce: true as const };
    }
    if (!resp.ok) {
      return { error: await readError(resp), needsForce: false as const };
    }
    const data = await resp.json();
    return { template: mapTemplate(data.template), needsForce: false as const };
  } catch {
    return { error: "网络错误，请检查服务是否启动", needsForce: false as const };
  }
}
