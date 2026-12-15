import {
  buildAnalysisReportJpegPages,
  type AnalysisReportInput,
} from "@/features/dashboard/analysisReport";
export type { AnalysisReportInput };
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
    blob.type === "image/png" ? blob : new Blob([await blob.arrayBuffer()], { type: "image/png" });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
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
  a4 = false,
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

  addObject(1, "<< /Type /Catalog /Pages 2 0 R >>");
  addObject(2, `<< /Type /Pages /Count ${pageObjs.length} /Kids [${kids.join(" ")}] >>`);

  for (const page of pageObjs) {
    const { width, height, format, bytes, imageObj, contentObj, pageObj } = page;
    // Reports use A4 points. Map exports keep the original dimensions.
    const pageW = a4 ? 595 : width;
    const pageH = a4 ? 842 : height;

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
  push(`trailer\n<< /Size ${nextObj} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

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

export async function downloadMapPdfFromDataUrl(dataUrl: string, filename: string) {
  const page = await jpegBytesFromDataUrl(dataUrl);
  const pdf = buildImagePdf([{ ...page, format: "JPEG" }]);
  downloadBlob(pdf, filename);
}

export async function downloadAnalysisReportPdf(input: AnalysisReportInput, filename: string) {
  const pages = await buildAnalysisReportJpegPages(input);
  const pdf = buildImagePdf(
    pages.map((p) => ({ ...p, format: "JPEG" as const })),
    true,
  );
  downloadBlob(pdf, filename);
}
