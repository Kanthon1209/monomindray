export interface AnalysisReportInput {
  generatedAt: string;
  filters: { label: string; value: string }[];
  hospitals: {
    name: string;
    city: string;
    customerLevel: string;
    stage: string;
    devices: number;
    models: string[];
  }[];
}
type Row = AnalysisReportInput["hospitals"][number];
const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
function summarize(rows: Row[]) {
  const installed = rows.filter((r) => r.devices > 0).length;
  const positive = rows.filter((r) => ["客户满意", "客户认可"].includes(r.stage)).length;
  return {
    total: rows.length,
    installed,
    positive,
    devices: rows.reduce((n, r) => n + r.devices, 0),
  };
}
function group(rows: Row[], key: (r: Row) => string[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows)
    for (const name of new Set(key(row))) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push(row);
    }
  return Array.from(groups, ([name, list]) => ({ name, ...summarize(list) })).sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name, "zh"),
  );
}
export async function buildAnalysisReportJpegPages(input: AnalysisReportInput) {
  const rows = input.hospitals;
  const { total, installed, devices, positive } = summarize(rows);
  const cities = group(rows, (r) => [r.city || "未填写"]);
  const levels = group(rows, (r) => [r.customerLevel || "未填写"]);
  const stages = group(rows, (r) => [r.stage || "未填写"]);
  const models = group(rows, (r) => r.models.map((m) => m.trim()).filter(Boolean));
  const canvas = document.createElement("canvas");
  const width = (canvas.width = 1240),
    height = (canvas.height = 1754);
  const ctx = canvas.getContext("2d")!;
  const pages: { bytes: Uint8Array; width: number; height: number }[] = [];
  const ink = "#132742",
    gray = "#556981",
    red = "#bc1934",
    teal = "#09796e",
    paper = "#f2f5f9";
  let y = 0;
  const rect = (x: number, top: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, top, w, h);
  };
  const font = (size: number, bold = false) => {
    ctx.font = (bold ? "bold " : "") + size + 'px "Microsoft YaHei", "PingFang SC", sans-serif';
  };
  function text(
    value: string | number,
    x: number,
    top: number,
    size = 22,
    color = ink,
    bold = false,
    max = 1100,
  ) {
    font(size, bold);
    ctx.fillStyle = color;
    ctx.fillText(String(value), x, top, max);
  }
  function lines(value: string, w: number, size: number) {
    font(size);
    let line = "";
    const result: string[] = [];
    for (const ch of value) {
      if (line && ctx.measureText(line + ch).width > w) {
        result.push(line);
        line = "";
      }
      line += ch;
    }
    return [...result, line];
  }
  const date = input.generatedAt;
  function start(title: string) {
    rect(0, 0, width, height, "white");
    rect(0, 0, width, 12, red);
    text("Mindray   /   安徽客户分析", 64, 75, 24, red, true);
    text(date, 800, 75, 19, gray, false, 375);
    text(title, 64, 164, 48, ink, true);
    rect(64, 1662, 1112, 2, "#dde4ed");
    text("迈瑞客户信息平台    /    数据看板", 64, 1712, 19, gray);
    text(String(pages.length + 1).padStart(2, "0"), 1120, 1712, 22, ink, true);
    y = 216;
  }
  async function finish() {
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("报告生成失败"))),
        "image/jpeg",
        0.92,
      ),
    );
    pages.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width, height });
  }
  start("客户覆盖与装机分析");
  const metrics = [
    ["档案客户", total + " 家"],
    ["设备总数", devices + " 台"],
    ["装机客户占比", pct(installed, total)],
    ["满意及以上占比", pct(positive, total)],
  ];
  metrics.forEach(([name, value], i) => {
    const x = 64 + i * 282;
    rect(x, y, 266, 146, i ? paper : red);
    text(name, x + 22, y + 45, 22, i ? gray : "white");
    text(value, x + 22, y + 109, 42, i ? ink : "white", true, 220);
  });
  y += 216;
  function heading(title: string) {
    rect(64, y - 24, 7, 28, red);
    text(title, 86, y, 28, ink, true);
    y += 54;
  }
  heading("区域分布  /  客户数前八位");
  cities.slice(0, 8).forEach((c, i) => {
    text(c.name, 66, y, 22, ink, false, 172);
    rect(256, y - 18, 655, 17, paper);
    rect(256, y - 18, (655 * c.total) / cities[0].total, 17, i ? teal : red);
    text(c.total + " 家", 943, y, 22, ink, true, 105);
    text(pct(c.total, total), 1070, y, 21, gray);
    y += 54;
  });
  if (!total) {
    text("当前筛选范围内暂无客户，请调整筛选后重新导出。", 64, y);
    y += 70;
  }
  y += 38;
  if (total) {
    heading("主要发现与跟进建议");
    const gap = cities
      .filter((c) => c.name !== "未填写")
      .sort((a, b) => b.total - b.installed - (a.total - a.installed))[0];
    const missing = rows.filter((r) => r.devices > 0 && !r.models.some((m) => m.trim())).length;
    const top = cities.find((c) => c.name !== "未填写");
    const insights = [
      top
        ? `${top.name}档案客户最多，共 ${top.total} 家，占样本的 ${pct(top.total, total)}。其中 ${top.installed} 家已装机，装机率 ${pct(top.installed, top.total)}。`
        : "所有客户均缺少城市信息，建议先补齐所在城市。",
      `已装机 ${installed} 家，${installed ? "平均每家 " + (devices / installed).toFixed(1) + " 台，" : ""}另有 ${total - installed} 家无装机记录。` +
        (gap && gap.total > gap.installed
          ? `建议优先核对${gap.name}的 ${gap.total - gap.installed} 家无装机记录客户。`
          : ""),
      `客户满意和客户认可合计 ${positive} 家，占全部档案的 ${pct(positive, total)}。有 ${rows.filter((r) => r.stage === "未填写").length} 家阶段未填写，建议在回访时核实。`,
      missing
        ? `有 ${missing} 家已装机客户缺少机型信息，建议补齐后再评估各机型覆盖情况。`
        : "已装机档案中没有缺失机型的记录。",
    ];
    for (const [i, note] of insights.entries()) {
      text("0" + (i + 1), 66, y, 22, red, true);
      for (const line of lines(note, 1030, 23)) {
        text(line, 124, y, 23);
        y += 38;
      }
      y += 14;
    }
  }
  y += 30;
  heading("统计范围");
  for (const line of lines(
    input.filters.map((f) => f.label + " · " + f.value).join("     /     "),
    1100,
    21,
  )) {
    if (y > 1610) {
      await finish();
      start("统计范围（续）");
    }
    text(line, 64, y, 21, gray);
    y += 36;
  }
  await finish();
  if (!total) return pages;
  async function table(
    title: string,
    columns: string[],
    widths: number[],
    data: string[][],
    note: string,
  ) {
    const header = () => {
      rect(64, y, 1112, 54, ink);
      let x = 80;
      columns.forEach((v, i) => {
        text(v, x, y + 36, 20, "white", true, widths[i] - 20);
        x += widths[i];
      });
      y += 54;
    };
    if (y > 1450) {
      await finish();
      start("覆盖分析（续）");
    }
    heading(title);
    text(note, 64, y - 12, 19, gray);
    y += 14;
    header();
    for (const [i, row] of data.entries()) {
      const cells = row.map((v, k) => lines(v, widths[k] - 26, 20));
      const h = 24 + 30 * Math.max(...cells.map((c) => c.length));
      if (y + h > 1630) {
        await finish();
        start(title + "（续）");
        header();
      }
      if (i % 2 === 0) rect(64, y, 1112, h, paper);
      let x = 80;
      cells.forEach((cell, k) => {
        cell.forEach((line, j) => text(line, x, y + 34 + j * 30, 20, k ? gray : ink));
        x += widths[k];
      });
      y += h;
    }
    y += 62;
  }
  const breakdown = (title: string, label: string, data: typeof cities) =>
    table(
      title,
      [label, "客户数", "样本占比", "装机客户", "装机率", "设备数", "满意及以上"],
      [264, 122, 150, 150, 134, 122, 170],
      data.map((c) => [
        c.name,
        String(c.total),
        pct(c.total, total),
        String(c.installed),
        pct(c.installed, c.total),
        String(c.devices),
        pct(c.positive, c.total),
      ]),
      "装机率与满意及以上占比均以本行客户数为分母。无装机记录不代表实际未装机。",
    );
  start("区域覆盖");
  await breakdown("各城市装机与客户阶段", "城市", cities);
  await finish();
  start("客户结构");
  await breakdown("阶段分布", "客户阶段", stages);
  await breakdown("等级分布", "客户等级", levels);
  if (models.length)
    await table(
      "机型覆盖前十位",
      ["机型", "覆盖客户", "样本占比"],
      [700, 210, 202],
      models.slice(0, 10).map((m) => [m.name, String(m.total), pct(m.total, total)]),
      "同一客户同一机型只计一次。客户可有多种机型，各项占比不可相加。",
    );
  await finish();
  start("客户明细");
  await table(
    "档案清单  /  " + total + " 家",
    ["序号", "客户名称", "城市", "等级", "阶段", "设备数"],
    [86, 446, 166, 116, 182, 116],
    rows.map((r, i) => [
      String(i + 1),
      r.name,
      r.city || "—",
      r.customerLevel || "—",
      r.stage,
      String(r.devices),
    ]),
    "按看板筛选范围列出全部客户。设备数为客户档案记录的总台数。",
  );
  await finish();
  canvas.width = 0;
  return pages;
}
