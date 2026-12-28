import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  ImagePlus,
  Sparkles,
  X,
  FileText,
  ChevronDown,
  ChevronUp,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Loader2,
  Copy,
  Check,
  StickyNote,
  Type,
} from 'lucide-react';
import type { ChatMode, PinAnnotation, RegionRect, SlideOverlay } from '@shared/types';
import { PdfTextLayer, renderRegionCropToDataUrl, type PDFDoc } from '../lib/pdf';
import { SlideOverlayLayer } from './SlideOverlayLayer';

export interface PendingSelection {
  rect: RegionRect;
  cropDataUrl: string;
}

interface SlideCanvasProps {
  pdfDoc: PDFDoc | null;
  pageNumber: number;
  pageCount: number;
  pins: PinAnnotation[];
  overlays: SlideOverlay[];
  speakerNotes: string;
  chatMode: ChatMode;
  showSubPage: boolean;
  rightEdgeClearance: boolean;
  hasCurrentNote: boolean;
  currentNoteCount: number;
  selectMode: boolean;
  textMode: boolean;
  selectedOverlayId: string | null;
  editingOverlayId: string | null;
  highlightedPinId: string | null;
  pendingSelection: PendingSelection | null;
  onToggleSubPage: () => void;
  onToggleSelectMode: (val: boolean) => void;
  onToggleTextMode: (val: boolean) => void;
  onSelectOverlay: (id: string | null) => void;
  onEditOverlay: (id: string | null) => void;
  onCreateTextOverlay: (rect: { x: number; y: number; width: number; fontSize: number }) => void;
  onUpdateOverlay: (id: string, patch: Partial<SlideOverlay>, commit?: boolean) => void;
  onDeleteOverlay: (id: string) => void;
  onPasteImageButton: () => Promise<void>;
  onDropImageFile: (file: File, pos?: { x: number; y: number }) => Promise<void>;
  onChangePage: (pageNumber: number) => void;
  onSelectionComplete: (selection: PendingSelection) => void;
  onClearSelection: () => void;
  onQuickAskSelection: (selection: PendingSelection, prompt: string) => void;
  onAttachSelectionToComposer: (selection: PendingSelection) => void;
  onCopyFullSlideImage: () => Promise<void>;
  onCopySelectionForWebAi: (selection: PendingSelection) => Promise<void>;
  onSnipSelectionToNote: (selection: PendingSelection) => Promise<void>;
  onClickPin: (pin: PinAnnotation) => void;
}

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];
export function formatPinBadge(num: number): string {
  return CIRCLED_NUMS[num - 1] || `#${num}`;
}

