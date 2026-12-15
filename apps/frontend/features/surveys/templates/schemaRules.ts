import { type SurveyField, type SurveySchema } from "@/features/surveys/schema";

/** 客户（医院）身份字段：设备/检测项目/EQA 写回都依赖 hospital 实体 */
export function isHospitalIdentityField(field: {
  key?: string;
  label?: string;
  type?: string;
  target?: string;
  optionsSource?: SurveyField["optionsSource"];
}): boolean {
  const typ = (field.type || "").toLowerCase();
  if (typ === "eqa_block" || typ === "assay_block" || typ === "device_block" || typ === "repeat") {
    return false;
  }
  if (field.optionsSource === "hospitals") return true;
  const t = (field.target || "").trim();
  if (t === "hospital.name" || t === "hospital.archive.customerName") return true;
  const key = (field.key || "").toLowerCase();
  if (key === "name" || key === "hospitalname" || key === "customername") return true;
  const label = field.label || "";
  return label.includes("客户名称") || label.includes("医院名称");
}

export function schemaHasHospitalIdentity(fields: SurveyField[] | undefined): boolean {
  return (fields || []).some(isHospitalIdentityField);
}

export function schemaHasCustomerDependentBlocks(fields: SurveyField[] | undefined): boolean {
  return (fields || []).some((f) => {
    const t = (f.type || "").toLowerCase();
    return t === "eqa_block" || t === "assay_block" || t === "device_block";
  });
}

export const CUSTOMER_BLOCK_PREREQ_MSG =
  "设备列表 / 室间质评都属于客户（医院）属性。请先添加「医院名称」字段（绑定 hospital.name）标识客户，再插入这些特殊块。检测覆盖由设备列表推导，勿再单独插入检测项目块。";

export function slugifyKey(label: string): string {
  const ascii = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  if (ascii) return ascii;
  return `field_${Date.now().toString(36)}`;
}

/** Answer-bag key: derived from catalog code/target; admins never type this. */
export function deriveFieldKeyFromCatalog(field: { code: string; storageTarget: string }): string {
  const strip = (raw: string) =>
    raw
      .replace(/^hospital\.(attributes|metrics|archive)\./, "")
      .replace(/^hospital\./, "")
      .replace(/^eqa\.field\./, "")
      .replace(/^eqa\./, "")
      .replace(/[^a-zA-Z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
  for (const src of [field.code, field.storageTarget]) {
    const key = strip(src || "");
    if (key && /^[a-zA-Z_]/.test(key)) return key;
  }
  return `field_${Date.now().toString(36)}`;
}

export function ensureUniqueFieldKey(
  base: string,
  existingKeys: string[],
  excludeKey?: string | null,
): string {
  const taken = new Set(existingKeys.filter((k) => k !== excludeKey));
  let candidate = base;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${base}_${n++}`;
  }
  return candidate;
}

export function normalizeSchema(schema: SurveySchema | undefined): SurveySchema {
  const fields = schema?.fields || [];
  const fromFields: string[] = [];
  for (const f of fields) {
    const s = (f.section || "未分组").trim() || "未分组";
    if (!fromFields.includes(s)) fromFields.push(s);
  }
  const sections = (schema?.sections || []).map((s) => s.trim()).filter(Boolean);
  const ordered = [...sections];
  for (const s of fromFields) {
    if (!ordered.includes(s)) ordered.push(s);
  }
  return { fields, sections: ordered };
}

export function groupBySection(schema: SurveySchema): { section: string; fields: SurveyField[] }[] {
  const normalized = normalizeSchema(schema);
  return (normalized.sections || []).map((section) => ({
    section,
    fields: (normalized.fields || []).filter((f) => (f.section || "未分组").trim() === section),
  }));
}
