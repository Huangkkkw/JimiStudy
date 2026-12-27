import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { RegionRect } from '@shared/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PDFDoc = pdfjsLib.PDFDocumentProxy;
export const PdfTextLayer = pdfjsLib.TextLayer;

export async function loadPdfDocument(url: string): Promise<PDFDoc> {
  const loadingTask = pdfjsLib.getDocument({
    url,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  return loadingTask.promise;
}

/**
 * Extracts clean readable text from a PDF page.
 */
export async function extractPdfPageText(doc: PDFDoc, pageNumber: number): Promise<string> {
  if (pageNumber < 1 || pageNumber > doc.numPages) return '';
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();

  let lastY: number | null = null;
  const lines: string[] = [];
  let currentLine = '';

  for (const item of content.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    const transform = item.transform as number[] | undefined;
    const y = transform ? Math.round(transform[5]) : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = str;
    } else {
      currentLine += (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
    }
    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n').trim();
}

/**
 * Renders a crisp full-slide JPEG data URL sized appropriately for Vision LLMs (max ~1440px).
 */
export async function renderSlideToDataUrl(
  doc: PDFDoc,
  pageNumber: number,
  maxDimension = 1440
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, maxDimension / Math.max(baseVp.width, baseVp.height));
  const vp = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  return canvas.toDataURL('image/jpeg', 0.86);
}

/**
 * Renders a high-resolution cropped region of a slide (great for tiny equations & diagrams).
 */
export async function renderRegionCropToDataUrl(
  doc: PDFDoc,
  pageNumber: number,
  rect: RegionRect
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  // Render source page at high resolution (~2200px) so cropped formulas stay super sharp
  const scale = Math.min(3.2, Math.max(2.0, 2200 / Math.max(baseVp.width, baseVp.height)));
  const vp = page.getViewport({ scale });

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.max(1, Math.floor(vp.width));
  fullCanvas.height = Math.max(1, Math.floor(vp.height));
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) throw new Error('Canvas 2D context unavailable');

  fullCtx.fillStyle = '#ffffff';
  fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
  await page.render({ canvas: fullCanvas, canvasContext: fullCtx, viewport: vp }).promise;

  // Add slight padding (1%) around selection so border letters aren't clipped
  const padX = 0.008;
  const padY = 0.008;
  const nx = Math.max(0, rect.x - padX);
  const ny = Math.max(0, rect.y - padY);
  const nw = Math.min(1 - nx, rect.width + padX * 2);
  const nh = Math.min(1 - ny, rect.height + padY * 2);

  const sx = Math.floor(nx * fullCanvas.width);
  const sy = Math.floor(ny * fullCanvas.height);
  const sw = Math.max(20, Math.floor(nw * fullCanvas.width));
  const sh = Math.max(20, Math.floor(nh * fullCanvas.height));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cropCtx = cropCanvas.getContext('2d');
  if (!cropCtx) throw new Error('Crop canvas unavailable');

  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, sw, sh);
  cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  return cropCanvas.toDataURL('image/jpeg', 0.9);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('无法导出 PNG 图片'));
    }, 'image/png');
  });
}

/**
 * Renders full slide as a PNG Blob suitable for navigator.clipboard.write(ClipboardItem).
 */
export async function renderSlideToPngBlob(
  doc: PDFDoc,
  pageNumber: number,
  maxDimension = 1600
): Promise<Blob> {
  const page = await doc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  const scale = Math.min(2.4, maxDimension / Math.max(baseVp.width, baseVp.height));
  const vp = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  return canvasToPngBlob(canvas);
}

/**
 * Converts a data URL (JPEG/PNG) into a PNG Blob for system clipboard copying.
 */
export async function dataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0);
  return canvasToPngBlob(canvas);
}

/**
 * Copies a PNG Blob to the OS clipboard so the user can Ctrl+V straight into Gemini Web.
 */
export async function copyPngBlobToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('当前浏览器不支持直接写入图片到剪贴板，请使用最新版 Edge / Chrome');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

