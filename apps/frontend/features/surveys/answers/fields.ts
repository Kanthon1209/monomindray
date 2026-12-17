import { type SurveyField } from "@/features/surveys/schema";

export const HOSPITAL_LEVEL_OPTIONS = [
  "三级甲等",
  "三级乙等",
  "二级甲等",
  "二级乙等",
  "一级",
  "未定级",
];
export const TYPE_OPTIONS = ["综合医院", "专科医院", "中医医院", "妇幼保健院"];

export function isHospitalNameField(field: SurveyField): boolean {
  if (field.optionsSource === "hospitals") return true;
  const t = (field.target || "").trim();
  if (t === "hospital.name" || t === "hospital.archive.customerName") return true;
  const key = (field.key || "").toLowerCase();
  if (["name", "hospitalname", "customername", "hospital_name", "customer_name"].includes(key)) return true;
  const label = field.label || "";
  return label.includes("客户名称") || label.includes("医院名称");
}

/** Options come from template/catalog; only hospital.level keeps a UI fallback. */
export function hospitalLevelPresets(field: SurveyField): string[] | null {
  if (Array.isArray(field.options) && field.options.length) return field.options;
  const t = (field.target || "").trim();
  const key = field.key || "";
  if (key === "level" || t === "hospital.level") {
    return HOSPITAL_LEVEL_OPTIONS;
  }
  return null;
}

export function isHospitalTypeField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  return field.key === "type" || t === "hospital.type" || (field.label || "").includes("医院类型");
}

export function isProvinceField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  const key = (field.key || "").toLowerCase();
  const label = field.label || "";
  return (
    key === "province" || t === "hospital.province" || label === "省份" || label.includes("省份")
  );
}

export function isCityField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  const key = (field.key || "").toLowerCase();
  const label = field.label || "";
  return (
    key === "city" ||
    t === "hospital.city" ||
    label === "城市" ||
    (label.includes("城市") && !label.includes("区"))
  );
}

export function isDistrictField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  const key = (field.key || "").toLowerCase();
  const label = field.label || "";
  return (
    key === "district" || t === "hospital.district" || label === "区县" || label.includes("区县")
  );
}

export function isRegionField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  const key = (field.key || "").toLowerCase();
  const label = field.label || "";
  return (
    key === "region" ||
    t === "hospital.region" ||
    t === "hospital.archive.region" ||
    label === "区域" ||
    label === "大区"
  );
}

export function isMspOrderNoField(field: SurveyField): boolean {
  const t = (field.target || "").trim();
  const key = (field.key || "").toLowerCase();
  const label = field.label || "";
  return (
    t === "hospital.archive.mspOrderNo" ||
    key === "msporderno" ||
    key === "msp_order_no" ||
    label === "MSP工单号" ||
    label.includes("MSP工单") ||
    label.includes("工单号")
  );
}

export function asStringArray(value: any): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return String(value || "")
    .split(/[/、,，;；|+]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function groupBySection(fields: SurveyField[], sectionOrder?: string[] | null) {
  const map = new Map<string, SurveyField[]>();
  for (const f of fields) {
    if (f.type === "repeat") continue;
    const section = (f.section || "其他").trim() || "其他";
    if (!map.has(section)) map.set(section, []);
    map.get(section)!.push(f);
  }
  const ordered: [string, SurveyField[]][] = [];
  const seen = new Set<string>();
  for (const name of sectionOrder || []) {
    const key = (name || "").trim();
    if (!key || seen.has(key) || !map.has(key)) continue;
    ordered.push([key, map.get(key)!]);
    seen.add(key);
  }
  for (const [key, list] of map.entries()) {
    if (seen.has(key)) continue;
    ordered.push([key, list]);
  }
  return ordered;
}
