import type { ProgressExportReport } from "./survey-progress-export";

const WIDTH = 1200;
const A4_HEIGHT = Math.floor((WIDTH * 210) / 297);
const PAD = 40;
const INNER = WIDTH - PAD * 2;
const RED = "#c4161c";
const INK = "#18263b";
const MUTED = "#55677e";
const LINE = "#e3e9ef";
const GREEN = "#08785e";
export const progressStatusColors: Record<string, string> = {
  已通过: GREEN,
  待审: "#995700",
  待审核: "#995700",
  驳回: RED,
  已驳回: RED,
  未提交: MUTED,
};

export function progressMetrics(report: ProgressExportReport) {
  const t = report.total;
  return [
    ["采集员", report.people.length, `发放数  ${t.campaigns}`],
    ["分到任务", t.assigned, ""],
    ["已提交", t.submitted, `未提交  ${t.inProgress}`],
    ["已通过", t.approved, `待审  ${t.pending}    驳回  ${t.rejected}`],
  ] as const;
}

export function progressHeaders(summary: boolean) {
  return summary
    ? [
        "采集员",
        "发放数",
        "分到",
        "已提交",
        "待审",
        "已通过",
        "驳回",
        "未提交",
        "提交率",
      ]
    : [
        "序号",
        "采集员",
        "发放标题",
        "模板",
        "医院 / 客户",
        "提交进展",
        "提交时间",
        "审核状态",
        "审核时间",
      ];
}

type Draw = (y: number) => void;

