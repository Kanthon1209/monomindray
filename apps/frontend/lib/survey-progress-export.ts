import type {
  CollectorProgressDetail,
  CollectorProgressItem,
} from "@/lib/business";
import { formatShanghaiDateTime } from "@/lib/datetime";

const ACCENT = "#c4161c";
const FILE_STEM = "问卷发放-任务提交进展";

export type ProgressExportKind = "pdf" | "excel" | "image";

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
};

function pct(rate: number) {
  return `${(rate * 100).toFixed(1)}%`;
}

function fmtTime(value?: string) {
  if (!value) return "";
  const full = formatShanghaiDateTime(value);
  // Drop seconds for denser export tables (mockup style).
  return full.length >= 16 ? full.slice(0, 16) : full;
}

function shanghaiNowLabel() {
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
  return `${get("year")}/${get("month")}/${get("day")} ${get("hour")}:${get("minute")}`;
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
  return { people, total, detail, exportedAt: shanghaiNowLabel() };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  待审: { bg: "#fdf3cf", fg: "#8a6d00" },
  待审核: { bg: "#fdf3cf", fg: "#8a6d00" },
  已通过: { bg: "#dcf5df", fg: "#1d7a3a" },
  驳回: { bg: "#ffe1de", fg: "#b3261e" },
  已驳回: { bg: "#ffe1de", fg: "#b3261e" },
  未提交: { bg: "#dceeff", fg: "#0b5cad" },
  可继续: { bg: "#e8e4fa", fg: "#5b4bb5" },
};

function badge(label: string) {
  if (!label || label === "—") {
    return '<span style="color:#9a9a9a">—</span>';
  }
  const st = STATUS_STYLE[label] || { bg: "#eee", fg: "#333" };
  return `<span style="display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap;background:${st.bg};color:${st.fg}">${escapeHtml(label)}</span>`;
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
        `<div style="flex:1;background:#f9f8f7;border-radius:10px;padding:6px 12px"><div style="font-size:12px;color:#737373">${k}</div><div style="font-size:18px;font-weight:700;font-variant-numeric:tabular-nums">${v}</div></div>`,
    )
    .join("");

  const half = Math.ceil(report.people.length / 2);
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
          `<th style="background:#f9f8f7;color:#525252;font-weight:600;text-align:${i ? "right" : "left"};padding:5px 8px;border-bottom:1px solid #e5e5e5;white-space:nowrap">${c}</th>`,
      )
      .join("");
    const body = rows
      .map((p) => {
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
        return (
          "<tr>" +
          vals
            .map(
              (v, i) =>
                `<td style="padding:3px 8px;border-bottom:1px solid #eee;text-align:${i ? "right" : "left"};font-variant-numeric:tabular-nums;${i === 0 ? "font-weight:600" : ""}">${v}</td>`,
            )
            .join("") +
          "</tr>"
        );
      })
      .join("");
    return `<table style="width:100%;border-collapse:collapse;font-size:11.5px"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  };
  const totalBar = `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px 22px;align-items:center;background:#fdf2f2;border-top:2px solid ${ACCENT};border-radius:0 0 8px 8px;padding:8px 12px;font-size:12px"><b>合计（${report.people.length} 位采集员）</b>${[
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
        `<span style="color:#525252">${k} <b style="color:#1f1f1f;font-variant-numeric:tabular-nums">${v}</b></span>`,
    )
    .join("")}</div>`;

  let prev = "";
  const detailRows = report.detail
    .map((r, i) => {
      const first = r.collector !== prev;
      prev = r.collector;
      return `<tr style="${first ? "border-top:1px solid #d4d4d4" : ""}"><td style="padding:3px 8px;border-bottom:1px solid #eee;color:#8a8a8a">${i + 1}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;font-weight:600">${first ? escapeHtml(r.collector) : ""}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;white-space:nowrap">${escapeHtml(r.campaign)}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;color:#8a8a8a;white-space:nowrap">${escapeHtml(r.template)}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;white-space:nowrap">${r.hospital ? escapeHtml(r.hospital) : '<span style="color:#8a8a8a">—</span>'}</td><td style="padding:3px 8px;border-bottom:1px solid #eee">${badge(r.progress)}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;font-variant-numeric:tabular-nums;white-space:nowrap">${r.submittedAt || '<span style="color:#8a8a8a">—</span>'}</td><td style="padding:3px 8px;border-bottom:1px solid #eee">${badge(r.review)}</td><td style="padding:3px 8px;border-bottom:1px solid #eee;font-variant-numeric:tabular-nums;white-space:nowrap">${r.reviewedAt || '<span style="color:#8a8a8a">—</span>'}</td></tr>`;
    })
    .join("");

  const note =
    "说明：「分到 / 未提交」不含「自选医院」提交后自动生成的空闲任务，该项单独记为「可继续」；提交率 = 已提交 ÷ 分到。医院 / 客户取任务绑定的医院，未提交的自选医院任务尚未绑定医院，显示为「—」。";

  const pageBreak = kind === "pdf" ? "page-break-before:always" : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;font-family:"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",Arial,sans-serif;color:#1f1f1f;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{background:#fff;padding:${kind === "pdf" ? "0" : "36px 40px 28px"};${kind === "image" ? "width:1400px" : ""}}
