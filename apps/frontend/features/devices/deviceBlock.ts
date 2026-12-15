import { type AssayTreeNode } from "@/features/assays/api";
import { parseTypedDate } from "@/components/ui/date-mask-input";

export type DeviceBlockRow = {
  brand: string;
  model: string;
  serialNo?: string;
  installedAt?: string;
  enabledAt?: string;
  usageLocation?: string;
  assayLineCode: string;
  itemCodes: string[];
  serviceEvaluation?: string;
  reagentBrand?: string;
  monthlySampleVolume?: string;
  deptHead?: string;
  channelCsa?: string;
  remark?: string;
};

export type DeviceBlockAnswer = {
  devices: DeviceBlockRow[];
};

export const SEED_BRANDS = [
  "迈瑞",
  "罗氏",
  "雅培",
  "西门子",
  "贝克曼",
  "Ortho",
  "希森美康",
  "积水",
];

export function normalizeDeviceBlockAnswer(value: any): DeviceBlockAnswer {
  if (value && typeof value === "object" && Array.isArray(value.devices)) {
    return {
      devices: value.devices.map(normalizeRow).filter(Boolean) as DeviceBlockRow[],
    };
  }
  if (Array.isArray(value)) {
    return {
      devices: value.map(normalizeRow).filter(Boolean) as DeviceBlockRow[],
    };
  }
  return { devices: [] };
}

export function normalizeRow(raw: any): DeviceBlockRow | null {
  if (!raw || typeof raw !== "object") return null;
  const itemCodes = Array.isArray(raw.itemCodes)
    ? raw.itemCodes
        .map(String)
        .map((s: string) => s.trim())
        .filter(Boolean)
    : Array.isArray(raw.codes)
      ? raw.codes
          .map(String)
          .map((s: string) => s.trim())
          .filter(Boolean)
      : [];
  // Keep explicit empty brand while typing; only default when field is absent (legacy / new).
  // Empty → 迈瑞 is applied on API create/submit, not on every keystroke.
  const hasBrandKey = raw.brand != null || raw.company != null;
  const brand = hasBrandKey ? String(raw.brand ?? raw.company ?? "").trim() : "迈瑞";
  return {
    brand,
    model: String(raw.model || "").trim(),
    serialNo: String(raw.serialNo || raw.serial_no || "").trim() || undefined,
    installedAt: String(raw.installedAt || raw.installed_at || "").trim() || undefined,
    enabledAt: String(raw.enabledAt || raw.enabled_at || "").trim() || undefined,
    usageLocation: String(raw.usageLocation || raw.usage_location || "").trim() || undefined,
    assayLineCode: String(raw.assayLineCode || raw.lineCode || "").trim(),
    itemCodes,
    serviceEvaluation:
      String(raw.serviceEvaluation || raw.service_evaluation || "").trim() || undefined,
    reagentBrand: String(raw.reagentBrand || raw.reagent_brand || "").trim() || undefined,
    monthlySampleVolume:
      String(raw.monthlySampleVolume || raw.monthly_sample_volume || "").trim() || undefined,
    deptHead: String(raw.deptHead || raw.dept_head || "").trim() || undefined,
    channelCsa: String(raw.channelCsa || raw.channel_csa || "").trim() || undefined,
    remark: String(raw.remark || "").trim() || undefined,
  };
}

export function emptyRow(): DeviceBlockRow {
  return {
    brand: "迈瑞",
    model: "",
    serialNo: "",
    installedAt: "",
    enabledAt: "",
    usageLocation: "",
    assayLineCode: "",
    itemCodes: [],
    serviceEvaluation: "",
    reagentBrand: "",
    monthlySampleVolume: "",
    deptHead: "",
    channelCsa: "",
  };
}