// Measure once in logical pixels. PDF pages share a reusable canvas.
export function* progressCanvases(
  report: ProgressExportReport,
  paged: boolean,
) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法绘制报表");
  const ctx = context;
  function font(size: number, bold: boolean) {
    ctx.font = `${bold ? 700 : 400} ${size}px Arial, "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  function text(
    value: string | number,
    x: number,
    y: number,
    size = 15,
    color = INK,
    bold = false,
    align: CanvasTextAlign = "left",
    width = INNER,
  ) {
    font(size, bold);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(String(value), x, y, width);
  }
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    radius = 0,
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }
  function wrap(value: string, width: number, bold: boolean) {
    font(15, bold);
    const lines = [];
    let line = "";
    for (const char of value || "—") {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    return [...lines, line];
  }
  function rate(
    value: number,
    x: number,
    y: number,
    width: number,
    color: string,
    track = "#dee6ee",
  ) {
    rect(x, y - 4, width, 8, track, 4);
    if (value > 0) rect(x, y - 4, width * Math.min(value, 1), 8, color, 4);
  }
  const barColor = paged ? RED : GREEN;

  const pages: Array<Array<() => void>> = [];
  let y = 0;
  const bottom = paged ? A4_HEIGHT - 68 : Infinity;
  function add(height: number, draw: Draw) {
    const top = y;
    pages[pages.length - 1].push(() => draw(top));
    y += height;
  }
  function startPage() {
    pages.push([]);
    y = 32;
    add(74, (top) => {
      rect(PAD, top, 5, 46, RED, 2);
      text("迈瑞客户信息平台   /   问卷发放", 60, top + 6, 14, RED, true);
      text("任务提交进展", 59, top + 36, 28, INK, true);
      text(
        `${report.exportedAt}  北京时间`,
        WIDTH - PAD,
        top + 32,
        15,
        MUTED,
        false,
        "right",
      );
    });
  }
  startPage();
  const t = report.total;
  add(142, (top) => {
    rect(PAD, top, INNER, 126, paged ? "#fdf2f2" : "#f1f5f9", 14);
    if (paged) {
      const fade = ctx.createLinearGradient(PAD, top, PAD + 288, top + 126);
      fade.addColorStop(0, RED);
      fade.addColorStop(1, "#9f1239");
      ctx.fillStyle = fade;
      ctx.beginPath();
      ctx.roundRect(PAD, top, 288, 126, 14);
      ctx.fill();
    } else {
      rect(PAD, top, 288, 126, INK, 14);
    }
    text("整体提交率", 64, top + 26, 15, "#d6e2ee");
    text(`${(t.rate * 100).toFixed(1)}%`, 62, top + 64, 40, "#ffffff", true);
    rate(
      t.rate,
      64,
      top + 101,
      240,
      paged ? "#ffffff" : "#47c9ae",
      paged ? "rgba(255,255,255,0.35)" : "#dee6ee",
    );
    const metrics = progressMetrics(report);
    metrics.forEach(([label, value, sub], i) => {
      const x = 358 + i * 206;
      if (i) rect(x - 30, top + 22, 1, 82, paged ? "#f3c4c6" : "#d6dfe9");
      text(label, x, top + 26, 15, MUTED);
      text(value, x, top + 62, 32, i === 2 ? barColor : INK, true, "left", 148);
      if (sub) text(sub, x, top + 100, 14, MUTED, false, "left", 160);
    });
  });

  function table(summary: boolean) {
    const labels = progressHeaders(summary);
    const widths = summary
      ? [210, 100, 100, 100, 90, 100, 90, 100, 230]
      : [54, 104, 200, 142, 206, 96, 111, 96, 111];
    const count = summary ? report.people.length : report.detail.length;
    function header(continued: boolean) {
      add(94, (top) => {
        text(summary ? "01" : "02", PAD, top + 27, 18, RED, true);
        text(
          (summary ? "采集员汇总" : "任务明细") + (continued ? "（续）" : ""),
          74,
          top + 27,
          20,
          INK,
          true,
        );
        text(
          summary ? `${count} 位采集员` : `${count} 条任务`,
          WIDTH - PAD,
          top + 27,
          14,
          MUTED,
          false,
          "right",
        );
        rect(PAD, top + 54, INNER, 40, paged ? "#fdf2f2" : "#e9eff5", 6);
        let x = PAD;
        labels.forEach((label, i) => {
          const left = summary ? !i : i >= 1 && i <= 4;
          text(
            label,
            x + (left ? 12 : widths[i] / 2),
            top + 74,
            14,
            MUTED,
            true,
            left ? "left" : "center",
          );
          x += widths[i];
        });
      });
    }
    header(false);
    function row(values: string[], index: number, ratio?: number) {
      const total = summary && index === count;
      const cells = values.map((value, i) => {
        if (!summary && (i === 6 || i === 8)) return value.split(" ");
        return wrap(value, widths[i] - 24, i === (summary ? 0 : 1) || total);
      });
      // Only exceptionally long text that exceeds a whole page needs splitting.
      const maxLines = Math.floor((bottom - 106 - 94 - 14) / 21);
      const lines = Math.max(...cells.map((cell) => cell.length));
      if (lines > maxLines) {
        for (let start = 0; start < lines; start += maxLines) {
          drawRow(
            cells.map((cell) =>
              cell.length > maxLines
                ? cell.slice(start, start + maxLines)
                : cell,
            ),
          );
        }
      } else {
        drawRow(cells);
      }
      function drawRow(cells: string[][]) {
        const height = Math.max(
          summary ? 42 : 52,
          Math.max(...cells.map((c) => c.length)) * 21 + 14,
        );
        if (y + height > bottom) {
          startPage();
          header(true);
        }
        add(height, (top) => {
          const mid = top + height / 2;
          rect(
            PAD,
            top,
            INNER,
            height,
            total
              ? paged
                ? "#fdf2f2"
                : "#eaf7f4"
              : index % 2
                ? "#f8fafc"
                : "#ffffff",
          );
          rect(PAD, top + height - 1, INNER, 1, LINE);
          let x = PAD;
          cells.forEach((lines, i) => {
            const w = widths[i];
            const center = x + w / 2;
            if (i === 8 && ratio !== undefined) {
              rate(ratio, x + 18, mid, 112, barColor);
              text(values[i], x + w - 14, mid, 15, barColor, true, "right", 76);
            } else if (!summary && (i === 5 || i === 7) && values[i] !== "—") {
              const color = progressStatusColors[values[i]] || MUTED;
              rect(center - 36, mid - 13, 72, 26, color + "14", 13);
              text(values[i], center, mid, 14, color, true, "center", 66);
            } else {
              const left = summary ? !i : i >= 1 && i <= 4;
              const bold =
                total || i === (summary ? 0 : 1) || (summary && i === 3);
              lines.forEach((line, j) => {
                const secondary =
                  !summary && (i === 0 || i === 3 || (j > 0 && i >= 6));
                text(
                  line,
                  left ? x + 12 : center,
                  mid + (j - (lines.length - 1) / 2) * 21,
                  secondary ? 14 : 15,
                  secondary || line === "—" ? MUTED : INK,
                  bold,
                  left ? "left" : "center",
                  w - 16,
                );
              });
            }
            x += w;
          });
        });
      }
    }
    if (summary) {
      [...report.people, t].forEach((p, i) =>
        row(
          [
            p.name,
            p.campaigns,
            p.assigned,
            p.submitted,
            p.pending,
            p.approved,
            p.rejected,
            p.inProgress,
            `${(p.rate * 100).toFixed(1)}%`,
          ].map(String),
          i,
          p.rate,
        ),
      );
    } else {
      report.detail.forEach((d, i) =>
        row(
          [
            String(i + 1),
            d.collector,
            d.campaign,
            d.template,
            d.hospital,
            d.progress,
            d.submittedAt || "—",
            d.review,
            d.reviewedAt || "—",
          ],
          i,
        ),
      );
    }
  }
  table(true);
  if (report.detail.length) {
    if (paged) startPage();
    else y += 24;
    table(false);
  }
  const height = paged ? A4_HEIGHT : y + 84;
  const scale = Math.min(
    2,
    32000 / height,
    Math.sqrt(64000000 / (WIDTH * height)),
  );
  if (scale < 0.75) throw new Error("数据量较大，请导出 PDF");
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";
  for (const [i, draws] of pages.entries()) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, height);
    draws.forEach((draw) => draw());
    text(
      "提交率 = 已提交 ÷ 分到。未绑定医院显示为「—」。",
      PAD,
      height - 34,
      13,
      MUTED,
    );
    text(
      `${report.fileTag}${paged ? `     ${i + 1} / ${pages.length}` : ""}`,
      WIDTH - PAD,
      height - 34,
      13,
      MUTED,
      false,
      "right",
    );
    yield canvas;
  }
}

const COMPACT_ROW = 52;

/** Two collectors per row, with the same totals and status counts as the full report. */
export function* compactProgressCanvases(report: ProgressExportReport) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法绘制报表");
  const ctx = context;
  const scale = 2;
  canvas.width = WIDTH * scale;
  canvas.height = A4_HEIGHT * scale;
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";

  function font(size: number, bold: boolean) {
    ctx.font = `${bold ? 700 : 400} ${size}px Arial, "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  function text(
    value: string | number,
    x: number,
    y: number,
    size: number,
    color: string,
    bold = false,
    align: CanvasTextAlign = "left",
    width?: number,
  ) {
    font(size, bold);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    const label = String(value);
    if (width && ctx.measureText(label).width > width) {
      let cut = label;
      while (cut && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
      ctx.fillText(cut ? `${cut}…` : "", x, y);
      return;
    }
    ctx.fillText(label, x, y);
  }
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    radius = 0,
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }
  function bar(
    value: number,
    x: number,
    y: number,
    width: number,
    fill = RED,
    track = "#f3d0d2",
  ) {
    rect(x, y - 4, width, 8, track, 4);
    if (value > 0) rect(x, y - 4, width * Math.min(value, 1), 8, fill, 4);
  }

  const gap = 28;
  const colW = (INNER - gap) / 2;
  const overviewTop = 112;
  const rowsTop = overviewTop + 142;
  const foot = 36;
  const rowsPerCol = Math.floor((A4_HEIGHT - rowsTop - foot) / COMPACT_ROW);
  const perPage = Math.max(rowsPerCol * 2, 2);
  const people = report.people;
  const pageCount = Math.max(1, Math.ceil(people.length / perPage));
  const t = report.total;
  function overview(top: number) {
    rect(PAD, top, INNER, 126, "#fdf2f2", 14);
    const fade = ctx.createLinearGradient(PAD, top, PAD + 288, top + 126);
    fade.addColorStop(0, RED);
    fade.addColorStop(1, "#9f1239");
    ctx.fillStyle = fade;
    ctx.beginPath();
    ctx.roundRect(PAD, top, 288, 126, 14);
    ctx.fill();
    text("整体提交率", 64, top + 26, 15, "#d6e2ee");
    text(`${(t.rate * 100).toFixed(1)}%`, 62, top + 64, 40, "#ffffff", true);
    bar(t.rate, 64, top + 101, 240, "#ffffff", "rgba(255,255,255,0.35)");
    const metrics = [
      ["采集员", report.people.length, `发放数  ${t.campaigns}`],
      ["分到任务", t.assigned, ""],
      ["已提交", t.submitted, `未提交  ${t.inProgress}`],
      ["已通过", t.approved, `待审  ${t.pending}    驳回  ${t.rejected}`],
    ] as const;
    metrics.forEach(([label, value, sub], i) => {
      const x = 358 + i * 206;
      if (i) rect(x - 30, top + 22, 1, 82, "#f3c4c6");
      text(label, x, top + 26, 15, MUTED);
      text(value, x, top + 62, 32, i === 2 ? RED : INK, true, "left", 148);
      if (sub) text(sub, x, top + 100, 14, MUTED, false, "left", 160);
    });
  }

  for (let page = 0; page < pageCount; page += 1) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, A4_HEIGHT);
    const banner = ctx.createLinearGradient(PAD, 22, WIDTH - PAD, 92);
    banner.addColorStop(0, RED);
    banner.addColorStop(1, "#9f1239");
    ctx.fillStyle = banner;
    ctx.beginPath();
    ctx.roundRect(PAD, 22, INNER, 78, 14);
    ctx.fill();
    text("迈瑞客户信息平台   /   问卷发放", 58, 40, 13, "rgba(255,255,255,0.86)", true);
    text(
      page ? "任务提交进展 · 精简（续）" : "任务提交进展 · 精简",
      57,
      66,
      22,
      "#ffffff",
      true,
    );
    text(
      `${report.exportedAt}  北京时间`,
      WIDTH - PAD - 16,
      52,
      13,
      "rgba(255,255,255,0.9)",
      false,
      "right",
    );

    overview(overviewTop);

    const slice = people.slice(page * perPage, (page + 1) * perPage);
    const leftCount = Math.min(rowsPerCol, Math.ceil(slice.length / 2));
    const facts = (person: (typeof people)[number]) =>
      [
        ["发放", person.campaigns],
        ["分到", person.assigned],
        ["已提交", person.submitted],
        ["未提交", person.inProgress],
        ["待审", person.pending],
        ["已通过", person.approved],
        ["驳回", person.rejected],
      ] as const;
    slice.forEach((person, index) => {
      const col = index < leftCount ? 0 : 1;
      const row = index < leftCount ? index : index - leftCount;
      const x = PAD + col * (colW + gap);
      const y = rowsTop + row * COMPACT_ROW;
      if (row % 2 === 0) rect(x - 8, y, colW + 8, COMPACT_ROW, "#fdf2f2");
      text(person.name, x, y + 16, 14, INK, true, "left", 96);
      text(
        `${person.submitted}/${person.assigned}`,
        x + 104,
        y + 16,
        12,
        MUTED,
        false,
        "left",
        58,
      );
      bar(person.rate, x + 166, y + 16, colW - 230);
      text(`${(person.rate * 100).toFixed(0)}%`, x + colW - 8, y + 16, 13, RED, true, "right", 44);
      let factX = x;
      facts(person).forEach(([label, value]) => {
        text(label, factX, y + 36, 11, MUTED);
        font(11, true);
        const labelW = ctx.measureText(label).width;
        text(value, factX + labelW + 3, y + 36, 11, label === "已提交" ? RED : INK, true);
        font(11, true);
        factX += labelW + ctx.measureText(String(value)).width + 16;
      });
    });
    if (!slice.length) {
      text("暂无采集员", PAD, rowsTop + 20, 14, MUTED);
    }
    text("提交率 = 已提交 ÷ 分到", PAD, A4_HEIGHT - 22, 12, MUTED);
    text(
      `${report.fileTag}     ${page + 1} / ${pageCount}`,
      WIDTH - PAD,
      A4_HEIGHT - 22,
      12,
      MUTED,
      false,
      "right",
    );
    yield canvas;
  }
}