export const SlideCanvas: React.FC<SlideCanvasProps> = ({
  pdfDoc,
  pageNumber,
  pageCount,
  pins,
  overlays,
  speakerNotes,
  chatMode,
  showSubPage,
  rightEdgeClearance,
  hasCurrentNote,
  currentNoteCount,
  selectMode,
  textMode,
  selectedOverlayId,
  editingOverlayId,
  highlightedPinId,
  pendingSelection,
  onToggleSubPage,
  onToggleSelectMode,
  onToggleTextMode,
  onSelectOverlay,
  onEditOverlay,
  onCreateTextOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onPasteImageButton,
  onDropImageFile,
  onChangePage,
  onSelectionComplete,
  onClearSelection,
  onQuickAskSelection,
  onAttachSelectionToComposer,
  onCopyFullSlideImage,
  onCopySelectionForWebAi,
  onSnipSelectionToNote,
  onClickPin,
}) => {
  const stageOuterRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [altHeld, setAltHeld] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 800, height: 540 });
  const [basePageSize, setBasePageSize] = useState({ width: 960, height: 540 });
  const [rendering, setRendering] = useState(false);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [showSpeakerNotes, setShowSpeakerNotes] = useState(false);
  const [snipping, setSnipping] = useState(false);
  const [copyingFull, setCopyingFull] = useState(false);
  const [copiedFullDone, setCopiedFullDone] = useState(false);
  const [copyingCrop, setCopyingCrop] = useState(false);
  const [pastingImage, setPastingImage] = useState(false);
  const [dragImageOver, setDragImageOver] = useState(false);

  // Dragging box state (normalized 0..1) shared by Region Select & Text Box draw
  const [dragKind, setDragKind] = useState<'select' | 'text' | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  // Suppress the synthetic `click` that browsers fire right after `pointerup` so newly created text boxes stay focused!
  const suppressStageClickUntilRef = useRef<number>(0);

  // Mouse-wheel slide flipping refs (smooth for both notched wheels and laptop trackpads)
  const wheelLockUntilRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const latestPageRef = useRef({ pageNumber, pageCount, zoom });
  latestPageRef.current = { pageNumber, pageCount, zoom };
  const onChangePageRef = useRef(onChangePage);
  onChangePageRef.current = onChangePage;

  // Track non-scrolling outer stage wrapper resize for auto-fit (prevents scrollbar ResizeObserver oscillation loop!)
  useEffect(() => {
    const el = stageOuterRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.clientWidth - 20);
      const h = Math.floor(el.clientHeight - 20);
      if (w > 40 && h > 40) {
        setStageSize((prev) =>
          Math.abs(prev.width - w) > 1 || Math.abs(prev.height - h) > 1
            ? { width: w, height: h }
            : prev
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Mouse-wheel navigation over slide stage (Wheel = prev/next slide, Ctrl+Wheel = zoom)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom((prev) => {
          const base = prev === 'fit' ? 1.0 : prev;
          const delta = e.deltaY < 0 ? 0.12 : -0.12;
          return Math.max(0.5, Math.min(2.6, Number((base + delta).toFixed(2))));
        });
        return;
      }

      if (Math.abs(e.deltaY) < 1) return;

      const { pageNumber: curPage, pageCount: totalPages, zoom: curZoom } = latestPageRef.current;
      const hasVerticalOverflow = el.scrollHeight > el.clientHeight + 4;

      if (curZoom !== 'fit' && hasVerticalOverflow) {
        const atTop = el.scrollTop <= 1;
        const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
        if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
          return;
        }
      }

      e.preventDefault();

      const now = Date.now();
      if (now < wheelLockUntilRef.current) return;

      const deltaPx = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      wheelAccumRef.current += deltaPx;

      if (wheelResetTimerRef.current) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
      }, 160);

      if (Math.abs(wheelAccumRef.current) >= 35) {
        const direction = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + 220;

        const target = curPage + direction;
        if (target >= 1 && target <= totalPages) {
          onChangePageRef.current(target);
        }
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (wheelResetTimerRef.current) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, []);

  // Track Alt key so Alt+Drag switches cleanly from text selection to instant region cropping
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Compute target display size synchronously for 60fps instant resize
  const cssScale =
    zoom === 'fit'
      ? Math.max(
          0.35,
          Math.min(stageSize.width / basePageSize.width, stageSize.height / basePageSize.height)
        )
      : zoom;
  const renderedSize = {
    width: Math.max(1, Math.floor(basePageSize.width * cssScale)),
    height: Math.max(1, Math.floor(basePageSize.height * cssScale)),
  };

  // Render current PDF page onto high-DPI canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    setRendering(true);

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const baseVp = page.getViewport({ scale: 1 });
        if (
          Math.abs(baseVp.width - basePageSize.width) > 1 ||
          Math.abs(baseVp.height - basePageSize.height) > 1
        ) {
          setBasePageSize({ width: baseVp.width, height: baseVp.height });
        }

        const effectiveScale =
          zoom === 'fit'
            ? Math.max(0.35, Math.min(stageSize.width / baseVp.width, stageSize.height / baseVp.height))
            : zoom;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const hiDpiVp = page.getViewport({ scale: effectiveScale * dpr });

        const canvas = canvasRef.current;
        canvas.width = Math.max(1, Math.floor(hiDpiVp.width));
        canvas.height = Math.max(1, Math.floor(hiDpiVp.height));

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({ canvas, canvasContext: ctx, viewport: hiDpiVp });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'RenderingCancelledException') {
            console.error('[SlideCanvas] Render error:', err);
          }
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNumber, zoom, stageSize.width, stageSize.height, basePageSize.width, basePageSize.height]);

  // Render PDF.js TextLayer on top of canvas so users can directly highlight & Ctrl+C copy text on slides!
  useEffect(() => {
    if (!pdfDoc || !textLayerRef.current) return;
    let cancelled = false;
    let textLayerInstance: InstanceType<typeof PdfTextLayer> | null = null;
    const container = textLayerRef.current;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const cssVp = page.getViewport({ scale: cssScale });
        container.replaceChildren();
        textLayerInstance = new PdfTextLayer({
          textContentSource: page.streamTextContent(),
          container,
          viewport: cssVp,
        });
        await textLayerInstance.render();

        // Deduplicate faux-bold overlapping spans emitted by Office / MathType PDFs
        // (same text drawn twice ~0.5-2px apart causes double highlights and doubled chars like "ff", "xx")
        if (!cancelled) {
          const spans = Array.from(container.querySelectorAll('span'));
          const kept: Array<{ text: string; left: number; top: number }> = [];
          for (const span of spans) {
            const txt = (span.textContent || '').trim();
            if (!txt) continue;
            const left = parseFloat(span.style.left || '');
            const top = parseFloat(span.style.top || '');
            if (Number.isNaN(left) || Number.isNaN(top)) continue;
            const isFauxBoldDup = kept.some(
              (k) =>
                k.text === txt &&
                Math.abs(k.left - left) < 0.35 &&
                Math.abs(k.top - top) < 0.35
            );
            if (isFauxBoldDup) {
              span.remove();
            } else {
              kept.push({ text: txt, left, top });
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'AbortException' && name !== 'RenderingCancelledException') {
            console.warn('[SlideCanvas] TextLayer error:', err);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        textLayerInstance?.cancel();
      } catch {
        // ignore
      }
      container.replaceChildren();
    };
  }, [pdfDoc, pageNumber, cssScale]);

  const drawingMode = selectMode || textMode || altHeld;

  const getNormalizedPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    if (!overlayRef.current) return null;
    const bounds = overlayRef.current.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;

    // Clicking empty canvas outside an overlay clears selection
    if (!selectMode && !textMode && !e.altKey) {
      if (selectedOverlayId) onSelectOverlay(null);
      if (editingOverlayId) onEditOverlay(null);
      return;
    }

    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onClearSelection();
    onSelectOverlay(null);
    onEditOverlay(null);

    const kind: 'select' | 'text' = textMode && !e.altKey ? 'text' : 'select';
    setDragKind(kind);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (pt) setDragCurrent(pt);
  };

  const handlePointerUp = async (e: React.PointerEvent) => {
    if (!dragStart || !dragCurrent || !dragKind) return;
    const kind = dragKind;
    const start = dragStart;
    const end = getNormalizedPoint(e.clientX, e.clientY) || dragCurrent;
    setDragKind(null);
    setDragStart(null);
    setDragCurrent(null);
    suppressStageClickUntilRef.current = Date.now() + 260;

    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);

    if (kind === 'text') {
      const dragPxW = width * Math.max(renderedSize.width, 1);
      const dragPxH = height * Math.max(renderedSize.height, 1);

      if (dragPxW < 8 && dragPxH < 8) {
        // True single-click (no drag): drop a comfortable default text box at click point
        const defaultW = 0.24;
        const clampedX = Math.max(0.01, Math.min(start.x, 1 - defaultW - 0.01));
        const clampedY = Math.max(0.01, Math.min(start.y, 0.9));
        onCreateTextOverlay({
          x: clampedX,
          y: clampedY,
          width: defaultW,
          fontSize: 0.028,
        });
      } else {
        // 1:1 WYSIWYG drag box:
        // - Height directly maps to font size so 1 line (line-height 1.25 + 4px padding) equals the exact drawn height
        // - Width directly sets the wrap width with exact match to what the user drew
        const effectiveH = Math.max(dragPxH, 14);
        const targetFontPx = Math.max(10, Math.min(96, (effectiveH - 4) / 1.25));
        const finalFont = Number((targetFontPx / Math.max(renderedSize.height, 1)).toFixed(4));
        const minWidthPx = Math.max(24, targetFontPx + 10);
        const finalWidth = Math.max(
          minWidthPx / Math.max(renderedSize.width, 1),
          Math.min(0.96, width)
        );
        const clampedX = Math.max(0, Math.min(x, 1 - finalWidth));
        const clampedY = Math.max(0, Math.min(y, 0.95));
        onCreateTextOverlay({
          x: clampedX,
          y: clampedY,
          width: finalWidth,
          fontSize: finalFont,
        });
      }
      onToggleTextMode(false);
      setShowAnnotations(true);
      return;
    }

    // Region crop selection
    if (width < 0.015 || height < 0.015 || !pdfDoc) return;

    const rect: RegionRect = { x, y, width, height };
    try {
      const cropDataUrl = await renderRegionCropToDataUrl(pdfDoc, pageNumber, rect);
      onSelectionComplete({ rect, cropDataUrl });
      if (selectMode) onToggleSelectMode(false);
    } catch (err) {
      console.error('Failed to crop selection:', err);
    }
  };

  const activeDragRect: RegionRect | null =
    dragStart && dragCurrent
      ? {
          x: Math.min(dragStart.x, dragCurrent.x),
          y: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

  const displayRect = activeDragRect || pendingSelection?.rect || null;
  const previewDragPxH =
    dragKind === 'text' && activeDragRect ? activeDragRect.height * Math.max(renderedSize.height, 1) : 0;
  const previewDragPxW =
    dragKind === 'text' && activeDragRect ? activeDragRect.width * Math.max(renderedSize.width, 1) : 0;
  const previewTextFontPx =
    dragKind === 'text' && activeDragRect && (previewDragPxW >= 8 || previewDragPxH >= 8)
      ? Math.max(10, Math.min(96, Math.round((Math.max(previewDragPxH, 14) - 4) / 1.25)))
      : 0;
  const previewTextWidthPx =
    dragKind === 'text' && activeDragRect && previewTextFontPx > 0
      ? Math.round(Math.max(previewDragPxW, previewTextFontPx + 10))
      : 0;

  const totalAnnotations = pins.length + overlays.length;
  const zoomPercent = zoom === 'fit' ? '自适应' : `${Math.round(zoom * 100)}%`;

  const stepZoom = (delta: number) => {
    setZoom((prev) => {
      const base = prev === 'fit' ? 1.0 : prev;
      return Math.max(0.5, Math.min(2.6, Number((base + delta).toFixed(2))));
    });
  };

  const handleStageDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragImageOver) setDragImageOver(true);
    }
  };

  const handleStageDrop = async (e: React.DragEvent) => {
    setDragImageOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    const imageFile = files.find((f) => f.type.startsWith('image/'));
    if (!imageFile) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    setShowAnnotations(true);
    await onDropImageFile(imageFile, pt || undefined);
  };

  return (
    <div
      onDragOver={handleStageDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragImageOver(false);
      }}
      onDrop={(e) => void handleStageDrop(e)}
      className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#eae7df] dark:bg-[#0d0f13]"
    >
      {/* Active Mode Hint Pill (floats delicately over top edge without stealing layout space) */}
      {(textMode || selectMode || dragImageOver) && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 z-40 -translate-x-1/2">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/90 bg-white/95 px-3.5 py-1 text-xs font-medium text-indigo-700 shadow-md backdrop-blur-md dark:border-indigo-500/40 dark:bg-slate-900/95 dark:text-indigo-300">
            {dragImageOver ? (
              <span>松开鼠标将图片直接贴到第 {pageNumber} 页</span>
            ) : textMode ? (
              <span>拖拽画框定「字号与换行宽」，或单击直接输入 · Esc 退出</span>
            ) : (
              <span>拖拽框选公式或图表区域 · Esc 退出</span>
            )}
          </div>
        </div>
      )}

      {/* Main Full-Width Maximized Slide Stage Wrapper (non-scrolling outer ref guarantees zero ResizeObserver scrollbar jitter!) */}
      <div ref={stageOuterRef} className="relative flex min-h-0 flex-1 overflow-hidden">
      <div
        ref={stageRef}
        onClick={() => {
          if (Date.now() < suppressStageClickUntilRef.current) return;
          if (selectedOverlayId) onSelectOverlay(null);
          if (editingOverlayId) onEditOverlay(null);
        }}
        className={`relative flex flex-1 items-center justify-center p-2 ${
          zoom === 'fit' ? 'overflow-hidden' : 'overflow-auto'
        }`}
      >
        <div
          className={`relative inline-block shrink-0 rounded-lg bg-white shadow-lg ring-1 transition-all ${
            dragImageOver
              ? 'ring-2 ring-indigo-500'
              : 'ring-black/8 dark:ring-white/10'
          }`}
          style={{
            width: renderedSize.width || 'auto',
            height: renderedSize.height || 'auto',
            ['--total-scale-factor' as string]: cssScale,
            ['--scale-round-x' as string]: '1px',
            ['--scale-round-y' as string]: '1px',
          }}
        >
          <canvas ref={canvasRef} className="block h-full w-full rounded-lg" />

          {/* Native PDF.js Selectable Text Layer (drag-select & Ctrl+C copy directly on the slide!) */}
          <div
            ref={textLayerRef}
            onMouseDown={(e) => {
              e.stopPropagation();
              if (Date.now() < suppressStageClickUntilRef.current) return;
              if (selectedOverlayId) onSelectOverlay(null);
              if (editingOverlayId) onEditOverlay(null);
            }}
            onCopy={(e) => {
              const sel = window.getSelection()?.toString();
              if (!sel) return;
              // Convert Unicode Mathematical Alphanumeric symbols (𝑺𝒙𝒇𝒏𝟐𝟎 -> Sxfn20) to standard text
              const cleaned = sel
                .replace(/[\u{1D400}-\u{1D7FF}]/gu, (ch) => ch.normalize('NFKC'))
                .replace(/\uFFFD/g, '');
              if (cleaned !== sel) {
                e.preventDefault();
                e.clipboardData.setData('text/plain', cleaned);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className={`textLayer z-10 rounded-lg ${
              drawingMode ? 'pointer-events-none select-none' : 'pointer-events-auto select-text'
            }`}
          />

          {rendering && !renderedSize.width && (
            <div className="flex h-96 w-[640px] items-center justify-center text-stone-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}

          {/* Interactive Overlay Layer: Pins + Direct Text/Image Overlays + Box Draw */}
          <div
            ref={overlayRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`absolute inset-0 z-20 rounded-lg ${
              drawingMode
                ? textMode && !altHeld
                  ? 'pointer-events-auto cursor-text bg-indigo-950/[0.03]'
                  : 'pointer-events-auto cursor-crosshair bg-amber-950/[0.04]'
                : 'pointer-events-none'
            }`}
          >
            {/* Saved On-Slide Text & Image Annotations */}
            {showAnnotations && (
              <SlideOverlayLayer
                overlays={overlays}
                slideWidth={renderedSize.width}
                slideHeight={renderedSize.height}
                selectedId={selectedOverlayId}
                editingId={editingOverlayId}
                interactive={!selectMode && !textMode}
                onSelect={onSelectOverlay}
                onStartEdit={onEditOverlay}
                onChangeOverlay={onUpdateOverlay}
                onDeleteOverlay={onDeleteOverlay}
              />
            )}

            {/* Saved Pin Annotations */}
            {showAnnotations &&
              pins.map((pin) => {
                const isHighlighted = highlightedPinId === pin.id;
                return (
                  <div
                    key={pin.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onClickPin(pin);
                    }}
                    title={
                      pin.label
                        ? `标注 ${formatPinBadge(pin.number)}: ${pin.label}`
                        : `点击定位标注 ${formatPinBadge(pin.number)} 的问答`
                    }
                    style={{
                      left: `${pin.rect.x * 100}%`,
                      top: `${pin.rect.y * 100}%`,
                      width: `${pin.rect.width * 100}%`,
                      height: `${pin.rect.height * 100}%`,
                    }}
                    className={`pointer-events-auto group absolute cursor-pointer rounded-md border-2 transition-all ${
                      isHighlighted
                        ? 'pin-highlight-pulse z-20 border-amber-500 bg-amber-400/20'
                        : 'z-10 border-amber-500/75 bg-amber-300/10 hover:border-amber-500 hover:bg-amber-400/20'
                    }`}
                  >
                    <span
                      className={`absolute -top-3 -left-2.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white shadow-sm transition-transform group-hover:scale-110 ${
                        isHighlighted ? 'scale-110 bg-indigo-600' : 'bg-amber-500'
                      }`}
                    >
                      {formatPinBadge(pin.number)}
                    </span>
                  </div>
                );
              })}

            {/* Active Drag Box (Text Box Draw OR Region Select) */}
            {displayRect && (
              <div
                style={{
                  left: `${displayRect.x * 100}%`,
                  top: `${displayRect.y * 100}%`,
                  width: `${displayRect.width * 100}%`,
                  height: `${displayRect.height * 100}%`,
                }}
                className={`pointer-events-none absolute z-30 rounded-md border-2 border-dashed shadow-[0_0_0_1px_rgba(255,255,255,0.85)] ${
                  dragKind === 'text'
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-amber-500 bg-amber-500/12'
                }`}
              >
                {dragKind === 'text' && previewTextFontPx > 0 && (
                  <>
                    <div
                      className={`absolute left-0 inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm ${
                        displayRect.y < 0.08 ? 'top-full mt-1' : 'bottom-full mb-1'
                      }`}
                    >
                      <span>字号 {previewTextFontPx}px</span>
                      <span className="opacity-65">·</span>
                      <span>行宽 {previewTextWidthPx}px</span>
                    </div>
                    {previewDragPxW >= previewTextFontPx + 4 && (
                      <div className="flex h-full w-full items-center overflow-hidden px-1 py-0.5">
                        <span
                          style={{ fontSize: `${previewTextFontPx}px`, lineHeight: 1.25 }}
                          className="whitespace-nowrap font-normal text-indigo-700/45 select-none"
                        >
                          {previewDragPxW >= previewTextFontPx * 4.2 ? '示例文字 Aa' : '字'}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Floating Quick Action Toolbar for Completed Region Selection */}
            {pendingSelection && !dragStart && (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.min(Math.max(pendingSelection.rect.x * 100, 2), 48)}%`,
                  top:
                    pendingSelection.rect.y + pendingSelection.rect.height > 0.78
                      ? `${Math.max(2, pendingSelection.rect.y * 100 - 12)}%`
                      : `${Math.min(92, (pendingSelection.rect.y + pendingSelection.rect.height) * 100 + 2)}%`,
                }}
                className="pointer-events-auto absolute z-40 flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-white/95 p-1.5 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
              >
                {chatMode === 'web' ? (
                  <button
                    type="button"
                    disabled={copyingCrop}
                    onClick={async () => {
                      setCopyingCrop(true);
                      try {
                        await onCopySelectionForWebAi(pendingSelection);
                      } finally {
                        setCopyingCrop(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Copy className="h-3 w-3" />
                    {copyingCrop ? '复制中...' : '复制框选图给网页 AI'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onQuickAskSelection(pendingSelection, '请详细解释我框选出的这一部分内容。')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
                    >
                      <Sparkles className="h-3 w-3" />
                      解释这里
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onQuickAskSelection(
                          pendingSelection,
                          '请一步步推导或拆解我框选区域的公式/逻辑，并说明每个符号的含义。'
                        )
                      }
                      className="rounded-lg bg-indigo-50 px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30"
                    >
                      推导公式
                    </button>
                    <button
                      type="button"
                      onClick={() => onAttachSelectionToComposer(pendingSelection)}
                      className="rounded-lg border border-stone-200 bg-white px-2 py-1 font-medium text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      自定义提问
                    </button>
                    <button
                      type="button"
                      disabled={copyingCrop}
                      onClick={async () => {
                        setCopyingCrop(true);
                        try {
                          await onCopySelectionForWebAi(pendingSelection);
                        } finally {
                          setCopyingCrop(false);
                        }
                      }}
                      title="复制此局部图到剪贴板，用于粘贴到 Gemini 等网页 AI"
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 font-medium text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Copy className="h-3 w-3" />
                      复制图
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={snipping}
                  onClick={async () => {
                    setSnipping(true);
                    try {
                      await onSnipSelectionToNote(pendingSelection);
                    } finally {
                      setSnipping(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                >
                  <ImagePlus className="h-3 w-3" />
                  {snipping ? '贴图中...' : '贴图进笔记'}
                </button>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600 dark:hover:bg-slate-800"
                  title="取消框选"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Vertical Quick Dock: 框选 + 页图 (sits flush in bottom-right corner beside AI input box, steals 0px from PPT!) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-2.5 bottom-2.5 z-30 flex w-[46px] flex-col gap-1.5"
      >
        <button
          type="button"
          onClick={() => onToggleSelectMode(!selectMode)}
          title={
            selectMode
              ? '拖拽框选公式或图表（按 ESC 退出）'
              : '框选局部复制给右侧 AI（快捷键 S，或按住 Alt 直接拖拽）'
          }
          className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-medium leading-tight shadow-md backdrop-blur-md transition-all ${
            selectMode
              ? 'border-amber-500 bg-amber-500 text-white'
              : 'border-stone-200/90 bg-white/92 text-stone-700 hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:border-amber-500'
          }`}
        >
          <Crosshair className="h-4 w-4 shrink-0" />
          <span>{selectMode ? '框选中' : '框选'}</span>
        </button>

        <button
          type="button"
          disabled={copyingFull || !pdfDoc}
          onClick={async () => {
            setCopyingFull(true);
            try {
              await onCopyFullSlideImage();
              setCopiedFullDone(true);
              window.setTimeout(() => setCopiedFullDone(false), 1800);
            } finally {
              setCopyingFull(false);
            }
          }}
          title="一键复制当前页高清图到剪贴板，去右侧 Gemini 按 Ctrl+V 提问"
          className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-medium leading-tight shadow-md backdrop-blur-md transition-colors disabled:opacity-50 ${
            copiedFullDone
              ? 'border-emerald-300 bg-emerald-50/95 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
              : 'border-stone-200/90 bg-white/92 text-stone-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200'
          }`}
        >
          {copiedFullDone ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <Copy className="h-4 w-4 shrink-0" />
          )}
          <span>{copiedFullDone ? '已复制' : copyingFull ? '...' : '页图'}</span>
        </button>
      </div>
      </div>

      {/* Collapsible Speaker Notes Drawer */}
      {speakerNotes.trim().length > 0 && showSpeakerNotes && (
        <div className="max-h-28 shrink-0 overflow-y-auto border-t border-stone-200/80 bg-white/95 px-4 py-2 text-xs leading-relaxed text-stone-600 whitespace-pre-wrap dark:border-slate-800 dark:bg-[#171a21] dark:text-slate-300">
          {speakerNotes}
        </div>
      )}

      {/* Unified Compact Bottom Bar: Left Nav/Zoom/Annotations + Right Quick Actions (clears expanded Chrome side-panel chip at bottom-right!) */}
      <div
        className={`flex h-10 shrink-0 items-center justify-between gap-2 border-t border-stone-200/80 bg-[#f3f1ec] pl-2.5 text-xs dark:border-slate-800 dark:bg-[#14171d] ${
          rightEdgeClearance ? 'pr-[184px]' : 'pr-2.5'
        }`}
      >
        {/* Left Cluster: Page Stepper, Zoom, Annotations Toggle, Speaker Notes */}
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center rounded-lg border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              disabled={pageNumber <= 1}
              onClick={() => onChangePage(pageNumber - 1)}
              className="px-1.5 py-1 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              title="上一页 (← / ↑ 或向上滚轮)"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[50px] px-1 text-center text-[11.5px] font-medium tabular-nums text-stone-700 dark:text-slate-200">
              {pageNumber} / {pageCount}
            </span>
            <button
              type="button"
              disabled={pageNumber >= pageCount}
              onClick={() => onChangePage(pageNumber + 1)}
              className="px-1.5 py-1 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              title="下一页 (→ / ↓ 或向下滚轮)"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden shrink-0 items-center rounded-lg border border-stone-200 bg-white lg:flex dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => stepZoom(-0.15)}
              className="px-1.5 py-1 text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="缩小 (Ctrl + 滚轮)"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom('fit')}
              className="min-w-[42px] px-1 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="适应窗口"
            >
              {zoomPercent}
            </button>
            <button
              type="button"
              onClick={() => stepZoom(0.15)}
              className="px-1.5 py-1 text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="放大 (Ctrl + 滚轮)"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {zoom !== 'fit' && (
              <button
                type="button"
                onClick={() => setZoom('fit')}
                className="border-l border-stone-200 px-1.5 py-1 text-stone-500 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-700"
                title="重置为自适应"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            )}
          </div>

          {totalAnnotations > 0 && (
            <button
              type="button"
              onClick={() => setShowAnnotations((v) => !v)}
              title={showAnnotations ? '隐藏页面上的文字/贴图/框选标注' : '显示页面上的标注'}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {showAnnotations ? (
                <Eye className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="hidden md:inline">标注</span>
              <span className="tabular-nums">({totalAnnotations})</span>
            </button>
          )}

          {speakerNotes.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setShowSpeakerNotes((v) => !v)}
              title="展开/收起 PPT 原演讲者备注"
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                showSpeakerNotes
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden lg:inline">备注</span>
              {showSpeakerNotes ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronUp className="h-3 w-3" />
              )}
            </button>
          )}
        </div>

        {/* Right Cluster: On-Slide Annotate (文字 / 贴图) + Notes Toggle (笔记) */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Direct On-Slide Annotations */}
          <button
            type="button"
            onClick={() => {
              onToggleTextMode(!textMode);
              if (!textMode) setShowAnnotations(true);
            }}
            title={
              textMode
                ? '拖拽画框输入文字（高度=字号，宽度=换行长度，按 Esc 退出）'
                : '直接在 PPT 上添加文字批注（快捷键 T，拖拽画框定字号与换行宽）'
            }
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11.5px] font-medium transition-all ${
              textMode
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                : 'border-stone-200 bg-white text-stone-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Type className="h-3.5 w-3.5 shrink-0" />
            <span>{textMode ? '画框中' : '文字'}</span>
          </button>

          <button
            type="button"
            disabled={pastingImage}
            onClick={async () => {
              setPastingImage(true);
              setShowAnnotations(true);
              try {
                await onPasteImageButton();
              } finally {
                setPastingImage(false);
              }
            }}
            title="直接粘贴剪贴板图片到当前 PPT（也可直接按 Ctrl+V 或拖入本地图片）"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11.5px] font-medium text-stone-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ImagePlus className="h-3.5 w-3.5 shrink-0" />
            <span>{pastingImage ? '贴图中' : '贴图'}</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-stone-300/80 dark:bg-slate-700" />

          <button
            type="button"
            onClick={onToggleSubPage}
            title={
              showSubPage
                ? '收起本页问答笔记，给 PPT 最大空间（快捷键 N）'
                : '展开本页问答笔记（快捷键 N）'
            }
            className={`relative inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-all ${
              showSubPage
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs hover:bg-indigo-700'
                : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5 shrink-0" />
            <span>笔记</span>
            {currentNoteCount > 0 ? (
              <span
                className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                  showSubPage
                    ? 'bg-amber-400 text-stone-950'
                    : 'bg-indigo-600 text-white'
                }`}
              >
                {currentNoteCount}
              </span>
            ) : (
              !showSubPage &&
              hasCurrentNote && (
                <span
                  className="ml-0.5 h-1.5 w-1.5 rounded-full bg-indigo-500"
                  title="本页已有笔记记录"
                />
              )
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
