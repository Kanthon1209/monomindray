import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

export type AssayOwnership = "own" | "competitor";

export interface AssayProject {
  id: string;
  code?: string;
  name: string;
  parentCode?: string;
  kind?: "line" | "category" | "item" | string;
  sortOrder?: number;
  lineCategory?: string;
  company?: string;
  aliases: string[];
  ownership: AssayOwnership;
  status: string;
  usageCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export function mapAssayProject(raw: Schema["AssayProjectInfo"]): AssayProject {
  return {
    id: String(raw.id),
    code: raw.code || undefined,
    name: raw.name,
    parentCode: raw.parentCode || undefined,
    kind: raw.kind || undefined,
    sortOrder: raw.sortOrder ?? 0,
    lineCategory: raw.lineCategory || undefined,
    company: raw.company || undefined,
    aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
    ownership: raw.ownership === "own" ? "own" : "competitor",
    status: raw.status || "active",
    usageCount: raw.usageCount ?? 0,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export async function listAssayProjects(params?: {
  keyword?: string;
  company?: string;
  line?: string;
  status?: string;
  ownership?: string;
  kind?: string;
  page?: number;
  pageSize?: number;
}) {
  const { data, error } = await apiFetch("ListAssayProjects", {
    omitAll: true,
    query: {
      keyword: params?.keyword,
      company: params?.company,
      line: params?.line,
      status: params?.status,
      ownership: params?.ownership,
      kind: params?.kind,
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 100,
    },
  });
  if (error) {
    return { error, items: [] as AssayProject[], total: 0, companies: [] as string[] };
  }
  return {
    items: (data?.items || []).map(mapAssayProject),
    total: data?.total || 0,
    companies: data?.companies || [],
  };
}

export async function createAssayProject(payload: Schema["AssayProjectUpsertRequest"]) {
  const { data, error } = await apiFetch("CreateAssayProject", { body: payload });
  if (error) return { error };
  return { project: mapAssayProject(data!.project) };
}

export async function updateAssayProject(id: string, payload: Schema["AssayProjectUpsertRequest"]) {
  const { data, error } = await apiFetch("UpdateAssayProject", { path: { id }, body: payload });
  if (error) return { error };
  return { project: mapAssayProject(data!.project) };
}

export async function deleteAssayProject(id: string) {
  return apiFetch("DeleteAssayProject", { path: { id } });
}

export async function listAssayProjectOptions() {
  const { data, error } = await apiFetch("ListAssayProjectOptions", {});
  if (error) {
    return {
      error,
      items: [] as { id: string; name: string; company?: string; ownership: string }[],
    };
  }
  return {
    items: (data?.items || []).map((raw) => ({
      id: String(raw.id),
      name: String(raw.name || ""),
      company: raw.company || undefined,
      ownership: raw.ownership === "own" ? "own" : "competitor",
    })),
  };
}

export type AssayTreeNode = Schema["AssayTreeNode"];

export async function fetchAssayTree() {
  const { data, error } = await apiFetch("ListAssayTree", {});
  if (error) {
    return { error, items: [] as AssayTreeNode[] };
  }
  return { items: data?.items || [] };
}

export type HospitalAssayItem = Schema["HospitalAssayItem"];

export type HospitalAssayCategory = Schema["HospitalAssayCategory"];

export type HospitalAssayCompetitorDevice = Schema["HospitalAssayCompetitorDevice"];

export type HospitalAssayCompetitorCategory = Schema["HospitalAssayCompetitorCategory"];

export async function fetchHospitalAssays(hospitalId: string) {
  const { data, error } = await apiFetch("ListHospitalAssays", { path: { id: hospitalId } });
  if (error) {
    return {
      error,
      codes: [] as string[],
      names: [] as string[],
      categories: [] as HospitalAssayCategory[],
      competitors: [] as HospitalAssayCompetitorCategory[],
      mindrayLines: [] as string[],
    };
  }
  return {
    codes: data?.codes || [],
    names: data?.names || [],
    categories: data?.categories || [],
    competitors: data?.competitors || [],
    mindrayLines: (data?.mindrayLines || []) as string[],
  };
}

export async function replaceHospitalAssays(hospitalId: string, codes: string[], source?: string) {
  const { data, error } = await apiFetch("ReplaceHospitalAssays", {
    path: { id: hospitalId },
    body: { codes, source: source || "own" },
  });
  if (error) return { error, codes: [] as string[] };
  return { codes: data?.codes || [] };
}
