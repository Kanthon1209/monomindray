import type { CollectorProgressDetail, CollectorProgressItem } from "@/features/surveys/progress/api";
import { continuousCollection } from "../distribution";
import { breakdown, modeName, modes, progressNote, progressOrder } from "./progress";
import { formatShanghaiDateTime } from "@/lib/datetime";
import {
  compactProgressCanvases,
  progressCanvases,
} from "./survey-progress-layout";

const FILE_STEM = "问卷发放-任务达成进展";

export type ProgressExportKind =
  | "pdf"
  | "pdf-compact"
  | "excel"
  | "image"
  | "clipboard";

type SummaryRow = {
  name: string;
  email: string;
  ratios: string[];
  assigned: number;
  submitted: number;
  pending: number;
  approved: number;
  rejected: number;
  inProgress: number;
  rate: number;
};

type DetailRow = {
  collector: string;
  email: string;
  campaign: string;
  template: string;
  hospital: string;
  progress: string;
  submittedAt: string;
  review: string;
  reviewedAt: string;
};

export type ProgressExportReport = {
  people: SummaryRow[];
  total: SummaryRow;
  detail: DetailRow[];
  exportedAt: string;
  fileTag: string;
};

function fmtTime(value?: string) {
  if (!value) return "";
  const full = formatShanghaiDateTime(value);
  return full.length >= 16 ? full.slice(0, 16) : full;
}

function shanghaiParts() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
    label: `${get("year")}/${get("month")}/${get("day")} ${get("hour")}:${get("minute")}`,
  };
}

function shortHash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 7);
}

function exportFileName(
  report: ProgressExportReport,
  ext: string,
  stem = FILE_STEM,
) {
  return `${stem}-${report.fileTag}.${ext}`;
}

