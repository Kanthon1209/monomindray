import type {
  CollectorProgressDetail,
  CollectorProgressItem,
} from "@/lib/business";
import { formatShanghaiDateTime } from "@/lib/datetime";

const ACCENT = "#c4161c";
const ACCENT_SOFT = "#fdf2f2";
const INK = "#171717";
const MUTED = "#737373";
const LINE = "#e7e5e4";
const FILE_STEM = "问卷发放-任务提交进展";

export type ProgressExportKind = "pdf" | "excel" | "image" | "clipboard";

type SummaryRow = {
  name: string;
  email: string;
  campaigns: number;
  assigned: number;
  submitted: number;
  pending: number;
  approved: number;
  rejected: number;
  inProgress: number;
  open: number;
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

function pct(rate: number) {
  return `${(rate * 100).toFixed(1)}%`;
}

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

function exportFileName(report: ProgressExportReport, ext: string) {
  return `${FILE_STEM}-${report.fileTag}.${ext}`;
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
      campaigns: p.campaigns.length,
      assigned,
      submitted: p.submittedCount,
      pending: p.pendingReviewCount,
      approved: p.approvedCount,
      rejected: p.rejectedCount,
      inProgress: p.inProgressCount,
      open: p.openSlotCount,
      rate: assigned > 0 ? p.submittedCount / assigned : 0,
    };
  });
  const totalNums = people.reduce(
    (acc, p) => {
      acc.campaigns += p.campaigns;
      acc.assigned += p.assigned;
      acc.submitted += p.submitted;
      acc.pending += p.pending;
      acc.approved += p.approved;
      acc.rejected += p.rejected;
      acc.inProgress += p.inProgress;
      acc.open += p.open;
      return acc;
    },
    {
      campaigns: 0,
      assigned: 0,
      submitted: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      inProgress: 0,
      open: 0,
    },
  );
  const total: SummaryRow = {
    name: "合计",
    email: "",
    ...totalNums,
    rate:
      totalNums.assigned > 0 ? totalNums.submitted / totalNums.assigned : 0,
  };
  const order: Record<string, number> = {
    待审: 0,
    已通过: 1,
    驳回: 2,
    未提交: 3,
    可继续: 4,
  };
  const idx = new Map(people.map((p, i) => [p.name, i]));
  const detail: DetailRow[] = details
    .map((d) => ({
      collector: d.name,
      email: d.email || "",
      campaign: d.campaignTitle,
      template: d.templateTitle || "",
      hospital: (d.hospitalName || "").trim(),
      progress: d.progress,
      submittedAt: fmtTime(d.submittedAt),
      review: d.reviewStatus || "—",
      reviewedAt: fmtTime(d.reviewedAt),
    }))
    .sort(
      (a, b) =>
        (idx.get(a.collector) ?? 0) - (idx.get(b.collector) ?? 0) ||
        a.campaign.localeCompare(b.campaign, "zh-CN") ||
        (order[a.progress] ?? 9) - (order[b.progress] ?? 9),
    );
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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  待审: { bg: "#fef3c7", fg: "#92400e" },
  待审核: { bg: "#fef3c7", fg: "#92400e" },
  已通过: { bg: "#dcfce7", fg: "#166534" },
  驳回: { bg: "#fee2e2", fg: "#991b1b" },
  已驳回: { bg: "#fee2e2", fg: "#991b1b" },
  未提交: { bg: "#dbeafe", fg: "#1e40af" },
  可继续: { bg: "#ede9fe", fg: "#5b21b6" },
};

function badge(label: string) {
  if (!label || label === "—") {
    return `<span style="color:#a8a29e">—</span>`;
  }
  const st = STATUS_STYLE[label] || { bg: "#f5f5f4", fg: "#44403c" };
  return `<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:0.01em;white-space:nowrap;background:${st.bg};color:${st.fg}">${escapeHtml(label)}</span>`;
}

