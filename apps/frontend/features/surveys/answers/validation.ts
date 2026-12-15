import { type SurveyField } from "@/features/surveys/schema";
import { normalizeEqaBlockAnswer } from "@/features/eqa/ParticipationField";
import { normalizeAssayBlockAnswer } from "@/features/assays/AssayTreeField";
import { normalizeDeviceBlockAnswer, validateDeviceBlockRequired } from "@/features/devices/deviceBlock";
import {
  isHospitalNameField,
  isProvinceField,
  isCityField,
  isDistrictField,
} from "@/features/surveys/answers/fields";
import {
  type ChinaPcaData,
  isCatalogProvince,
  isCatalogCity,
  loadChinaPca,
  isCatalogDistrict,
} from "@/lib/china-regions";
import { parseTypedDate } from "@/components/ui/date-mask-input";

export function emptyDevice(fields: SurveyField[]): Record<string, any> {
  const row: Record<string, any> = {};
  for (const f of fields) {
    if (f.type === "string_array") row[f.key] = [];
    else row[f.key] = "";
  }
  return row;
}

export function normalizeSurveyFormAnswers(
  schemaFields: SurveyField[],
  raw: Record<string, any> | undefined,
  hospitalName?: string,
): Record<string, any> {
  const next = { ...(raw || {}) };
  const hasDevicesRepeat = schemaFields.some((f) => f.type === "repeat" && f.key === "devices");
  if (hasDevicesRepeat && !Array.isArray(next.devices)) next.devices = [];
  for (const f of schemaFields) {
    if (f.type === "eqa_block" && (next[f.key] == null || typeof next[f.key] !== "object")) {
      next[f.key] = normalizeEqaBlockAnswer(undefined);
    }
    if (f.type === "assay_block" && (next[f.key] == null || typeof next[f.key] !== "object")) {
      next[f.key] = normalizeAssayBlockAnswer(undefined);
    }
    if (f.type === "device_block" && (next[f.key] == null || typeof next[f.key] !== "object")) {
      next[f.key] = normalizeDeviceBlockAnswer(undefined);
    }
  }
  if (hospitalName) {
    for (const f of schemaFields) {
      if (f.type === "repeat") continue;
      if (isHospitalNameField(f) && (next[f.key] == null || next[f.key] === "")) {
        next[f.key] = hospitalName;
      }
    }
  }
  return next;
}

export async function validateSurveyAnswersClient(opts: {
  fields: SurveyField[];
  answers: Record<string, any>;
  hospitalBound?: boolean;
  hospitalOpen?: boolean;
  linkedHospitalId?: number;
  pca?: ChinaPcaData | null;
}): Promise<string | null> {
  const { fields, answers, hospitalBound = false, hospitalOpen = false, linkedHospitalId } = opts;
  const hospitalNameFields = fields.filter(isHospitalNameField);
  const typedHospitalName = hospitalNameFields
    .map((f) => String(answers[f.key] ?? "").trim())
    .find((v) => v.length > 0);
  if (
    (hospitalOpen || !hospitalBound) &&
    !typedHospitalName &&
    (!linkedHospitalId || linkedHospitalId <= 0)
  ) {
    return "请填写客户/医院名称后再提交";
  }

  const provinceFieldKey = fields.find(isProvinceField)?.key;
  const cityFieldKey = fields.find(isCityField)?.key;
  const districtFieldKey = fields.find(isDistrictField)?.key;
  const prov = provinceFieldKey ? String(answers[provinceFieldKey] || "").trim() : "";
  const city = cityFieldKey ? String(answers[cityFieldKey] || "").trim() : "";
  const district = districtFieldKey ? String(answers[districtFieldKey] || "").trim() : "";
  if (provinceFieldKey && prov && !isCatalogProvince(prov)) {
    return "省份必须从系统预置列表中选择，当前值不在目录中";
  }
  if (cityFieldKey && city) {
    if (!prov || !isCatalogCity(prov, city)) {
      return "城市必须属于所选省份，且从系统预置列表中选择";
    }
  }
  if (districtFieldKey && district) {
    let pcaData = opts.pca;
    if (!pcaData) {
      try {
        pcaData = await loadChinaPca();
      } catch {
        return "区县目录加载失败，请稍后重试";
      }
    }
    if (!prov || !city || !isCatalogDistrict(prov, city, district, pcaData)) {
      return "区县必须属于所选城市，且从系统预置列表中选择";
    }
  }

  for (const f of fields) {
    if ((f.type || "").toLowerCase() === "date") {
      const raw = String(answers[f.key] ?? "").trim();
      if (!raw) continue;
      const iso = parseTypedDate(raw);
      const fieldLabel = f.label || "日期";
      if (iso == null) {
        return `请输入完整有效的${fieldLabel}（YYYY/MM/DD）`;
      }
      if (iso !== raw) answers[f.key] = iso;
      continue;
    }
    if ((f.type || "").toLowerCase() !== "device_block") continue;
    const msg = validateDeviceBlockRequired(answers[f.key], f.subFieldRequired);
    if (msg) return msg;
  }
  return null;
}
