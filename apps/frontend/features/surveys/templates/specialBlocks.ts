import {
  DEVICE_USAGE_LOCATION_OPTIONS,
  DEVICE_SERVICE_EVALUATION_OPTIONS,
} from "@/lib/hospital-archive";
import { type SurveyField } from "@/features/surveys/schema";
import { normalizeDeviceSubFieldOrder } from "@/features/devices/deviceBlock";
import { type EqaFieldNode } from "@/features/eqa/api";

export const DEFAULT_DEVICE_BLOCK_COLLECT_FIELDS: {
  label: string;
  key: string;
  type: string;
  hint?: string;
}[] = [
  {
    label: "所属公司",
    key: "devices[].brand",
    type: "text",
    hint: "可联想或自定义（迈瑞 / 竞品）；每台设备一组",
  },
  {
    label: "机型",
    key: "devices[].model",
    type: "text",
    hint: "必填，如 BS-2000M / CL-8000",
  },
  {
    label: "序列号",
    key: "devices[].serialNo",
    type: "text",
    hint: "设备序列号",
  },
  {
    label: "安装日期",
    key: "devices[].installedAt",
    type: "date",
    hint: "日历选择",
  },
  {
    label: "到期时间",
    key: "devices[].enabledAt",
    type: "date",
    hint: "日历选择",
  },
  {
    label: "使用位置",
    key: "devices[].usageLocation",
    type: "enum",
    hint: `${DEVICE_USAGE_LOCATION_OPTIONS.join(" / ")}（选「其他」可自填）`,
  },
  {
    label: "所属检测线",
    key: "devices[].assayLineCode",
    type: "enum",
    hint: "生化 / 免疫 / 凝血 / 血球等（assay_projects 字典）",
  },
  {
    label: "检测细项覆盖",
    key: "devices[].itemCodes",
    type: "multi_select",
    hint: "选检测线后按 类别→叶子细项 复选；推导客户检测覆盖与竞品",
  },
  {
    label: "试剂品牌",
    key: "devices[].reagentBrand",
    type: "text",
    hint: "该设备使用的试剂品牌",
  },
  {
    label: "月样本量",
    key: "devices[].monthlySampleVolume",
    type: "text",
    hint: "月均样本量",
  },
  {
    label: "科室负责人",
    key: "devices[].deptHead",
    type: "text",
    hint: "科室负责人姓名",
  },
  {
    label: "渠道CSA",
    key: "devices[].channelCsa",
    type: "text",
    hint: "渠道 CSA",
  },
  {
    label: "客户服务评价",
    key: "devices[].serviceEvaluation",
    type: "enum",
    hint: DEVICE_SERVICE_EVALUATION_OPTIONS.join("；"),
  },
];

export function orderDeviceCollectFields(
  field: SurveyField,
): typeof DEFAULT_DEVICE_BLOCK_COLLECT_FIELDS {
  const byShort = new Map(
    DEFAULT_DEVICE_BLOCK_COLLECT_FIELDS.map((f) => [f.key.replace(/^devices\[\]\./, ""), f]),
  );
  const shortOrder = normalizeDeviceSubFieldOrder(field.subFieldOrder);
  const seen = new Set<string>();
  const out: typeof DEFAULT_DEVICE_BLOCK_COLLECT_FIELDS = [];
  for (const k of shortOrder) {
    const hit = byShort.get(k);
    if (hit && !seen.has(k)) {
      out.push(hit);
      seen.add(k);
    }
  }
  for (const f of DEFAULT_DEVICE_BLOCK_COLLECT_FIELDS) {
    const short = f.key.replace(/^devices\[\]\./, "");
    if (!seen.has(short)) out.push(f);
  }
  return out;
}

export function specialBlockInfo(field: SurveyField): {
  title: string;
  summary: string;
  bullets: string[];
  /** 采集端实际填写的每一个子字段 */
  collectFields: { label: string; key: string; type: string; hint?: string }[];
  legacy?: boolean;
} | null {
  const typ = (field.type || "").toLowerCase();
  if (typ === "eqa_block") {
    return {
      title: "室间质评（EQA）复合块",
      summary: "采集该客户年度国考/省考参评科目，科目来自系统字典。",
      bullets: [
        "勾选科目即视为参与对应级别（国考/省考），无需单独勾「是否参评」",
        "科目字典按国考 / 省考分组展示",
        "写回 eqa_participation / eqa_participation_items",
      ],
      collectFields: [
        {
          label: "参评年份",
          key: "year",
          type: "number",
          hint: "默认当年，可改",
        },
        {
          label: "国考科目",
          key: "national.codes",
          type: "multi_select",
          hint: "勾选 ≥1 项即算参与国考；科目来自字典 scope.national",
        },
        {
          label: "省考科目",
          key: "provincial.codes",
          type: "multi_select",
          hint: "勾选 ≥1 项即算参与省考；科目来自字典 scope.provincial",
        },
      ],
    };
  }
  if (typ === "device_block") {
    return {
      title: "设备列表块",
      summary: "采集客户设备；每台设备归属检测线并勾选覆盖细项，从而推导客户检测覆盖与竞品。",
      bullets: [
        "可添加多台设备（每台一组下列字段）",
        "选择所属检测线后，勾选该线下细项",
        "写回客户设备及 device→assay 覆盖；看板覆盖与竞品由此推导",
        "下方列表可调整子字段展示顺序（上移 / 下移）",
        "每个子字段可单独设为必填或选填",
      ],
      collectFields: orderDeviceCollectFields(field),
    };
  }
  if (typ === "assay_block") {
    return {
      title: "检测项目树（旧块，只读保留）",
      summary: "历史模板中的独立检测项目采集。新模板请改用设备列表覆盖细项，避免与设备信息冲突。",
      bullets: [
        "检测线 → 类别 → 叶子项目复选（字典树）",
        "写回 hospital_assays（与设备覆盖可能重复）",
        "建议删除本块，改由「设备列表」采集覆盖",
      ],
      collectFields: [
        {
          label: "检测项目（叶子）",
          key: "codes",
          type: "multi_select",
          hint: "检测线 → 类别 → 细项复选",
        },
      ],
      legacy: true,
    };
  }
  return null;
}

export function flattenEqaBooleanSubjects(
  tree: EqaFieldNode[],
  parentCode: string,
): { code: string; name: string; status?: string }[] {
  const roots = tree || [];
  const parent = roots.find((n) => n.code === parentCode);
  const children =
    parent?.children?.filter((c) => c.valueType === "boolean") ||
    roots.filter((n) => n.parentCode === parentCode && n.valueType === "boolean");
  if (children.length) {
    return children
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((c) => ({ code: c.code, name: c.name, status: c.status }));
  }
  const prefix =
    parentCode === "scope.national"
      ? "national."
      : parentCode === "scope.provincial"
        ? "provincial."
        : "";
  const flat: EqaFieldNode[] = [];
  const walk = (nodes: EqaFieldNode[]) => {
    for (const n of nodes) {
      flat.push(n);
      if (n.children?.length) walk(n.children);
    }
  };
  walk(roots);
  return flat
    .filter(
      (n) =>
        n.valueType === "boolean" &&
        (n.parentCode === parentCode || (prefix && n.code.startsWith(prefix))),
    )
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((n) => ({ code: n.code, name: n.name, status: n.status }));
}
