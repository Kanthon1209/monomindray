"use client";

import { type Schema } from "@/lib/api";
import { apiFetch } from "@/lib/authorized-api";

export type EqaFieldNode = Schema["EqaFieldNode"];
export type EqaFieldUpsert = Schema["EqaFieldUpsertRequest"];
export type EqaParticipationItem = Schema["EqaParticipationItemInfo"];
export type EqaParticipation = Schema["EqaParticipationInfo"];
export type EqaDashboard = Schema["EqaDashboardResponse"];

export async function fetchEqaFields() {
  return apiFetch("ListEqaFields", {});
}

export async function createEqaField(body: EqaFieldUpsert) {
  return apiFetch("CreateEqaField", { body });
}

export async function updateEqaField(code: string, body: EqaFieldUpsert) {
  return apiFetch("UpdateEqaField", { path: { code }, body });
}

export async function deleteEqaField(code: string) {
  return apiFetch("DeleteEqaField", { path: { code } });
}

export async function fetchEqaDashboard(year?: number) {
  return apiFetch("EqaDashboard", { query: { year: year || undefined } });
}

export async function fetchEqaParticipations(params?: {
  year?: number;
  scope?: string;
  hospitalId?: number | string;
  fieldCode?: string;
  page?: number;
  pageSize?: number;
}) {
  return apiFetch("ListEqaParticipations", {
    query: {
      year: params?.year || undefined,
      scope: params?.scope,
      hospitalId: params?.hospitalId || undefined,
      fieldCode: params?.fieldCode,
      page: params?.page || 1,
      pageSize: params?.pageSize || 50,
    },
  });
}

export async function fetchEqaParticipation(id: number | string) {
  return apiFetch("GetEqaParticipation", { path: { id } });
}

/** Group checked EQA subjects under field_registry parents (国家/省级). */
export function groupEqaItemsByParent(
  items: EqaParticipationItem[] | undefined,
  fields: EqaFieldNode[],
): { parentCode: string; parentName: string; items: EqaParticipationItem[] }[] {
  const parentOf = new Map<string, { code: string; name: string }>();
  const walk = (nodes: EqaFieldNode[], parent?: EqaFieldNode) => {
    for (const n of nodes || []) {
      if (parent) parentOf.set(n.code, { code: parent.code, name: parent.name });
      if (n.children?.length) walk(n.children, n);
    }
  };
  walk(fields || []);
  const checked = (items || []).filter((it) => it.value);
  const order: string[] = [];
  const buckets = new Map<
    string,
    { parentCode: string; parentName: string; items: EqaParticipationItem[] }
  >();
  for (const it of checked) {
    const p = parentOf.get(it.fieldCode);
    const key = p?.code || "_";
    if (!buckets.has(key)) {
      order.push(key);
      buckets.set(key, {
        parentCode: key,
        parentName: p?.name || "参评科目",
        items: [],
      });
    }
    buckets.get(key)!.items.push(it);
  }
  return order.map((k) => buckets.get(k)!);
}

export async function createEqaParticipation(body: Schema["CreateEqaParticipationRequest"]) {
  return apiFetch("CreateEqaParticipation", { body });
}

export async function updateEqaParticipation(
  id: number,
  body: Schema["UpdateEqaParticipationRequest"],
) {
  return apiFetch("UpdateEqaParticipation", { path: { id }, body });
}

export async function deleteEqaParticipation(id: number) {
  return apiFetch("DeleteEqaParticipation", { path: { id } });
}

export async function ensureEqaSurveyTemplate() {
  return apiFetch("EnsureEqaSurveyTemplate", {});
}

/** Derive display label from national/provincial presence for a year. */
export function deriveEqaLabel(hasNational: boolean, hasProvincial: boolean): string {
  return deriveEqaTags(hasNational, hasProvincial).join("+");
}

/** Separate EQA tags for UI (never combine into one badge). */
export function deriveEqaTags(hasNational: boolean, hasProvincial: boolean): string[] {
  const tags: string[] = [];
  if (hasNational) tags.push("EQA（国）");
  if (hasProvincial) tags.push("EQA（省、市）");
  return tags;
}

export function scopeLabel(scope?: string) {
  if (scope === "national") return "国家";
  if (scope === "provincial") return "省级";
  return scope || "-";
}