function sectionTitle(index: string, title: string, hint: string) {
  return `<div style="display:flex;align-items:baseline;gap:10px;margin:22px 0 12px">
  <span style="display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;border-radius:6px;background:${ACCENT};color:#fff;font-size:12px;font-weight:700">${index}</span>
  <span style="font-size:16px;font-weight:700;color:${INK}">${title}</span>
  <span style="font-size:12px;color:${MUTED}">${hint}</span>
</div>`;
}

function buildReportHtml(report: ProgressExportReport, kind: "pdf" | "image") {
  const t = report.total;
  const kpis = [
    ["采集员", String(report.people.length)],
    ["分到", String(t.assigned)],
    ["已提交", String(t.submitted)],
    ["待审", String(t.pending)],
    ["已通过", String(t.approved)],
    ["驳回", String(t.rejected)],
    ["未提交", String(t.inProgress)],
    ["可继续", String(t.open)],
    ["提交率", pct(t.rate)],
  ]
    .map(
      ([k, v]) =>
        `<div style="flex:1;min-width:0;background:#fff;border:1px solid ${LINE};border-top:3px solid ${ACCENT};border-radius:10px;padding:10px 12px">
          <div style="font-size:11px;color:${MUTED};letter-spacing:0.02em">${k}</div>
          <div style="margin-top:4px;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;color:${INK};line-height:1.1">${v}</div>
        </div>`,
    )
    .join("");

  const half = Math.ceil(report.people.length / 2) || 1;
  const left = report.people.slice(0, half);
  const right = report.people.slice(half);
  const summaryCols = [
    "采集员",
    "发放数",
    "分到",
    "已提交",
    "待审",
    "已通过",
    "驳回",
    "未提交",
    "可继续",
    "提交率",
  ];
  const summaryTable = (rows: SummaryRow[]) => {
    const head = summaryCols
      .map(
        (c, i) =>
          `<th style="background:#fafaf9;color:#57534e;font-weight:600;text-align:${i ? "right" : "left"};padding:8px 10px;border-bottom:1px solid ${LINE};white-space:nowrap;font-size:11px">${c}</th>`,
      )
      .join("");
    const body = rows
      .map((p, rowIdx) => {
        const vals = [
          escapeHtml(p.name),
          p.campaigns,
          p.assigned,
          p.submitted,
          p.pending,
          p.approved,
          p.rejected,
          p.inProgress,
          p.open,
          pct(p.rate),
        ];
        const zebra = rowIdx % 2 === 1 ? "background:#fafaf9" : "background:#fff";
        return (
          `<tr style="${zebra}">` +
          vals
            .map(
              (v, i) =>
                `<td style="padding:7px 10px;border-bottom:1px solid #f5f5f4;text-align:${i ? "right" : "left"};font-variant-numeric:tabular-nums;${i === 0 ? "font-weight:600;color:" + INK : "color:#44403c"}">${v}</td>`,
            )
            .join("") +
          "</tr>"
        );
      })
      .join("");
    return `<div style="border:1px solid ${LINE};border-radius:12px;overflow:hidden"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="10" style="padding:16px;color:${MUTED};text-align:center">暂无数据</td></tr>`}</tbody></table></div>`;
  };
  const totalBar = `<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;background:${ACCENT_SOFT};border:1px solid #fecaca;border-left:4px solid ${ACCENT};border-radius:10px;padding:12px 14px;font-size:12px">
  <b style="color:${ACCENT}">合计 · ${report.people.length} 位采集员</b>
  ${[
    ["发放数", t.campaigns],
    ["分到", t.assigned],
    ["已提交", t.submitted],
    ["待审", t.pending],
    ["已通过", t.approved],
    ["驳回", t.rejected],
    ["未提交", t.inProgress],
    ["可继续", t.open],
    ["提交率", pct(t.rate)],
  ]
    .map(
      ([k, v]) =>
        `<span style="color:${MUTED}">${k} <b style="color:${INK};font-variant-numeric:tabular-nums;margin-left:4px">${v}</b></span>`,
    )
    .join("")}
</div>`;

  let prev = "";
  const detailRows = report.detail
    .map((r, i) => {
      const first = r.collector !== prev;
      prev = r.collector;
      const zebra = i % 2 === 1 ? "background:#fafaf9" : "background:#fff";
      const group = first
        ? `border-top:2px solid #d6d3d1`
        : "border-top:1px solid #f5f5f4";
      return `<tr style="${zebra};${group}"><td style="padding:8px 10px;color:#a8a29e;font-variant-numeric:tabular-nums">${i + 1}</td><td style="padding:8px 10px;font-weight:600;color:${INK}">${first ? escapeHtml(r.collector) : ""}</td><td style="padding:8px 10px;white-space:nowrap;color:#44403c">${escapeHtml(r.campaign)}</td><td style="padding:8px 10px;color:${MUTED};white-space:nowrap">${escapeHtml(r.template)}</td><td style="padding:8px 10px;white-space:nowrap">${r.hospital ? escapeHtml(r.hospital) : '<span style="color:#a8a29e">—</span>'}</td><td style="padding:8px 10px">${badge(r.progress)}</td><td style="padding:8px 10px;font-variant-numeric:tabular-nums;white-space:nowrap">${r.submittedAt || '<span style="color:#a8a29e">—</span>'}</td><td style="padding:8px 10px">${badge(r.review)}</td><td style="padding:8px 10px;font-variant-numeric:tabular-nums;white-space:nowrap">${r.reviewedAt || '<span style="color:#a8a29e">—</span>'}</td></tr>`;
    })
    .join("");

  const note =
    "说明：「分到 / 未提交」不含「自选医院」提交后自动生成的空闲任务，该项单独记为「可继续」；提交率 = 已提交 ÷ 分到。医院 / 客户取任务绑定的医院，未提交的自选医院任务尚未绑定医院，显示为「—」。";

  const pageBreak = kind === "pdf" ? "page-break-before:always" : "";
  const pagePad = kind === "pdf" ? "28px 28px 24px" : "40px 44px 32px";
  const pageWidth = kind === "image" ? "width:1440px;" : "";

  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;font-family:"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif;color:${INK};background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{background:#fff;padding:${pagePad};${pageWidth}}