export function buildProgressExportReport(
  items: CollectorProgressItem[],
  details: CollectorProgressDetail[],
): ProgressExportReport {
  const people: SummaryRow[] = items.map((p) => {
    const assigned = p.assignedCount;
    return {
      name: p.name,
      email: p.email || "",
      ratios: breakdown(p.campaigns).map((m) => m.ratio),
      assigned,
      submitted: p.submittedCount,
      pending: p.pendingReviewCount,
      approved: p.approvedCount,
      rejected: p.rejectedCount,
      inProgress: p.inProgressCount,
      rate: assigned > 0 ? p.submittedCount / assigned : 0,
    };
  });
  const totalNums = people.reduce(
    (acc, p) => {
      acc.assigned += p.assigned;
      acc.submitted += p.submitted;
      acc.pending += p.pending;
      acc.approved += p.approved;
      acc.rejected += p.rejected;
      acc.inProgress += p.inProgress;
      return acc;
    },
    {
      assigned: 0,
      submitted: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      inProgress: 0,
    },
  );
  const total: SummaryRow = {
    name: "合计",
    email: "",
    ratios: breakdown(items.flatMap((item) => item.campaigns)).map((m) => m.ratio),
    ...totalNums,
    rate:
      totalNums.assigned > 0 ? totalNums.submitted / totalNums.assigned : 0,
  };
  const idx = new Map(items.map((p, i) => [p.userId, i]));
  const campaigns = new Map(items.flatMap((p) => p.campaigns.map((c) => [c.campaignId, c] as const)));
  const detail: DetailRow[] = [...details]
    .sort((a, b) =>
      (idx.get(a.userId) ?? 0) - (idx.get(b.userId) ?? 0) ||
      Number(b.campaignId) - Number(a.campaignId) ||
      progressOrder[a.progress] - progressOrder[b.progress])
    .map((d) => {
      const task = campaigns.get(d.campaignId);
      return {
        collector: d.name,
        email: d.email || "",
        campaign: task ? `${d.campaignTitle} · ${modeName(task)}${task.campaignStatus === "closed" ? " · 已结束" : ""}` : d.campaignTitle,
        template: d.templateTitle || "",
        hospital: (d.hospitalName || "").trim(),
        progress: d.progress,
        submittedAt: fmtTime(d.submittedAt),
        review: d.reviewStatus || "—",
        reviewedAt: fmtTime(d.reviewedAt),
      };
    });
  const now = shanghaiParts();
  const hash = shortHash(
    [
      now.label,
      people.length,
      total.assigned,
      total.submitted,
      detail.length,
      people.map((p) => `${p.name}:${p.submitted}`).join("|"),
    ].join("#"),
  );
  return {
    people,
    total,
    detail,
    exportedAt: now.label,
    fileTag: `${now.date}-${hash}`,
  };
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function canvasToPngBlob(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
  if (!blob) throw new Error("生成图片失败");
  return blob;
}

export async function downloadProgressExcel(report: ProgressExportReport) {
  const ExcelJSMod = await import("exceljs");
  const ExcelJS = ExcelJSMod.default;
  type Fill = import("exceljs").Fill;
  type Font = import("exceljs").Font;
  type Border = import("exceljs").Border;
  const wb = new ExcelJS.Workbook();
  wb.creator = "MindCollect";
  const hdrFill: Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFC4161C" },
  };
  const hdrFont: Partial<Font> = { bold: true, color: { argb: "FFFFFFFF" } };
  const thin: Partial<Border> = {
    style: "thin",
    color: { argb: "FFE5E5E5" },
  };

  const ws1 = wb.addWorksheet("采集员汇总");
  ws1.getCell("A1").value = "问卷发放 · 任务达成进展 — 采集员汇总";
  ws1.getCell("A1").font = { bold: true, size: 14 };
  ws1.getCell("A2").value =
    `导出时间：${report.exportedAt}（北京时间）    编号：${report.fileTag}    数据来源：问卷发放`;
  ws1.getCell("A2").font = { color: { argb: "FF737373" }, size: 10 };
  const cols1 = [
    "采集员",
    "邮箱",
    ...modes.map((m) => `${m.id === "hospital" ? "专项" : m.label}（${m.unit}）`),
    "待审（份）",
    "通过（份）",
    "驳回（份）",
    "未达成",
    "达成率",
    "目标数",
    "已达成",
    "有效提交（份）",
  ];
  const widths1 = [14, 30, 14, 22, 22, 14, 14, 14, 11, 12, 11, 11, 17];
  cols1.forEach((c, i) => {
    const cell = ws1.getCell(4, i + 1);
    cell.value = c;
    cell.fill = hdrFill;
    cell.font = hdrFont;
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws1.getColumn(i + 1).width = widths1[i];
  });
  ws1.getRow(4).height = 22;
  ws1.views = [{ state: "frozen", ySplit: 4 }];
  report.people.forEach((p, idx) => {
    const r = 5 + idx;
    const vals = [
      p.name,
      p.email,
      ...p.ratios,
      p.pending,
      p.approved,
      p.rejected,
      p.inProgress,
      p.rate,
      p.assigned,
      p.submitted,
      p.pending + p.approved,
    ];
    vals.forEach((v, i) => {
      const cell = ws1.getCell(r, i + 1);
      cell.value = v as string | number;
      cell.border = { bottom: thin as Border };
      if (i >= 2) cell.alignment = { horizontal: "right" };
    });
    ws1.getCell(r, 1).font = { bold: true };
    ws1.getCell(r, 10).numFmt = "0.0%";
  });
  const tr = 5 + report.people.length;
  const t = report.total;
  [
    "合计",
    "",
    ...t.ratios,
    t.pending,
    t.approved,
    t.rejected,
    t.inProgress,
    t.rate,
    t.assigned,
    t.submitted,
    t.pending + t.approved,
  ].forEach((v, i) => {
    const cell = ws1.getCell(tr, i + 1);
    cell.value = v as string | number;
    cell.font = { bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFDF2F2" },
    };
    cell.border = {
      top: { style: "medium", color: { argb: "FFC4161C" } },
    };
  });
  ws1.getCell(tr, 10).numFmt = "0.0%";
  ws1.autoFilter = { from: "A4", to: `M${tr - 1}` };
  ws1.getCell(tr + 2, 1).value = "各列为已达成 / 目标。" + progressNote;
  ws1.getCell(tr + 2, 1).font = { color: { argb: "FF737373" }, size: 10 };

  const ws2 = wb.addWorksheet("任务明细");
  ws2.getCell("A1").value = "问卷发放 · 任务达成进展 — 任务明细";
  ws2.getCell("A1").font = { bold: true, size: 14 };
  ws2.getCell("A2").value =
    `导出时间：${report.exportedAt}（北京时间）    编号：${report.fileTag}    数据来源：问卷发放`;
  ws2.getCell("A2").font = { color: { argb: "FF737373" }, size: 10 };
  const cols2 = [
    "序号",
    "采集员",
    "邮箱",
    "发放标题（任务）",
    "模板",
    "医院 / 客户",
    "提交进展",
    "提交时间",
    "审核状态",
    "审核时间",
  ];
  const widths2 = [7, 12, 28, 34, 14, 34, 11, 17, 11, 17];
  cols2.forEach((c, i) => {
    const cell = ws2.getCell(4, i + 1);
    cell.value = c;
    cell.fill = hdrFill;
    cell.font = hdrFont;
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws2.getColumn(i + 1).width = widths2[i];
  });
  ws2.getRow(4).height = 22;
  ws2.views = [{ state: "frozen", ySplit: 4 }];
  const fillMap: Record<string, string> = {
    待审: "FFFEF3C7",
    待审核: "FFFEF3C7",
    已通过: "FFDCFCE7",
    驳回: "FFFEE2E2",
    已驳回: "FFFEE2E2",
    待重提: "FFFEE2E2",
    草稿: "FFDBEAFE",
  };
  const fontMap: Record<string, string> = {
    待审: "FF92400E",
    待审核: "FF92400E",
    已通过: "FF166534",
    驳回: "FF991B1B",
    已驳回: "FF991B1B",
    待重提: "FF991B1B",
    草稿: "FF1E40AF",
  };
  report.detail.forEach((d, idx) => {
    const r = 5 + idx;
    const vals = [
      idx + 1,
      d.collector,
      d.email,
      d.campaign,
      d.template,
      d.hospital || "—",
      d.progress,
      d.submittedAt || "—",
      d.review,
      d.reviewedAt || "—",
    ];
    vals.forEach((v, i) => {
      const cell = ws2.getCell(r, i + 1);
      cell.value = v as string | number;
      cell.border = { bottom: thin as Border };
      if (v === "—") {
        cell.font = { color: { argb: "FF9A9A9A" } };
        cell.alignment = { horizontal: "center" };
      }
    });
    ws2.getCell(r, 2).font = { bold: true };
    for (const [col, key] of [
      [7, d.progress],
      [9, d.review],
    ] as const) {
      if (fillMap[key]) {
        const cell = ws2.getCell(r, col);
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: fillMap[key] },
        };
        cell.font = { bold: true, color: { argb: fontMap[key] } };
        cell.alignment = { horizontal: "center" };
      }
    }
  });
  const last = 4 + report.detail.length;
  ws2.autoFilter = { from: "A4", to: `J${last}` };
  ws2.getCell(last + 2, 1).value =
    `「${continuousCollection.label}」保留每份填报记录，空白续填入口不计入明细。时间为北京时间。`;
  ws2.getCell(last + 2, 1).font = { color: { argb: "FF737373" }, size: 10 };

  const buf = await wb.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    exportFileName(report, "xlsx"),
  );
}

