import { type SurveyField } from "@/features/surveys/schema";
import { ARCHIVE_FIELD_DEFS, HOSPITAL_COLUMNS } from "@/lib/hospital-archive";
import { type CollectableField } from "@/features/surveys/catalog";
import { deriveFieldKeyFromCatalog } from "@/features/surveys/templates/schemaRules";

/** 关联实体：必须映射可采集字段目录中的条目 */
export type MapEntity = "hospital" | "assay" | "eqa" | "device";

export type FieldDraft = {
  key: string;
  label: string;
  section: string;
  required: boolean;
  type: string;
  mapEntity: MapEntity;
  /** catalog storageTarget, or legacy attribute selector value */
  attribute: string;
  /** explicit catalog storage target when bound from API */
  catalogTarget: string;
  defaultValue: string;
  locked: boolean;
  options: string[];
  optionsSource?: SurveyField["optionsSource"];
};

export const emptyFieldDraft = (section: string): FieldDraft => ({
  key: "",
  label: "",
  section,
  required: false,
  type: "text",
  mapEntity: "hospital",
  attribute: "hospital.name",
  catalogTarget: "hospital.name",
  defaultValue: "",
  locked: false,
  options: [],
  optionsSource: "hospitals",
});

export function fieldTypeFromArchive(
  valueType: (typeof ARCHIVE_FIELD_DEFS)[number]["valueType"],
): string {
  if (valueType === "number") return "number";
  if (valueType === "string_array") return "string_array";
  if (valueType === "competitor_list") return "competitor_list";
  return "text";
}

/** 数值类医院指标（其余 metrics 按文本） */
export const NUMERIC_METRIC_CODES = new Set([
  "sample_volume_own",
  "sample_volume_total",
  "hospital_annual_revenue",
  "iot_stock",
  "iot_forecast",
  "iot_increment",
  "iot_growth_rate",
  "reagent_revenue",
  "reagent_revenue_target",
]);

export const DATE_ARCHIVE_KEYS = new Set(["installedAt", "enabledAt"]);

/**
 * 字段类型一律由目录 / 映射决定，模板编辑器不可手改。
 */
export function resolveFieldTypeFromMapping(draft: FieldDraft): string {
  if (draft.type) return draft.type;
  if (draft.mapEntity === "assay") return "assay_block";
  if (draft.mapEntity === "device") return "device_block";
  if (draft.mapEntity === "eqa") return "boolean";
  const attr = (draft.attribute || "").trim();
  if (attr.startsWith("hospital.attributes.customer_level") || attr.endsWith("customer_level")) {
    return "enum";
  }
  if (attr.startsWith("hospital.attributes.customer_stage") || attr.endsWith("customer_stage")) {
    return "enum";
  }
  // usage_location is a device attr (device_block), not hospital.attributes
  if (attr.startsWith("archive.")) {
    const key = attr.slice("archive.".length).trim();
    if (DATE_ARCHIVE_KEYS.has(key)) return "date";
    const def = ARCHIVE_FIELD_DEFS.find((d) => d.key === key);
    if (def?.valueType) return fieldTypeFromArchive(def.valueType);
    return "text";
  }
  if (attr.startsWith("metrics.") || attr.includes(".metrics.")) {
    const code = attr.includes(".") ? attr.split(".").pop()! : attr;
    return NUMERIC_METRIC_CODES.has(code) ? "number" : "text";
  }
  if (
    attr === "level" ||
    attr === "type" ||
    attr === "status" ||
    attr.endsWith(".level") ||
    attr.endsWith(".type") ||
    attr.endsWith(".status")
  ) {
    return "enum";
  }
  return "text";
}

export function resolveOptionsSource(draft: FieldDraft): SurveyField["optionsSource"] | undefined {
  if (draft.optionsSource) return draft.optionsSource;
  const t = (draft.catalogTarget || draft.attribute || "").trim();
  if (t === "hospital.name" || (t.endsWith(".name") && t.includes("hospital"))) return "hospitals";
  return undefined;
}

export function resolveEnumOptions(
  options: string[] | undefined,
  target: string | undefined,
  catalogByTarget: Map<string, CollectableField>,
): string[] {
  if (options?.length) return options.map(String);
  const t = (target || "").trim();
  if (!t) return [];
  const cat = catalogByTarget.get(t);
  if (cat?.enumValues?.length) return cat.enumValues.map(String);
  return [];
}

