import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  LineCapStyle,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import type {
  EditorPage,
  PageOrientation,
  PaperSize,
  PdfAnnotation,
  PdfFontChoice,
} from '../types/pdf';

// Configure pdf.js worker via Vite-resolved asset URL
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const PAPER_DIMENSIONS: Record<PaperSize, { width: number; height: number }> = {
  A4: { width: 595.28, height: 841.89 },
  Letter: { width: 612, height: 792 },
  Legal: { width: 612, height: 1008 },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function hexToRgbColor(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgb(Number.isNaN(r) ? 0 : r, Number.isNaN(g) ? 0 : g, Number.isNaN(b) ? 0 : b);
}

export function downloadBytes(bytes: Uint8Array | Blob, filename: string, mimeType = 'application/pdf') {
  const blob =
    bytes instanceof Blob ? bytes : new Blob([bytes.slice()], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function loadPdfJsDocument(bytes: Uint8Array, password?: string) {
  // Always clone buffer so pdf.js worker transfer doesn't detach our stored Uint8Array
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    password,
  });
  return loadingTask.promise;
}

export function destroyPdfJsDocument(pdfDoc: pdfjsLib.PDFDocumentProxy | null | undefined) {
  if (!pdfDoc) return;
  try {
    pdfDoc.loadingTask?.destroy?.();
  } catch {
    // Ignore cleanup errors
  }
}

export async function inspectPdfPages(bytes: Uint8Array, password?: string): Promise<EditorPage[]> {
  const pdfDoc = await loadPdfJsDocument(bytes, password);
  const pages: EditorPage[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    pages.push({
      id: `page-${i}-${crypto.randomUUID().slice(0, 8)}`,
      sourcePageIndex: i - 1,
      rotation: 0,
      widthPt: viewport.width,
      heightPt: viewport.height,
    });
  }
  destroyPdfJsDocument(pdfDoc);
  return pages;
}

export async function renderPageToCanvas(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  sourcePageIndex: number,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotation = 0,
) {
  const page = await pdfJsDoc.getPage(sourcePageIndex + 1);
  const totalRotation = (page.rotate + extraRotation) % 360;
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;
}

export async function renderPageToDataUrl(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber1Based: number,
  scale = 2,
  format: 'image/png' | 'image/jpeg' = 'image/png',
  quality = 0.92,
  extraRotation = 0,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await pdfJsDoc.getPage(pageNumber1Based);
  const totalRotation = (page.rotate + extraRotation) % 360;
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  return {
    dataUrl: canvas.toDataURL(format, quality),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function extractTextFromPdf(
  bytes: Uint8Array,
  password?: string,
): Promise<Array<{ pageNumber: number; text: string }>> {
  const doc = await loadPdfJsDocument(bytes, password);
  const results: Array<{ pageNumber: number; text: string }> = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : 0;
      if (lastY !== null && Math.abs(y - lastY) > 5) {
        if (line.trim()) lines.push(line.trimEnd());
        line = item.str;
      } else {
        line += (line && !line.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trimEnd());

    results.push({
      pageNumber: i,
      text: lines.join('\n'),
    });
  }

  destroyPdfJsDocument(doc);
  return results;
}

async function resolveFont(
  pdfDoc: PDFDocument,
  family: PdfFontChoice,
  bold: boolean,
): Promise<PDFFont> {
  if (family === 'TimesRoman') {
    return pdfDoc.embedFont(bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman);
  }
  if (family === 'Courier') {
    return pdfDoc.embedFont(bold ? StandardFonts.CourierBold : StandardFonts.Courier);
  }
  return pdfDoc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
}

async function dataUrlToBytes(dataUrl: string): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const isPng = dataUrl.startsWith('data:image/png');
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), isPng };
}