</style></head><body><div class="page" id="export-root">
<div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid ${ACCENT};padding-bottom:8px;margin-bottom:10px">
  <div style="display:flex;align-items:center;gap:10px">
    <div style="width:30px;height:30px;border-radius:7px;background:${ACCENT};color:#fff;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center">M</div>
    <div>
      <div style="font-size:22px;font-weight:700">问卷发放 · 任务提交进展</div>
      <div style="font-size:12px;color:#737373;margin-top:3px">迈瑞客户信息平台 · 按采集员统计所有人的任务提交进展</div>
    </div>
  </div>
  <div style="font-size:12px;color:#737373;text-align:right;line-height:1.7">导出时间：${escapeHtml(report.exportedAt)}（北京时间）<br>数据来源：问卷发放 · 进度页<br>格式：${kind === "pdf" ? "PDF" : "图片"}</div>
</div>
<div style="display:flex;gap:10px;margin-bottom:12px">${kpis}</div>
<h2 style="font-size:15px;margin:12px 0 6px;font-weight:700">一、采集员汇总<span style="font-weight:400;font-size:12px;color:#737373;margin-left:8px">与「进度」页每位采集员的统计一致</span></h2>
<div style="display:flex;gap:24px"><div style="flex:1">${summaryTable(left)}</div><div style="flex:1">${summaryTable(right)}</div></div>
${totalBar}
<h2 style="font-size:15px;margin:18px 0 6px;font-weight:700;${pageBreak}">二、任务明细<span style="font-weight:400;font-size:12px;color:#737373;margin-left:8px">每条任务一行，按采集员分组</span></h2>
<table style="width:100%;border-collapse:collapse;font-size:11.5px">
<thead><tr>${["序号","采集员","发放标题（任务）","模板","医院 / 客户","提交进展","提交时间","审核状态","审核时间"].map((c)=>`<th style="background:#f9f8f7;color:#525252;font-weight:600;text-align:left;padding:5px 8px;border-bottom:1px solid #e5e5e5;white-space:nowrap">${c}</th>`).join("")}</tr></thead>
<tbody>${detailRows}</tbody>
</table>
<div style="margin-top:14px;font-size:11px;color:#8a8a8a">${escapeHtml(note)}</div>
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
  // Wait fonts/layout.
  await new Promise((r) => setTimeout(r, 80));
  const root = host.querySelector("#export-root") as HTMLElement;
  return { host, root };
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
    `导出时间：${report.exportedAt}（北京时间）    数据来源：问卷发放 · 进度页`;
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
    `导出时间：${report.exportedAt}（北京时间）    数据来源：问卷发放 · 进度页`;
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
    待审: "FFFDF3CF",
    待审核: "FFFDF3CF",
    已通过: "FFDCF5DF",
    驳回: "FFFFE1DE",
    已驳回: "FFFFE1DE",
    未提交: "FFDCEEFF",
    可继续: "FFE8E4FA",
  };
  const fontMap: Record<string, string> = {
    待审: "FF8A6D00",
    待审核: "FF8A6D00",
    已通过: "FF1D7A3A",
    驳回: "FFB3261E",
    已驳回: "FFB3261E",
    未提交: "FF0B5CAD",
    可继续: "FF5B4BB5",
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
    `${FILE_STEM}.xlsx`,
  );
}

export async function downloadProgressImage(report: ProgressExportReport) {
  const html2canvas = (await import("html2canvas")).default;
  const html = buildReportHtml(report, "image");
  const { host, root } = await renderHost(html, 1400);
  try {
    const canvas = await html2canvas(root, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
      logging: false,
    });
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    );
    if (!blob) throw new Error("生成图片失败");
    triggerDownload(blob, `${FILE_STEM}.png`);
  } finally {
    host.remove();
  }
}

export async function downloadProgressPdf(report: ProgressExportReport) {
  const html2canvas = (await import("html2canvas")).default;
  const { jsPDF } = await import("jspdf");
  const html = buildReportHtml(report, "pdf");
  // Landscape A4 content width ~ about 1120 CSS px at 96dpi for readable tables.
  const { host, root } = await renderHost(html, 1120);
  try {
    const canvas = await html2canvas(root, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
      logging: false,
    });
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const marginX = 10;
    const marginTop = 9;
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
      const data = pageCanvas.toDataURL("image/jpeg", 0.92);
      if (page > 0) pdf.addPage();
      const drawH = (sliceH * imgW) / canvas.width;
      pdf.addImage(data, "JPEG", marginX, marginTop, imgW, drawH);
      pdf.setFontSize(9);
      pdf.setTextColor(136);
      pdf.text("问卷发放 · 任务提交进展", marginX, pageH - 4);
      pdf.text(
        `${page + 1}`,
        pageW - marginX,
        pageH - 4,
        { align: "right" },
      );
      offset += sliceH;
      page += 1;
    }
    // Fix page numbers after we know total.
    const total = page;
    for (let i = 0; i < total; i += 1) {
      pdf.setPage(i + 1);
      pdf.setFillColor(255, 255, 255);
      pdf.rect(pageW - marginX - 20, pageH - 7, 20, 5, "F");
      pdf.setFontSize(9);
      pdf.setTextColor(136);
      pdf.text(`${i + 1} / ${total}`, pageW - marginX, pageH - 4, {
        align: "right",
      });
    }
    pdf.save(`${FILE_STEM}.pdf`);
  } finally {
    host.remove();
  }
}

export async function exportCollectorProgress(
  kind: ProgressExportKind,
  items: CollectorProgressItem[],
  details: CollectorProgressDetail[],
) {
  const report = buildProgressExportReport(items, details);
  if (kind === "excel") await downloadProgressExcel(report);
  else if (kind === "image") await downloadProgressImage(report);
  else await downloadProgressPdf(report);
}
