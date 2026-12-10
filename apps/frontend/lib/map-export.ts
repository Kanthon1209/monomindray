/** Client-side helpers for dashboard map / analysis exports. */

export type MapImageFormat = "png" | "jpeg";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadText(text: string, filename: string, mime: string) {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(",", 2);
  const mimeMatch = /data:([^;]+)/.exec(header || "");
  const mime = mimeMatch?.[1] || "application/octet-stream";
  const binary = atob(data || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function copyPngDataUrlToClipboard(dataUrl: string): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("当前浏览器不支持图片复制到剪切板");
  }
  const blob = dataUrlToBlob(dataUrl);
  const pngBlob =
    blob.type === "image/png"
      ? blob
      : new Blob([await blob.arrayBuffer()], { type: "image/png" });
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": pngBlob }),
  ]);
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

/** Local Asia/Shanghai-friendly timestamp for filenames (box already uses that zone). */
export function exportTimestamp(d = new Date()): string {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

export function stampFilename(prefix: string, ext: string): string {
  return `${prefix}-${exportTimestamp()}.${ext}`;
}

/** Minimal single/multi-page PDF that embeds PNG or JPEG images as full pages. */
export function buildImagePdf(
  pages: Array<{
    bytes: Uint8Array;
    width: number;
    height: number;
    format: "PNG" | "JPEG";
  }>,
): Blob {
  if (pages.length === 0) {
    throw new Error("PDF 至少需要一页");
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let size = 0;

  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    size += bytes.length;
  };

  push("%PDF-1.4\n");

  const addObject = (index: number, body: string | Uint8Array[]) => {
    offsets[index] = size;
    push(`${index} 0 obj\n`);
    if (typeof body === "string") {
      push(body);
    } else {
      for (const b of body) push(b);
    }
    push("\nendobj\n");
  };

  const kids: string[] = [];
  let nextObj = 3; // 1=catalog, 2=pages

  const pageObjs: Array<{
    pageObj: number;
    contentObj: number;
    imageObj: number;
    width: number;
    height: number;
    format: "PNG" | "JPEG";
    bytes: Uint8Array;
  }> = [];

  for (const page of pages) {
    const imageObj = nextObj++;
    const contentObj = nextObj++;
    const pageObj = nextObj++;
    pageObjs.push({ ...page, imageObj, contentObj, pageObj });
    kids.push(`${pageObj} 0 R`);
  }

  addObject(
    1,
    "<< /Type /Catalog /Pages 2 0 R >>",
  );
  addObject(
    2,
    `<< /Type /Pages /Count ${pageObjs.length} /Kids [${kids.join(" ")}] >>`,
  );

  for (const page of pageObjs) {
    const { width, height, format, bytes, imageObj, contentObj, pageObj } =
      page;
    // Fit image to A4-ish page keeping aspect ratio; use image pixel size as page size (pt≈px).
    const pageW = width;
    const pageH = height;

    if (format === "JPEG") {
      addObject(imageObj, [
        encoder.encode(
          `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`,
        ),
        bytes,
        encoder.encode("\nendstream"),
      ]);
    } else {
      // PNG via Flate/DCT is complex; store as raw PNG with /Filter /FlateDecode only works for raw.
      // Use DeviceRGB + identity by converting? Simpler path: callers pass JPEG for PDF pages.
      // Fallback: embed PNG with /Filter /DCTDecode is wrong. Use soft mask-less PNG via
      // /Filter /FlateDecode requires deflated raw samples. Convert PNG→JPEG here instead.
      throw new Error("buildImagePdf PNG embedding requires JPEG pages; convert first");
    }

    const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(content);
    addObject(contentObj, [
      encoder.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      encoder.encode("\nendstream"),
    ]);

    addObject(
      pageObj,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>`,
    );
  }

  const xrefStart = size;
  push(`xref\n0 ${nextObj}\n`);
  push("0000000000 65535 f \n");
  for (let i = 1; i < nextObj; i += 1) {
    push(`${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${nextObj} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`,
  );

  // Concatenate
  const out = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return new Blob([out], { type: "application/pdf" });
}

export async function jpegBytesFromDataUrl(
  dataUrl: string,
  quality = 0.92,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const blob = dataUrlToBlob(dataUrl);
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建画布");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const jpegUrl = canvas.toDataURL("image/jpeg", quality);
    const jpegBlob = dataUrlToBlob(jpegUrl);
    return {
      bytes: new Uint8Array(await jpegBlob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    bitmap.close();
  }
}

export async function downloadMapPdfFromDataUrl(
  dataUrl: string,
  filename: string,
) {
  const page = await jpegBytesFromDataUrl(dataUrl);
  const pdf = buildImagePdf([
    { ...page, format: "JPEG" },
  ]);
  downloadBlob(pdf, filename);
}

export interface AnalysisReportInput {
  generatedAt: string;
  filters: Array<{ label: string; value: string }>;
  cityCounts: Array<{ name: string; value: number }>;
  hospitals: Array<{ name: string; city: string; customerLevel: string }>;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  if (!text) return [""];
  const lines: string[] = [];
  let current = "";
  for (const ch of text) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

/** Draw analysis report pages onto canvases (Chinese via system fonts), return JPEG pages. */
export async function buildAnalysisReportJpegPages(
  input: AnalysisReportInput,
): Promise<Array<{ bytes: Uint8Array; width: number; height: number }>> {
  const pageW = 1240;
  const pageH = 1754; // ~A4 @ 150dpi
  const margin = 64;
  const contentW = pageW - margin * 2;
  const lineH = 28;
  const pages: HTMLCanvasElement[] = [];

  let canvas = document.createElement("canvas");
  canvas.width = pageW;
  canvas.height = pageH;
  let ctx = canvas.getContext("2d")!;
  const resetPage = () => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageW, pageH);
  };
  resetPage();
  let y = margin;

  const newPage = () => {
    pages.push(canvas);
    canvas = document.createElement("canvas");
    canvas.width = pageW;
    canvas.height = pageH;
    ctx = canvas.getContext("2d")!;
    resetPage();
    y = margin;
  };

  const ensureSpace = (need: number) => {
    if (y + need > pageH - margin) newPage();
  };

  const drawLines = (
    lines: string[],
    font: string,
    color: string,
    extraGap = 0,
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    for (const line of lines) {
      ensureSpace(lineH + extraGap);
      ctx.fillText(line, margin, y);
      y += lineH + extraGap;
    }
  };

  // Title
  drawLines(["分析报告"], "bold 36px sans-serif", "#0f172a", 8);
  drawLines(
    [`生成时间：${input.generatedAt}`],
    "18px sans-serif",
    "#64748b",
    12,
  );

  drawLines(["当前筛选"], "bold 24px sans-serif", "#0f172a", 6);
  for (const f of input.filters) {
    drawLines(
      wrapText(ctx, `· ${f.label}：${f.value}`, contentW),
      "18px sans-serif",
      "#1e293b",
      2,
    );
  }
  y += 12;

  drawLines(["各地市档案客户数"], "bold 24px sans-serif", "#0f172a", 6);
  if (input.cityCounts.length === 0) {
    drawLines(["（无数据）"], "18px sans-serif", "#64748b", 2);
  } else {
    for (const c of input.cityCounts) {
      drawLines(
        [`· ${c.name}：${c.value}`],
        "18px sans-serif",
        "#1e293b",
        2,
      );
    }
  }
  y += 12;

  drawLines(
    [`医院列表（当前右侧面板，共 ${input.hospitals.length} 家）`],
    "bold 24px sans-serif",
    "#0f172a",
    6,
  );
  drawLines(
    ["名称 / 城市 / 客户等级"],
    "bold 16px sans-serif",
    "#475569",
    4,
  );

  if (input.hospitals.length === 0) {
    drawLines(["（无医院）"], "18px sans-serif", "#64748b", 2);
  } else {
    for (const h of input.hospitals) {
      const level = h.customerLevel?.trim() ? h.customerLevel : "未设置";
      const row = `${h.name} ｜ ${h.city || "—"} ｜ ${level}`;
      drawLines(wrapText(ctx, row, contentW), "16px sans-serif", "#1e293b", 2);
    }
  }

  pages.push(canvas);

  const out: Array<{ bytes: Uint8Array; width: number; height: number }> = [];
  for (const pageCanvas of pages) {
    const jpegUrl = pageCanvas.toDataURL("image/jpeg", 0.92);
    const jpegBlob = dataUrlToBlob(jpegUrl);
    out.push({
      bytes: new Uint8Array(await jpegBlob.arrayBuffer()),
      width: pageCanvas.width,
      height: pageCanvas.height,
    });
  }
  return out;
}

export async function downloadAnalysisReportPdf(
  input: AnalysisReportInput,
  filename: string,
) {
  const pages = await buildAnalysisReportJpegPages(input);
  const pdf = buildImagePdf(
    pages.map((p) => ({ ...p, format: "JPEG" as const })),
  );
  downloadBlob(pdf, filename);
}