export function rowHasBasicInfo(row: DeviceBlockRow): boolean {
  return Boolean(
    (row.model || "").trim() ||
      (row.serialNo || "").trim() ||
      (row.assayLineCode || "").trim() ||
      (row.usageLocation || "").trim() ||
      (row.reagentBrand || "").trim() ||
      (row.deptHead || "").trim() ||
      (row.channelCsa || "").trim() ||
      (row.monthlySampleVolume || "").trim() ||
      (row.serviceEvaluation || "").trim() ||
      (row.itemCodes && row.itemCodes.length > 0),
  );
}

export function deviceSummaryLine(row: DeviceBlockRow, lines: AssayTreeNode[]): string {
  const brand = (row.brand || "迈瑞").trim() || "迈瑞";
  const model = (row.model || "").trim() || "未填机型";
  const line = lines.find((n) => n.code === row.assayLineCode);
  const lineName = line?.name?.replace(/项目$/u, "") || "";
  const sn = (row.serialNo || "").trim();
  const parts = [`${brand} ${model}`];
  if (sn) parts.push(`SN ${sn}`);
  if (lineName) parts.push(lineName);
  if ((row.usageLocation || "").trim()) parts.push(row.usageLocation!.trim());
  return parts.join(" · ");
}

export function leafItemsUnderLine(tree: AssayTreeNode[], lineCode: string): AssayTreeNode[] {
  const line = tree.find((n) => n.code === lineCode && n.kind === "line");
  if (!line) return [];
  const out: AssayTreeNode[] = [];
  const walk = (nodes: AssayTreeNode[]) => {
    for (const n of nodes) {
      if (n.kind === "item") out.push(n);
      if (n.children?.length) walk(n.children);
    }
  };
  walk(line.children || []);
  return out;
}

export function categoriesUnderLine(tree: AssayTreeNode[], lineCode: string): AssayTreeNode[] {
  const line = tree.find((n) => n.code === lineCode && n.kind === "line");
  return (line?.children || []).filter((c) => c.kind === "category");
}

/** Canonical short keys for device_block sub-fields (fill UI order). */
export const DEFAULT_DEVICE_SUB_FIELD_ORDER = [
  "brand",
  "model",
  "serialNo",
  "installedAt",
  "enabledAt",
  "usageLocation",
  "assayLineCode",
  "itemCodes",
  "reagentBrand",
  "monthlySampleVolume",
  "deptHead",
  "channelCsa",
  "serviceEvaluation",
] as const;

export type DeviceSubFieldKey = (typeof DEFAULT_DEVICE_SUB_FIELD_ORDER)[number];