function drawAnnotationsOnPage(
  page: PDFPage,
  pageWidth: number,
  pageHeight: number,
  offsetX: number,
  offsetY: number,
  annotations: PdfAnnotation[],
  embeddedImages: Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>,
  fonts: Map<string, PDFFont>,
) {
  for (const ann of annotations) {
    if (ann.type === 'highlight' || ann.type === 'redact') {
      const x = offsetX + ann.x * pageWidth;
      const w = ann.width * pageWidth;
      const h = ann.height * pageHeight;
      const y = offsetY + pageHeight - ann.y * pageHeight - h;
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: hexToRgbColor(ann.color),
        opacity: ann.type === 'redact' ? 1 : ann.opacity,
      });
    } else if (ann.type === 'draw') {
      if (ann.points.length < 2) continue;
      const color = hexToRgbColor(ann.color);
      for (let i = 1; i < ann.points.length; i++) {
        const p1 = ann.points[i - 1];
        const p2 = ann.points[i];
        page.drawLine({
          start: {
            x: offsetX + p1.x * pageWidth,
            y: offsetY + pageHeight - p1.y * pageHeight,
          },
          end: {
            x: offsetX + p2.x * pageWidth,
            y: offsetY + pageHeight - p2.y * pageHeight,
          },
          thickness: ann.strokeWidth,
          color,
          lineCap: LineCapStyle.Round,
        });
      }
    } else if (ann.type === 'text') {
      const fontKey = `${ann.fontFamily}-${ann.bold ? 'b' : 'r'}`;
      const font = fonts.get(fontKey);
      if (!font) continue;
      const lines = ann.text.split('\n');
      const lineHeight = ann.fontSize * 1.25;
      const startX = offsetX + ann.x * pageWidth;
      const startY = offsetY + pageHeight - ann.y * pageHeight - ann.fontSize;
      const color = hexToRgbColor(ann.color);

      lines.forEach((lineText, idx) => {
        page.drawText(lineText, {
          x: startX,
          y: startY - idx * lineHeight,
          size: ann.fontSize,
          font,
          color,
        });
      });
    } else if (ann.type === 'signature' || ann.type === 'image') {
      const img = embeddedImages.get(ann.id);
      if (!img) continue;
      const x = offsetX + ann.x * pageWidth;
      const w = ann.width * pageWidth;
      const h = ann.height * pageHeight;
      const y = offsetY + pageHeight - ann.y * pageHeight - h;
      page.drawImage(img, { x, y, width: w, height: h });
    } else if (ann.type === 'stamp') {
      const font = fonts.get('Helvetica-b');
      if (!font) continue;
      const x = offsetX + ann.x * pageWidth;
      const w = ann.width * pageWidth;
      const h = ann.height * pageHeight;
      const y = offsetY + pageHeight - ann.y * pageHeight - h;
      const color = hexToRgbColor(ann.color);

      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        borderColor: color,
        borderWidth: 2,
        opacity: 0.08,
        color,
      });

      const fontSize = Math.max(9, Math.min(18, h * 0.45));
      const textWidth = font.widthOfTextAtSize(ann.text, fontSize);
      page.drawText(ann.text, {
        x: x + Math.max(4, (w - textWidth) / 2),
        y: y + (h - fontSize) / 2 + 2,
        size: fontSize,
        font,
        color,
      });
    }
  }
}

