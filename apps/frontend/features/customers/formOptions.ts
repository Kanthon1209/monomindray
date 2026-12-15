import { filterOptions } from "@/lib/mock-data";

export type CustomersTab = "stages" | "manage";

export const levels = filterOptions.hospitalLevel
  .filter((x) => x.value !== "all")
  .map((x) => x.label);
export const hospitalTypes = filterOptions.hospitalType
  .filter((x) => x.value !== "all")
  .map((x) => x.label);
export const institutionTypes = ["第三方实验室", "疾控中心", "体检中心", "科研院所", "其他机构"];
export const categories = filterOptions.deviceCategory.filter((x) => x.value !== "all");

export type CustomerKind = "hospital" | "institution";

export function kindFromType(type: string): CustomerKind {
  return institutionTypes.includes(type) ? "institution" : "hospital";
}

export function kindLabel(kind: CustomerKind) {
  return kind === "institution" ? "机构" : "医院";
}

export const categoryLabel: Record<string, string> = {
  biochem: "生化",
  immuno: "免疫",
  hematology: "血液",
  coag: "凝血",
  urine: "尿沉渣",
};

export const emptyForm = {
  kind: "hospital" as CustomerKind,
  name: "",
  province: "",
  city: "",
  district: "",
  level: "三级甲等",
  type: "综合医院",
  status: "active",
  address: "",
  remark: "",
  customerStage: "",
  pendingIssues: "",
};

export function withKind(prev: typeof emptyForm, kind: CustomerKind): typeof emptyForm {
  if (kind === "institution") {
    return {
      ...prev,
      kind,
      type: institutionTypes.includes(prev.type) ? prev.type : institutionTypes[0],
      level: "不适用",
    };
  }
  return {
    ...prev,
    kind,
    type: hospitalTypes.includes(prev.type) ? prev.type : "综合医院",
    level: prev.level && prev.level !== "不适用" ? prev.level : "三级甲等",
  };
}

export const emptyDeviceForm = {
  brand: "迈瑞",
  category: "immuno",
  model: "",
  serialNo: "",
  status: "active",
};