</style></head><body><div class="page" id="export-root">
<div style="border-radius:14px;overflow:hidden;border:1px solid ${LINE}">
  <div style="background:linear-gradient(90deg, ${ACCENT} 0%, #9f1239 100%);color:#fff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;gap:16px">
    <div style="display:flex;align-items:center;gap:12px">
      <div style="width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,0.18);border:1px solid rgba(255,255,255,0.28);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px">M</div>
      <div>
        <div style="font-size:22px;font-weight:700;letter-spacing:0.01em">问卷发放 · 任务提交进展</div>
        <div style="margin-top:4px;font-size:12px;opacity:0.86">迈瑞客户信息平台 · 按采集员统计任务提交进展</div>
      </div>
    </div>
    <div style="text-align:right;font-size:12px;line-height:1.7;opacity:0.92">
      <div>导出时间 ${escapeHtml(report.exportedAt)}（北京时间）</div>
      <div>编号 ${escapeHtml(report.fileTag)}</div>
      <div>${kind === "pdf" ? "PDF 报告" : "长图报告"}</div>
    </div>
  </div>
  <div style="padding:18px 20px 8px;background:#fff">
    <div style="display:flex;gap:10px;margin-bottom:4px">${kpis}</div>
    ${sectionTitle("1", "采集员汇总", "与「进度」页每位采集员的统计一致")}
    <div style="display:flex;gap:16px">
      <div style="flex:1">${summaryTable(left)}</div>
      <div style="flex:1">${summaryTable(right)}</div>
    </div>
    ${totalBar}
    <div style="${pageBreak}">
      ${sectionTitle("2", "任务明细", "每条任务一行，按采集员分组")}
      <div style="border:1px solid ${LINE};border-radius:12px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead><tr>${["序号", "采集员", "发放标题（任务）", "模板", "医院 / 客户", "提交进展", "提交时间", "审核状态", "审核时间"]
            .map(
              (c) =>
                `<th style="background:#fafaf9;color:#57534e;font-weight:600;text-align:left;padding:8px 10px;border-bottom:1px solid ${LINE};white-space:nowrap;font-size:11px">${c}</th>`,
            )
            .join("")}</tr></thead>
          <tbody>${detailRows || `<tr><td colspan="9" style="padding:18px;color:${MUTED};text-align:center">暂无任务明细</td></tr>`}</tbody>
        </table>
      </div>
    </div>
    <div style="margin-top:16px;padding:12px 14px;border-radius:10px;background:#fafaf9;border:1px solid ${LINE};font-size:11px;color:${MUTED};line-height:1.7">${escapeHtml(note)}</div>
  </div>
