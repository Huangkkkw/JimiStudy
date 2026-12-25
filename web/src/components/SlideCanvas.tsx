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
} from 'lucide-react';
import type { ChatMode, PinAnnotation, RegionRect } from '@shared/types';
import { renderRegionCropToDataUrl, type PDFDoc } from '../lib/pdf';

export interface PendingSelection {
  rect: RegionRect;
  cropDataUrl: string;
}

interface SlideCanvasProps {
  pdfDoc: PDFDoc | null;
  pageNumber: number;
  pageCount: number;
  pins: PinAnnotation[];
  speakerNotes: string;
  chatMode: ChatMode;
  showSubPage: boolean;
  hasCurrentNote: boolean;
  currentNoteCount: number;
  selectMode: boolean;
  highlightedPinId: string | null;
  pendingSelection: PendingSelection | null;
  onToggleSubPage: () => void;
  onToggleSelectMode: (val: boolean) => void;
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
  speakerNotes,
  chatMode,
  showSubPage,
  hasCurrentNote,
  currentNoteCount,
  selectMode,
  highlightedPinId,
  pendingSelection,
  onToggleSubPage,
  onToggleSelectMode,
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [stageSize, setStageSize] = useState({ width: 800, height: 540 });
  const [basePageSize, setBasePageSize] = useState({ width: 960, height: 540 });
  const [rendering, setRendering] = useState(false);
  const [showPins, setShowPins] = useState(true);
  const [showSpeakerNotes, setShowSpeakerNotes] = useState(false);
  const [snipping, setSnipping] = useState(false);
  const [copyingFull, setCopyingFull] = useState(false);
  const [copiedFullDone, setCopiedFullDone] = useState(false);
  const [copyingCrop, setCopyingCrop] = useState(false);

  // Dragging box state (normalized 0..1)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  // Mouse-wheel slide flipping refs (smooth for both notched wheels and laptop trackpads)
  const wheelLockUntilRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const latestPageRef = useRef({ pageNumber, pageCount, zoom });
  latestPageRef.current = { pageNumber, pageCount, zoom };
  const onChangePageRef = useRef(onChangePage);
  onChangePageRef.current = onChangePage;

  // Track stage container resize for auto-fit (ignore 0-size transient frames)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - 20;
      const h = el.clientHeight - 20;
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
      // Ctrl + Wheel => smooth zoom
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

      // When zoomed in and scrollable, let vertical scroll happen until reaching top/bottom edge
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

      // Normalize deltaMode (line vs pixel)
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

  // Compute target display size synchronously for 60fps instant resize when toggling Notes or dragging divider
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
          // Ignore PDF.js RenderingCancelledException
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