/** Accept either short keys (`brand`) or template keys (`devices[].brand`). */
export function normalizeDeviceSubFieldOrder(order?: string[] | null): DeviceSubFieldKey[] {
  const allowed = new Set<string>(DEFAULT_DEVICE_SUB_FIELD_ORDER);
  const seen = new Set<string>();
  const out: DeviceSubFieldKey[] = [];
  for (const raw of order || []) {
    const k = String(raw || "")
      .trim()
      .replace(/^devices\[\]\./, "");
    if (!k || !allowed.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(k as DeviceSubFieldKey);
  }
  for (const k of DEFAULT_DEVICE_SUB_FIELD_ORDER) {
    if (!seen.has(k)) out.push(k);
  }
  return out;
}

/** Default required sub-fields when template has not set subFieldRequired yet. */
export const DEFAULT_DEVICE_SUB_FIELD_REQUIRED: DeviceSubFieldKey[] = [
  "model",
  "serialNo",
  "installedAt",
  "enabledAt",
];

export const DEVICE_SUB_FIELD_LABELS: Record<DeviceSubFieldKey, string> = {
  brand: "所属公司",
  model: "机型",
  serialNo: "序列号",
  installedAt: "安装日期",
  enabledAt: "到期时间",
  usageLocation: "使用位置",
  assayLineCode: "所属检测线",
  itemCodes: "检测细项覆盖",
  reagentBrand: "试剂品牌",
  monthlySampleVolume: "月样本量",
  deptHead: "科室负责人",
  channelCsa: "渠道CSA",
  serviceEvaluation: "客户服务评价",
};

/** Accept short or `devices[].*` keys. `undefined`/`null` → defaults; `[]` → none. */
export function normalizeDeviceSubFieldRequired(required?: string[] | null): DeviceSubFieldKey[] {
  if (required == null) {
    return [...DEFAULT_DEVICE_SUB_FIELD_REQUIRED];
  }
  const allowed = new Set<string>(DEFAULT_DEVICE_SUB_FIELD_ORDER);
  const seen = new Set<string>();
  const out: DeviceSubFieldKey[] = [];
  for (const raw of required) {
    const k = String(raw || "")
      .trim()
      .replace(/^devices\[\]\./, "");
    if (!k || !allowed.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(k as DeviceSubFieldKey);
  }
  return out;
}

export function deviceSubFieldValue(row: DeviceBlockRow, key: DeviceSubFieldKey): unknown {
  switch (key) {
    case "brand":
      return row.brand;
    case "model":
      return row.model;
    case "serialNo":
      return row.serialNo;
    case "installedAt":
      return row.installedAt;
    case "enabledAt":
      return row.enabledAt;
    case "usageLocation":
      return row.usageLocation;
    case "assayLineCode":
      return row.assayLineCode;
    case "itemCodes":
      return row.itemCodes;
    case "reagentBrand":
      return row.reagentBrand;
    case "monthlySampleVolume":
      return row.monthlySampleVolume;
    case "deptHead":
      return row.deptHead;
    case "channelCsa":
      return row.channelCsa;
    case "serviceEvaluation":
      return row.serviceEvaluation;
    default:
      return undefined;
  }
}

export function isDeviceSubFieldFilled(row: DeviceBlockRow, key: DeviceSubFieldKey): boolean {
  const v = deviceSubFieldValue(row, key);
  if (key === "itemCodes") {
    return Array.isArray(v) && v.length > 0;
  }
  return String(v ?? "").trim() !== "";
}

/** Returns Chinese error message, or null if OK. Empty device list is allowed. */
export function validateDeviceBlockRequired(
  value: any,
  subFieldRequired?: string[] | null,
): string | null {
  const answer = normalizeDeviceBlockAnswer(value);
  if (answer.devices.length === 0) return null;
  const required = normalizeDeviceSubFieldRequired(subFieldRequired);
  const missing: string[] = [];
  if (required.length > 0) {
    answer.devices.forEach((row, i) => {
      for (const key of required) {
        if (!isDeviceSubFieldFilled(row, key)) {
          missing.push(`设备#${i + 1}.${DEVICE_SUB_FIELD_LABELS[key] || key}`);
        }
      }
    });
  }
  const invalidDates: string[] = [];
  const dateKeys = ["installedAt", "enabledAt"] as const;
  answer.devices.forEach((row, i) => {
    for (const key of dateKeys) {
      const raw = String(row[key] ?? "").trim();
      if (!raw) continue;
      const iso = parseTypedDate(raw);
      const fieldLabel = DEVICE_SUB_FIELD_LABELS[key] || key;
      if (iso == null) {
        invalidDates.push(`设备#${i + 1}.${fieldLabel}`);
        continue;
      }
      // Coerce a complete typed draft (e.g. 2024/2/3) to YYYY-MM-DD for submit.
      if (
        iso !== raw &&
        value &&
        typeof value === "object" &&
        Array.isArray(value.devices) &&
        value.devices[i]
      ) {
        value.devices[i][key] = iso;
      }
    }
  });
  if (missing.length && invalidDates.length) {
    return (
      "请填写必填项：" + missing.join("、") + "；以下日期无效或未填完：" + invalidDates.join("、")
    );
  }
  if (missing.length) return "请填写必填项：" + missing.join("、");
  if (invalidDates.length) {
    return "请输入完整有效的日期（YYYY/MM/DD）：" + invalidDates.join("、");
  }
  return null;
}