export function formatEnumOptions(values: string[]): string {
  return values.join(" / ");
}

export function typeLabel(type: string): string {
  switch (type) {
    case "text":
      return "文本";
    case "number":
      return "数字";
    case "date":
      return "日期";
    case "boolean":
      return "是/否";
    case "enum":
      return "单选";
    case "string_array":
      return "多选数组";
    case "competitor_list":
      return "竞品列表";
    case "multi_enum":
    case "multi_select":
      return "多选";
    case "eqa_block":
      return "EQA 复合块";
    case "assay_block":
      return "检测项目树";
    case "device_block":
      return "设备列表块";
    default:
      return type || "文本";
  }
}

export function draftFromField(field: SurveyField): FieldDraft {
  const target = (field.target || "").trim();
  const base = emptyFieldDraft(field.section || "未分组");
  base.key = field.key;
  base.label = field.label;
  base.required = !!field.required;
  base.defaultValue = field.default || "";
  base.locked = !!field.locked;
  base.type = field.type || "text";
  base.options = field.options || [];
  base.optionsSource = field.optionsSource;
  base.catalogTarget = target;
  base.attribute = target || "hospital.name";

  if (target.startsWith("eqa.")) {
    base.mapEntity = "eqa";
    return base;
  }
  if (field.type === "assay_block" || target === "assay.block" || target.startsWith("assay.")) {
    base.mapEntity = "assay";
    base.attribute = target || "assay.block";
    base.catalogTarget = base.attribute;
    base.type = "assay_block";
    base.optionsSource = undefined;
    return base;
  }
  if (field.type === "device_block" || target === "device.block" || target.startsWith("device.")) {
    base.mapEntity = "device";
    base.attribute = target || "device.block";
    base.catalogTarget = base.attribute;
    base.type = "device_block";
    base.optionsSource = undefined;
    return base;
  }
  base.mapEntity = "hospital";
  if (!target) {
    base.attribute = "hospital.name";
    base.catalogTarget = "hospital.name";
    base.type = "text";
    base.optionsSource = "hospitals";
  }
  return base;
}

export function resolveTarget(draft: FieldDraft): string | undefined {
  const catalog = (draft.catalogTarget || "").trim();
  if (catalog) return catalog;
  if (draft.mapEntity === "assay") {
    return (draft.catalogTarget || draft.attribute || "assay.block").trim() || "assay.block";
  }
  if (draft.mapEntity === "device") {
    return (draft.catalogTarget || draft.attribute || "device.block").trim() || "device.block";
  }
  const attr = (draft.attribute || "").trim();
  if (!attr) return undefined;
  if (attr.startsWith("hospital.") || attr.startsWith("eqa.")) return attr;
  if (attr.startsWith("archive.")) return `hospital.${attr}`;
  if (attr.startsWith("attributes.")) return `hospital.${attr}`;
  if (attr.startsWith("metrics.")) return `hospital.${attr}`;
  const col = HOSPITAL_COLUMNS.find((c) => c.column === attr);
  if (col) return col.target;
  return `hospital.${attr}`;
}

export function applyCatalogField(
  draft: FieldDraft,
  field: CollectableField,
  mode: "create" | "edit",
): FieldDraft {
  const domain = field.domain as MapEntity;
  const mapEntity: MapEntity =
    domain === "eqa"
      ? "eqa"
      : domain === "assay" || field.valueType === "assay_block"
        ? "assay"
        : domain === "device" || field.valueType === "device_block"
          ? "device"
          : "hospital";
  const next: FieldDraft = {
    ...draft,
    mapEntity,
    attribute: field.storageTarget,
    catalogTarget: field.storageTarget,
    type: field.valueType || "text",
    options: field.enumValues || [],
    optionsSource: (field.optionsSource as SurveyField["optionsSource"]) || undefined,
  };
  if (mode === "create") {
    // Always derive from catalog so admins never hand-edit keys
    next.key = deriveFieldKeyFromCatalog(field);
    if (!next.label) next.label = field.label;
    if (!next.section || next.section === "未分组") {
      next.section = field.section || next.section || "未分组";
    }
  }
  // edit mode: keep existing key for answer-bag backward compatibility
  return next;
}