export async function exportEditedPdf(
  sourceBytes: Uint8Array,
  pages: EditorPage[],
  annotations: PdfAnnotation[],
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();

  // Pre-embed fonts needed
  const fonts = new Map<string, PDFFont>();
  const neededFontKeys = new Set<string>(['Helvetica-b']);
  for (const ann of annotations) {
    if (ann.type === 'text') {
      neededFontKeys.add(`${ann.fontFamily}-${ann.bold ? 'b' : 'r'}`);
    }
  }
  for (const key of neededFontKeys) {
    const [family, weight] = key.split('-') as [PdfFontChoice, 'b' | 'r'];
    fonts.set(key, await resolveFont(outDoc, family, weight === 'b'));
  }

  // Pre-embed images/signatures
  const embeddedImages = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>();
  for (const ann of annotations) {
    if (ann.type === 'signature' || ann.type === 'image') {
      const { bytes, isPng } = await dataUrlToBytes(ann.dataUrl);
      const embedded = isPng ? await outDoc.embedPng(bytes) : await outDoc.embedJpg(bytes);
      embeddedImages.set(ann.id, embedded);
    }
  }

  for (const pageSpec of pages) {
    const srcPage = srcDoc.getPage(pageSpec.sourcePageIndex);
    const srcRot = srcPage.getRotation().angle;
    const totalRotation = (srcRot + pageSpec.rotation) % 360;
    const pageAnnotations = annotations.filter((a) => a.pageId === pageSpec.id);

    if (totalRotation === 0) {
      const [copied] = await outDoc.copyPages(srcDoc, [pageSpec.sourcePageIndex]);
      outDoc.addPage(copied);
      const crop = copied.getCropBox();
      drawAnnotationsOnPage(
        copied,
        crop.width,
        crop.height,
        crop.x,
        crop.y,
        pageAnnotations,
        embeddedImages,
        fonts,
      );
    } else {
      // Embed onto a fresh page oriented cleanly at visual dimensions so coordinates align identically
      const embeddedPage = await outDoc.embedPage(srcPage);
      const { width: rawW, height: rawH } = embeddedPage;
      const swap = totalRotation === 90 || totalRotation === 270;
      const visualW = swap ? rawH : rawW;
      const visualH = swap ? rawW : rawH;
      const newPage = outDoc.addPage([visualW, visualH]);

      let drawX = 0;
      let drawY = 0;
      let drawRotate = 0;
      if (totalRotation === 90) {
        drawX = 0;
        drawY = visualH;
        drawRotate = -90;
      } else if (totalRotation === 180) {
        drawX = visualW;
        drawY = visualH;
        drawRotate = 180;
      } else if (totalRotation === 270) {
        drawX = visualW;
        drawY = 0;
        drawRotate = 90;
      }

      newPage.drawPage(embeddedPage, {
        x: drawX,
        y: drawY,
        rotate: degrees(drawRotate),
      });

      drawAnnotationsOnPage(
        newPage,
        visualW,
        visualH,
        0,
        0,
        pageAnnotations,
        embeddedImages,
        fonts,
      );
    }
  }

  return outDoc.save();
}

export interface CreateDocumentOptions {
  title: string;
  subtitle: string;
  author: string;
  body: string;
  paperSize: PaperSize;
  orientation: PageOrientation;
  fontTheme: 'sans' | 'serif' | 'mono';
  includePageNumbers: boolean;
}

function wrapParagraphLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  if (!text.trim()) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function createDocumentPdf(opts: CreateDocumentOptions): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  if (opts.title) pdfDoc.setTitle(opts.title);
  if (opts.author) pdfDoc.setAuthor(opts.author);
  pdfDoc.setCreator('PDFPro');

  const regularFont = await pdfDoc.embedFont(
    opts.fontTheme === 'serif'
      ? StandardFonts.TimesRoman
      : opts.fontTheme === 'mono'
        ? StandardFonts.Courier
        : StandardFonts.Helvetica,
  );
  const boldFont = await pdfDoc.embedFont(
    opts.fontTheme === 'serif'
      ? StandardFonts.TimesRomanBold
      : opts.fontTheme === 'mono'
        ? StandardFonts.CourierBold
        : StandardFonts.HelveticaBold,
  );

  const dims = PAPER_DIMENSIONS[opts.paperSize];
  const pageWidth = opts.orientation === 'portrait' ? dims.width : dims.height;
  const pageHeight = opts.orientation === 'portrait' ? dims.height : dims.width;

  const marginX = 56;
  const marginTop = 64;
  const marginBottom = 56;
  const contentWidth = pageWidth - marginX * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginTop;
    }
  };

  // Document header
  if (opts.title.trim()) {
    const titleLines = wrapParagraphLines(opts.title.trim(), boldFont, 22, contentWidth);
    for (const line of titleLines) {
      ensureSpace(28);
      page.drawText(line, {
        x: marginX,
        y: cursorY,
        size: 22,
        font: boldFont,
        color: rgb(0.06, 0.09, 0.16),
      });
      cursorY -= 28;
    }
  }

  if (opts.subtitle.trim() || opts.author.trim()) {
    const meta = [opts.subtitle.trim(), opts.author.trim()].filter(Boolean).join('  ·  ');
    ensureSpace(20);
    page.drawText(meta, {
      x: marginX,
      y: cursorY,
      size: 10.5,
      font: regularFont,
      color: rgb(0.39, 0.45, 0.55),
    });
    cursorY -= 16;
  }

  if (opts.title.trim() || opts.subtitle.trim() || opts.author.trim()) {
    page.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: pageWidth - marginX, y: cursorY },
      thickness: 0.75,
      color: rgb(0.84, 0.87, 0.91),
    });
    cursorY -= 22;
  }

  // Body blocks
  const rawParagraphs = opts.body.split('\n');
  for (const rawLine of rawParagraphs) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      cursorY -= 10;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const heading = trimmed.slice(3).trim();
      cursorY -= 6;
      const lines = wrapParagraphLines(heading, boldFont, 13.5, contentWidth);
      for (const l of lines) {
        ensureSpace(20);
        page.drawText(l, {
          x: marginX,
          y: cursorY,
          size: 13.5,
          font: boldFont,
          color: rgb(0.06, 0.09, 0.16),
        });
        cursorY -= 19;
      }
      cursorY -= 2;
    } else if (trimmed.startsWith('# ')) {
      const heading = trimmed.slice(2).trim();
      cursorY -= 8;
      const lines = wrapParagraphLines(heading, boldFont, 16, contentWidth);
      for (const l of lines) {
        ensureSpace(24);
        page.drawText(l, {
          x: marginX,
          y: cursorY,
          size: 16,
          font: boldFont,
          color: rgb(0.06, 0.09, 0.16),
        });
        cursorY -= 22;
      }
      cursorY -= 4;
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const bulletText = trimmed.slice(2).trim();
      const lines = wrapParagraphLines(bulletText, regularFont, 11, contentWidth - 16);
      lines.forEach((l, idx) => {
        ensureSpace(17);
        if (idx === 0) {
          page.drawText('•', {
            x: marginX + 4,
            y: cursorY,
            size: 11,
            font: boldFont,
            color: rgb(0.86, 0.15, 0.15),
          });
        }
        page.drawText(l, {
          x: marginX + 16,
          y: cursorY,
          size: 11,
          font: regularFont,
          color: rgb(0.15, 0.2, 0.28),
        });
        cursorY -= 16.5;
      });
    } else {
      const lines = wrapParagraphLines(trimmed, regularFont, 11, contentWidth);
      for (const l of lines) {
        ensureSpace(17);
        page.drawText(l, {
          x: marginX,
          y: cursorY,
          size: 11,
          font: regularFont,
          color: rgb(0.15, 0.2, 0.28),
        });
        cursorY -= 16.5;
      }
    }
  }

  if (opts.includePageNumbers) {
    const allPages = pdfDoc.getPages();
    allPages.forEach((p, idx) => {
      const label = `Page ${idx + 1} of ${allPages.length}`;
      const textWidth = regularFont.widthOfTextAtSize(label, 9);
      p.drawText(label, {
        x: (p.getWidth() - textWidth) / 2,
        y: 28,
        size: 9,
        font: regularFont,
        color: rgb(0.45, 0.5, 0.58),
      });
    });
  }

  return pdfDoc.save();
}

export async function imagesToPdf(
  images: Array<{ dataUrl: string; name: string }>,
  paperSize: PaperSize,
  fitMode: 'margin' | 'full' | 'original',
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('PDFPro');

  for (const item of images) {
    // Normalize any WebP/GIF/PNG/JPEG via canvas if not PNG/JPG
    let finalBytes: Uint8Array;
    let isPng = item.dataUrl.startsWith('data:image/png');
    const isJpg =
      item.dataUrl.startsWith('data:image/jpeg') || item.dataUrl.startsWith('data:image/jpg');

    if (isPng || isJpg) {
      const res = await fetch(item.dataUrl);
      finalBytes = new Uint8Array(await res.arrayBuffer());
    } else {
      const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = item.dataUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = imgEl.naturalWidth;
      canvas.height = imgEl.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(imgEl, 0, 0);
      const pngUrl = canvas.toDataURL('image/png');
      const res = await fetch(pngUrl);
      finalBytes = new Uint8Array(await res.arrayBuffer());
      isPng = true;
    }

    const embedded = isPng ? await pdfDoc.embedPng(finalBytes) : await pdfDoc.embedJpg(finalBytes);
    const dims = PAPER_DIMENSIONS[paperSize];

    if (fitMode === 'original') {
      const page = pdfDoc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: embedded.width,
        height: embedded.height,
      });
    } else {
      const page = pdfDoc.addPage([dims.width, dims.height]);
      const margin = fitMode === 'margin' ? 36 : 0;
      const availW = dims.width - margin * 2;
      const availH = dims.height - margin * 2;
      const scale = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      page.drawImage(embedded, {
        x: (dims.width - drawW) / 2,
        y: (dims.height - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return pdfDoc.save();
}

export async function mergeOrganizePdfs(
  sources: Map<string, Uint8Array>,
  items: Array<{ sourceId: string; pageIndex: number; rotation: number }>,
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const loadedDocs = new Map<string, PDFDocument>();

  for (const [id, bytes] of sources.entries()) {
    loadedDocs.set(id, await PDFDocument.load(bytes, { ignoreEncryption: true }));
  }

  for (const item of items) {
    const src = loadedDocs.get(item.sourceId);
    if (!src) continue;
    const [copied] = await outDoc.copyPages(src, [item.pageIndex]);
    if (item.rotation !== 0) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + item.rotation) % 360));
    }
    outDoc.addPage(copied);
  }

  return outDoc.save();
}