</div>
</div></body></html>`;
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

async function renderHost(html: string, width: number) {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;background:#fff;z-index:-1;`;
  host.innerHTML = html;
  document.body.appendChild(host);
  await new Promise((r) => setTimeout(r, 80));
  const root = host.querySelector("#export-root") as HTMLElement;
  return { host, root };
}

async function renderReportCanvas(
  report: ProgressExportReport,
  kind: "pdf" | "image",
) {
  const html2canvas = (await import("html2canvas")).default;
  const width = kind === "image" ? 1440 : 1120;
  const { host, root } = await renderHost(buildReportHtml(report, kind), width);
  try {
    const canvas = await html2canvas(root, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
      logging: false,
    });
    return canvas;
  } finally {
    host.remove();
  }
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
  ws1.getCell("A1").value = "问卷发放 · 任务提交进展 — 采集员汇总";
  ws1.getCell("A1").font = { bold: true, size: 14 };
  ws1.getCell("A2").value =
    `导出时间：${report.exportedAt}（北京时间）    编号：${report.fileTag}    数据来源：问卷发放`;
  ws1.getCell("A2").font = { color: { argb: "FF737373" }, size: 10 };
  const cols1 = [
    "采集员",
    "邮箱",
    "发放数",
    "分到",
    "已提交",
    "待审",
    "已通过",
    "驳回",
    "未提交",
    "可继续",
    "提交率",
  ];
  const widths1 = [12, 28, 9, 9, 9, 9, 9, 9, 9, 9, 10];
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
      p.campaigns,
      p.assigned,
      p.submitted,
      p.pending,
      p.approved,
      p.rejected,
      p.inProgress,
      p.open,
      p.rate,
    ];
    vals.forEach((v, i) => {
      const cell = ws1.getCell(r, i + 1);
      cell.value = v as string | number;
      cell.border = { bottom: thin as Border };
      if (i >= 2) cell.alignment = { horizontal: "right" };
    });
    ws1.getCell(r, 1).font = { bold: true };
    ws1.getCell(r, 11).numFmt = "0.0%";
  });
  const tr = 5 + report.people.length;
  const t = report.total;
  [
    "合计",
    "",
    t.campaigns,
    t.assigned,
    t.submitted,
    t.pending,
    t.approved,
    t.rejected,
    t.inProgress,
    t.open,
    t.rate,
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
  ws1.getCell(tr, 11).numFmt = "0.0%";
  ws1.autoFilter = { from: "A4", to: `K${tr - 1}` };
  ws1.getCell(tr + 2, 1).value =
    "说明：「分到 / 未提交」不含「自选医院」提交后自动生成的空闲任务，该项单独记为「可继续」；提交率 = 已提交 ÷ 分到。";
  ws1.getCell(tr + 2, 1).font = { color: { argb: "FF737373" }, size: 10 };

  const ws2 = wb.addWorksheet("任务明细");
  ws2.getCell("A1").value = "问卷发放 · 任务提交进展 — 任务明细";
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
    未提交: "FFDBEAFE",
    可继续: "FFEDE9FE",
  };
  const fontMap: Record<string, string> = {
    待审: "FF92400E",
    待审核: "FF92400E",
    已通过: "FF166534",
    驳回: "FF991B1B",
    已驳回: "FF991B1B",
    未提交: "FF1E40AF",
    可继续: "FF5B21B6",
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
    "说明：提交进展与「进度」页口径一致（待审 / 已通过 / 驳回 / 未提交 / 可继续）。医院 / 客户取任务绑定的医院；自选医院任务在提交前尚未绑定医院，显示为「—」。时间为北京时间。";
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
  const canvas = await renderReportCanvas(report, "image");
  const blob = await canvasToPngBlob(canvas);
  triggerDownload(blob, exportFileName(report, "png"));
}