  const getNormalizedPoint = (e: React.PointerEvent): { x: number; y: number } | null => {
    if (!overlayRef.current) return null;
    const bounds = overlayRef.current.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // Allow drag-select either when selectMode is ON or when holding Alt key
    if (!selectMode && !e.altKey) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onClearSelection();
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStart) return;
    const pt = getNormalizedPoint(e);
    if (pt) setDragCurrent(pt);
  };

  const handlePointerUp = async (e: React.PointerEvent) => {
    if (!dragStart || !dragCurrent) return;
    const start = dragStart;
    const end = getNormalizedPoint(e) || dragCurrent;
    setDragStart(null);
    setDragCurrent(null);

    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);

    // Require minimum selection box size (at least 1.5% in each axis)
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

  const zoomPercent =
    zoom === 'fit'
      ? '自适应'
      : `${Math.round(zoom * 100)}%`;

  const stepZoom = (delta: number) => {
    setZoom((prev) => {
      const base = prev === 'fit' ? 1.0 : prev;
      return Math.max(0.5, Math.min(2.6, Number((base + delta).toFixed(2))));
    });
  };

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-row bg-[#eae7df] dark:bg-[#0d0f13]">
      {/* Left Main Area: Maximized PPT Stage + Ultra-Slim Bottom Status/Nav Bar */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Main Scrollable Slide Stage */}
        <div
          ref={stageRef}
          className="relative flex flex-1 items-center justify-center overflow-auto p-2.5"
        >
        <div
          className="relative inline-block shrink-0 rounded-lg bg-white shadow-lg ring-1 ring-black/8 dark:ring-white/10"
          style={{
            width: renderedSize.width || 'auto',
            height: renderedSize.height || 'auto',
          }}
        >
          <canvas ref={canvasRef} className="block h-full w-full rounded-lg" />

          {rendering && !renderedSize.width && (
            <div className="flex h-96 w-[640px] items-center justify-center text-stone-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}

          {/* Interactive Overlay: Pins + Box Selection */}
          <div
            ref={overlayRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`absolute inset-0 rounded-lg ${
              selectMode ? 'cursor-crosshair bg-indigo-950/5' : ''
            }`}
          >
            {/* Saved Pin Annotations */}
            {showPins &&
              pins.map((pin) => {
                const isHighlighted = highlightedPinId === pin.id;
                return (
                  <div
                    key={pin.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onClickPin(pin);
                    }}
                    title={pin.label ? `标注 ${formatPinBadge(pin.number)}: ${pin.label}` : `点击定位标注 ${formatPinBadge(pin.number)} 的问答`}
                    style={{
                      left: `${pin.rect.x * 100}%`,
                      top: `${pin.rect.y * 100}%`,
                      width: `${pin.rect.width * 100}%`,
                      height: `${pin.rect.height * 100}%`,
                    }}
                    className={`group absolute cursor-pointer rounded-md border-2 transition-all ${
                      isHighlighted
                        ? 'pin-highlight-pulse z-20 border-amber-500 bg-amber-400/20'
                        : 'z-10 border-amber-500/75 bg-amber-300/10 hover:border-amber-500 hover:bg-amber-400/20'
                    }`}
                  >
                    <span
                      className={`absolute -top-3 -left-2.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white shadow-sm transition-transform group-hover:scale-110 ${
                        isHighlighted ? 'bg-indigo-600 scale-110' : 'bg-amber-500'
                      }`}
                    >
                      {formatPinBadge(pin.number)}
                    </span>
                  </div>
                );
              })}

            {/* Active Drag or Pending Region Box */}
            {displayRect && (
              <div
                style={{
                  left: `${displayRect.x * 100}%`,
                  top: `${displayRect.y * 100}%`,
                  width: `${displayRect.width * 100}%`,
                  height: `${displayRect.height * 100}%`,
                }}
                className="pointer-events-none absolute z-30 rounded-md border-2 border-dashed border-indigo-500 bg-indigo-500/12 shadow-[0_0_0_1px_rgba(255,255,255,0.8)]"
              />
            )}

            {/* Floating Quick Action Toolbar for Completed Selection */}
            {pendingSelection && !dragStart && (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.min(Math.max(pendingSelection.rect.x * 100, 2), 50)}%`,
                  top:
                    pendingSelection.rect.y + pendingSelection.rect.height > 0.78
                      ? `${Math.max(2, pendingSelection.rect.y * 100 - 12)}%`
                      : `${Math.min(92, (pendingSelection.rect.y + pendingSelection.rect.height) * 100 + 2)}%`,
                }}
                className="absolute z-40 flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-white/95 p-1.5 text-xs shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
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

      {/* Collapsible Speaker Notes Drawer (only expanded when clicked) */}
      {speakerNotes.trim().length > 0 && showSpeakerNotes && (
        <div className="max-h-28 shrink-0 overflow-y-auto border-t border-stone-200/80 bg-white/95 px-4 py-2 text-xs leading-relaxed text-stone-600 whitespace-pre-wrap dark:border-slate-800 dark:bg-[#171a21] dark:text-slate-300">
          {speakerNotes}
        </div>
      )}

      {/* Ultra-Slim Bottom Bar: Page Nav, Zoom, Pins, Speaker Notes */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-t border-stone-200/80 bg-[#f3f1ec] px-3 text-xs dark:border-slate-800 dark:bg-[#14171d]">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              disabled={pageNumber <= 1}
              onClick={() => onChangePage(pageNumber - 1)}
              className="px-1.5 py-0.5 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              title="上一页 (← 或向上滚轮)"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[54px] px-1.5 text-center font-medium tabular-nums text-stone-700 dark:text-slate-200">
              {pageNumber} / {pageCount}
            </span>
            <button
              type="button"
              disabled={pageNumber >= pageCount}
              onClick={() => onChangePage(pageNumber + 1)}
              className="px-1.5 py-0.5 text-stone-600 hover:bg-stone-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-700"
              title="下一页 (→ 或向下滚轮)"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center rounded-lg border border-stone-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => stepZoom(-0.15)}
              className="px-1.5 py-0.5 text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="缩小"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom('fit')}
              className="min-w-[44px] px-1.5 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="适应窗口"
            >
              {zoomPercent}
            </button>
            <button
              type="button"
              onClick={() => stepZoom(0.15)}
              className="px-1.5 py-0.5 text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-700"
              title="放大"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {zoom !== 'fit' && (
              <button
                type="button"
                onClick={() => setZoom('fit')}
                className="border-l border-stone-200 px-1.5 py-0.5 text-stone-500 hover:bg-stone-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-700"
                title="重置为自适应"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            )}
          </div>

          {pins.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPins((v) => !v)}
              title={showPins ? '隐藏页面上的问答锚点框' : '显示页面上的问答锚点框'}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-0.5 text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {showPins ? <Eye className="h-3.5 w-3.5 shrink-0" /> : <EyeOff className="h-3.5 w-3.5 shrink-0" />}
              <span>标注 ({pins.length})</span>
            </button>
          )}

          {speakerNotes.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setShowSpeakerNotes((v) => !v)}
              title="展开/收起 PPT 原演讲者备注"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-0.5 transition-colors ${
                showSpeakerNotes
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">备注</span>
              {showSpeakerNotes ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronUp className="h-3 w-3" />
              )}
            </button>
          )}
        </div>

        <span className="hidden text-[11px] text-stone-400 md:inline dark:text-slate-500">
          滚轮翻页 · Ctrl+滚轮缩放 · Alt+拖拽框选
        </span>
      </div>
      </div>

      {/* Right-Edge Vertical Quick Action Rail (sits flush along the divider line next to Chrome's Gemini sidebar, lifted cleanly above bottom-right corner notch!) */}
      <div className="flex w-[54px] shrink-0 flex-col items-center justify-end gap-2 border-l border-stone-200/80 bg-[#f3f1ec] px-1.5 pt-3 pb-14 dark:border-slate-800 dark:bg-[#14171d]">
        <button
          type="button"
          onClick={() => onToggleSelectMode(!selectMode)}
          title={
            selectMode
              ? '拖拽框选公式或图表（按 ESC 退出）'
              : '框选局部复制给右侧 AI（快捷键 S，或按住 Alt 直接拖拽）'
          }
          className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-medium leading-tight transition-all ${
            selectMode
              ? 'border-amber-500 bg-amber-500 text-white shadow-xs'
              : 'border-stone-200 bg-white text-stone-700 hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-amber-500'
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
          className={`flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-medium leading-tight transition-colors disabled:opacity-50 ${
            copiedFullDone
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-stone-200 bg-white text-stone-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          {copiedFullDone ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <Copy className="h-4 w-4 shrink-0" />
          )}
          <span>{copiedFullDone ? '已复制' : copyingFull ? '...' : '页图'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSubPage}
          title={
            showSubPage
              ? '收起本页问答笔记，给 PPT 最大空间（快捷键 N）'
              : '展开本页问答笔记（快捷键 N）'
          }
          className={`relative flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-semibold leading-tight transition-all ${
            showSubPage
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs hover:bg-indigo-700'
              : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
          }`}
        >
          <StickyNote className="h-4 w-4 shrink-0" />
          <span>笔记</span>
          {currentNoteCount > 0 ? (
            <span
              className={`absolute -top-1.5 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold shadow-xs ${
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
                className="absolute top-1 right-1 h-2 w-2 rounded-full bg-indigo-500"
                title="本页已有笔记记录"
              />
            )
          )}
        </button>
      </div>
    </div>
  );
};