export async function downloadProgressImage(report: ProgressExportReport) {
  const [canvas] = progressCanvases(report, false);
  const blob = await canvasToPngBlob(canvas);
  triggerDownload(blob, exportFileName(report, "png"));
}

export async function copyProgressImage(report: ProgressExportReport) {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("当前浏览器不支持复制图片到剪贴板");
  }
  const [canvas] = progressCanvases(report, false);
  const blob = await canvasToPngBlob(canvas);
  await navigator.clipboard.write([
    new ClipboardItem({
      "image/png": blob,
    }),
  ]);
}

export async function downloadProgressPdf(report: ProgressExportReport) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const size = pdf.internal.pageSize;
  let page = 0;
  for (const canvas of progressCanvases(report, true)) {
    if (page++) pdf.addPage();
    pdf.addImage(
      canvas.toDataURL("image/jpeg", 0.96),
      "JPEG", 0, 0, size.getWidth(), size.getHeight(),
    );
  }
  pdf.save(exportFileName(report, "pdf"));
}

export async function downloadCompactProgressPdf(report: ProgressExportReport) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const size = pdf.internal.pageSize;
  let page = 0;
  for (const canvas of compactProgressCanvases(report)) {
    if (page++) pdf.addPage();
    pdf.addImage(
      canvas.toDataURL("image/jpeg", 0.96),
      "JPEG",
      0,
      0,
      size.getWidth(),
      size.getHeight(),
    );
  }
  pdf.save(exportFileName(report, "pdf", `${FILE_STEM}-精简`));
}

export async function exportCollectorProgress(
  kind: ProgressExportKind,
  items: CollectorProgressItem[],
  details: CollectorProgressDetail[],
) {
  const report = buildProgressExportReport(items, details);
  if (kind === "excel") await downloadProgressExcel(report);
  else if (kind === "pdf-compact") await downloadCompactProgressPdf(report);
  else if (kind === "image") await downloadProgressImage(report);
  else if (kind === "clipboard") await copyProgressImage(report);
  else await downloadProgressPdf(report);
}