export async function copyProgressImage(report: ProgressExportReport) {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("当前浏览器不支持复制图片到剪贴板");
  }
  const canvas = await renderReportCanvas(report, "image");
  const blob = await canvasToPngBlob(canvas);
  await navigator.clipboard.write([
    new ClipboardItem({
      "image/png": blob,
    }),
  ]);
}

export async function downloadProgressPdf(report: ProgressExportReport) {
  const { jsPDF } = await import("jspdf");
  const canvas = await renderReportCanvas(report, "pdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 8;
  const marginTop = 8;
  const marginBottom = 10;
  const usableW = pageW - marginX * 2;
  const usableH = pageH - marginTop - marginBottom;
  const imgW = usableW;
  const imgH = (canvas.height * imgW) / canvas.width;
  const pageCanvasH = (usableH / imgH) * canvas.height;
  let offset = 0;
  let page = 0;
  while (offset < canvas.height) {
    const sliceH = Math.min(pageCanvasH, canvas.height - offset);
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = canvas.width;
    pageCanvas.height = Math.ceil(sliceH);
    const ctx = pageCanvas.getContext("2d");
    if (!ctx) throw new Error("无法绘制 PDF 页面");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    ctx.drawImage(
      canvas,
      0,
      offset,
      canvas.width,
      sliceH,
      0,
      0,
      canvas.width,
      sliceH,
    );
    const data = pageCanvas.toDataURL("image/jpeg", 0.94);
    if (page > 0) pdf.addPage();
    const drawH = (sliceH * imgW) / canvas.width;
    pdf.addImage(data, "JPEG", marginX, marginTop, imgW, drawH);
    offset += sliceH;
    page += 1;
  }
  const total = page;
  for (let i = 0; i < total; i += 1) {
    pdf.setPage(i + 1);
    pdf.setDrawColor(196, 22, 28);
    pdf.setLineWidth(0.4);
    pdf.line(marginX, pageH - 6.5, pageW - marginX, pageH - 6.5);
    pdf.setFontSize(8);
    pdf.setTextColor(115);
    pdf.text("问卷发放 · 任务提交进展", marginX, pageH - 3.2);
    pdf.text(report.fileTag, pageW / 2, pageH - 3.2, { align: "center" });
    pdf.text(`${i + 1} / ${total}`, pageW - marginX, pageH - 3.2, {
      align: "right",
    });
  }
  pdf.save(exportFileName(report, "pdf"));
}

export async function exportCollectorProgress(
  kind: ProgressExportKind,
  items: CollectorProgressItem[],
  details: CollectorProgressDetail[],
) {
  const report = buildProgressExportReport(items, details);
  if (kind === "excel") await downloadProgressExcel(report);
  else if (kind === "image") await downloadProgressImage(report);
  else if (kind === "clipboard") await copyProgressImage(report);
  else await downloadProgressPdf(report);
}