export async function splitPdfToZip(bytes: Uint8Array, baseName: string): Promise<Blob> {
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const zip = new JSZip();
  const cleanName = baseName.replace(/\.pdf$/i, '');

  for (let i = 0; i < srcDoc.getPageCount(); i++) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(srcDoc, [i]);
    single.addPage(copied);
    const singleBytes = await single.save();
    zip.file(`${cleanName}_page_${String(i + 1).padStart(2, '0')}.pdf`, singleBytes);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function convertPdfToImagesZip(
  bytes: Uint8Array,
  baseName: string,
  scale: number,
  format: 'image/png' | 'image/jpeg',
  password?: string,
): Promise<Blob> {
  const pdfDoc = await loadPdfJsDocument(bytes, password);
  const zip = new JSZip();
  const cleanName = baseName.replace(/\.pdf$/i, '');
  const ext = format === 'image/png' ? 'png' : 'jpg';

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const { dataUrl } = await renderPageToDataUrl(pdfDoc, i, scale, format, 0.92);
    const base64 = dataUrl.split(',')[1];
    zip.file(`${cleanName}_page_${String(i).padStart(2, '0')}.${ext}`, base64, { base64: true });
  }

  destroyPdfJsDocument(pdfDoc);
  return zip.generateAsync({ type: 'blob' });
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword: string;
  allowPrinting: boolean;
  allowModifying: boolean;
  allowCopying: boolean;
  allowFillingForms: boolean;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkColor?: string;
  metadata?: {
    title?: string;
    author?: string;
    subject?: string;
    stripExisting?: boolean;
  };
}

export async function readPdfMetadata(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
    pageCount: doc.getPageCount(),
    isEncrypted: doc.isEncrypted,
  };
}

export async function verifyProtectedPdfPassword(
  bytes: Uint8Array,
  password?: string,
): Promise<{ ok: boolean; requiresPassword: boolean; pageCount?: number; error?: string }> {
  try {
    const proxy = await loadPdfJsDocument(bytes, password);
    const pageCount = proxy.numPages;
    destroyPdfJsDocument(proxy);
    return { ok: true, requiresPassword: false, pageCount };
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
    const message = err instanceof Error ? err.message : 'Unable to open PDF';
    if (name === 'PasswordException') {
      return { ok: false, requiresPassword: true, error: message };
    }
    return { ok: false, requiresPassword: false, error: message };
  }
}

export async function protectAndEncryptPdf(
  sourceBytes: Uint8Array,
  opts: ProtectPdfOptions,
): Promise<Uint8Array> {
  const inspectDoc = await PDFDocument.load(sourceBytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  if (inspectDoc.isEncrypted) {
    throw new Error(
      'This PDF is already password-protected. Open an unprotected copy before applying new encryption.',
    );
  }

  const origTitle = inspectDoc.getTitle() || '';
  const origAuthor = inspectDoc.getAuthor() || '';
  const origSubject = inspectDoc.getSubject() || '';

  const titleChanged = opts.metadata?.title !== undefined && opts.metadata.title !== origTitle;
  const authorChanged = opts.metadata?.author !== undefined && opts.metadata.author !== origAuthor;
  const subjectChanged =
    opts.metadata?.subject !== undefined && opts.metadata.subject !== origSubject;

  const needsPdfEdit =
    Boolean(opts.watermarkText?.trim()) ||
    Boolean(opts.metadata?.stripExisting) ||
    titleChanged ||
    authorChanged ||
    subjectChanged;

  let workingBytes = sourceBytes;

  if (needsPdfEdit) {
    if (opts.metadata?.stripExisting) {
      inspectDoc.setTitle('');
      inspectDoc.setAuthor('');
      inspectDoc.setSubject('');
      inspectDoc.setKeywords([]);
      inspectDoc.setCreator('');
      inspectDoc.setProducer('');
    }
    if (opts.metadata?.title !== undefined && !opts.metadata?.stripExisting) {
      inspectDoc.setTitle(opts.metadata.title);
    }
    if (opts.metadata?.author !== undefined && !opts.metadata?.stripExisting) {
      inspectDoc.setAuthor(opts.metadata.author);
    }
    if (opts.metadata?.subject !== undefined && !opts.metadata?.stripExisting) {
      inspectDoc.setSubject(opts.metadata.subject);
    }

    if (opts.watermarkText?.trim()) {
      const font = await inspectDoc.embedFont(StandardFonts.HelveticaBold);
      const wmText = opts.watermarkText.trim();
      const wmColor = hexToRgbColor(opts.watermarkColor || '#DC2626');
      const opacity = opts.watermarkOpacity ?? 0.18;

      for (const page of inspectDoc.getPages()) {
        const { width, height } = page.getSize();
        const fontSize = Math.max(24, Math.min(54, width / Math.max(wmText.length * 0.65, 6)));
        const textWidth = font.widthOfTextAtSize(wmText, fontSize);
        page.drawText(wmText, {
          x: width / 2 - textWidth * 0.35,
          y: height / 2 - textWidth * 0.25,
          size: fontSize,
          font,
          color: wmColor,
          opacity,
          rotate: degrees(38),
        });
      }
    }

    workingBytes = await inspectDoc.save({ useObjectStreams: false });
  }

  const encryptedBytes = await encryptPDF(workingBytes, opts.userPassword, {
    ownerPassword: opts.ownerPassword || opts.userPassword || undefined,
    allowPrinting: opts.allowPrinting,
    allowModifying: opts.allowModifying,
    allowCopying: opts.allowCopying,
    allowFillingForms: opts.allowFillingForms,
  });

  return encryptedBytes;
}

export async function createSamplePdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Consulting Services Agreement');
  pdfDoc.setAuthor('PDFPro Sample');

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  // Page 1
  const p1 = pdfDoc.addPage([612, 792]);
  p1.drawText('CONSULTING SERVICES AGREEMENT', {
    x: 56,
    y: 720,
    size: 19,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p1.drawText('Agreement Reference: CSA-2026-0419   ·   Effective Date: December 16, 2026', {
    x: 56,
    y: 696,
    size: 10,
    font: regular,
    color: rgb(0.39, 0.45, 0.55),
  });
  p1.drawLine({
    start: { x: 56, y: 682 },
    end: { x: 556, y: 682 },
    thickness: 1,
    color: rgb(0.85, 0.88, 0.92),
  });

  const sections = [
    {
      heading: '1. Parties to This Agreement',
      body: 'This Consulting Services Agreement ("Agreement") is entered into between Northbridge Studio LLC ("Client") and the undersigned independent consultant ("Consultant"). Both parties agree to the deliverables, schedule, and confidentiality obligations stated herein.',
    },
    {
      heading: '2. Scope of Deliverables',
      body: 'Consultant will deliver product architecture documentation, interactive frontend prototypes, and technical review reports according to the milestones outlined in Schedule A. All deliverables shall be provided in editable digital formats.',
    },
    {
      heading: '3. Compensation & Payment Terms',
      body: 'Client shall compensate Consultant at a fixed engagement fee of $4,800.00 USD upon milestone completion. Invoices are payable within fourteen (14) calendar days of verified delivery without deduction.',
    },
    {
      heading: '4. Confidentiality & Ownership',
      body: 'All proprietary source materials, customer specifications, and financial records shared during this engagement remain strictly confidential. Upon final payment, full intellectual property rights transfer to Client.',
    },
  ];

  let y = 650;
  for (const sec of sections) {
    p1.drawText(sec.heading, {
      x: 56,
      y,
      size: 12.5,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 20;
    const lines = wrapParagraphLines(sec.body, regular, 10.5, 500);
    for (const l of lines) {
      p1.drawText(l, {
        x: 56,
        y,
        size: 10.5,
        font: regular,
        color: rgb(0.2, 0.25, 0.33),
      });
      y -= 16;
    }
    y -= 14;
  }

  // Fee table preview box
  p1.drawRectangle({
    x: 56,
    y: 230,
    width: 500,
    height: 110,
    borderColor: rgb(0.84, 0.87, 0.91),
    borderWidth: 1,
    color: rgb(0.97, 0.98, 0.99),
  });
  p1.drawText('SCHEDULE A — MILESTONE SUMMARY', {
    x: 72,
    y: 316,
    size: 10,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p1.drawText('Milestone 01: Architecture & Discovery Blueprint          $1,800.00', {
    x: 72,
    y: 290,
    size: 10,
    font: mono,
    color: rgb(0.2, 0.25, 0.33),
  });
  p1.drawText('Milestone 02: Interactive Prototype & QA Handoff          $3,000.00', {
    x: 72,
    y: 270,
    size: 10,
    font: mono,
    color: rgb(0.2, 0.25, 0.33),
  });
  p1.drawText('Total Engagement Fee                                      $4,800.00', {
    x: 72,
    y: 246,
    size: 10,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });

  p1.drawText('Page 1 of 2  ·  Review & sign on Page 2', {
    x: 215,
    y: 36,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });

  // Page 2 - Signature Page
  const p2 = pdfDoc.addPage([612, 792]);
  p2.drawText('EXECUTION & SIGNATURES', {
    x: 56,
    y: 720,
    size: 17,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p2.drawText(
    'IN WITNESS WHEREOF, the parties have executed this Agreement as of the date signed below.',
    {
      x: 56,
      y: 688,
      size: 10.5,
      font: regular,
      color: rgb(0.2, 0.25, 0.33),
    },
  );

  // Client signature block (already signed look or blank for user)
  p2.drawText('CLIENT: NORTHBRIDGE STUDIO LLC', {
    x: 56,
    y: 610,
    size: 10.5,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  p2.drawLine({
    start: { x: 56, y: 545 },
    end: { x: 270, y: 545 },
    thickness: 1,
    color: rgb(0.55, 0.6, 0.68),
  });
  p2.drawText('Authorized Signature', {
    x: 56,
    y: 530,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });
  p2.drawLine({
    start: { x: 320, y: 545 },
    end: { x: 520, y: 545 },
    thickness: 1,
    color: rgb(0.55, 0.6, 0.68),
  });
  p2.drawText('Date Signed', {
    x: 320,
    y: 530,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });

  // Consultant signature block
  p2.drawText('CONSULTANT: PLACE SIGNATURE BELOW', {
    x: 56,
    y: 445,
    size: 10.5,
    font: bold,
    color: rgb(0.86, 0.15, 0.15),
  });
  p2.drawRectangle({
    x: 56,
    y: 345,
    width: 240,
    height: 76,
    borderColor: rgb(0.78, 0.82, 0.87),
    borderWidth: 1,
    color: rgb(0.985, 0.99, 0.995),
  });
  p2.drawText('Signature Field', {
    x: 56,
    y: 330,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });
  p2.drawLine({
    start: { x: 320, y: 345 },
    end: { x: 520, y: 345 },
    thickness: 1,
    color: rgb(0.55, 0.6, 0.68),
  });
  p2.drawText('Date Signed', {
    x: 320,
    y: 330,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });

  p2.drawText('Page 2 of 2  ·  Consulting Services Agreement', {
    x: 205,
    y: 36,
    size: 9,
    font: regular,
    color: rgb(0.45, 0.5, 0.58),
  });

  return pdfDoc.save();
}
