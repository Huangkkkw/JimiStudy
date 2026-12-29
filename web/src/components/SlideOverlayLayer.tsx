import React, { useEffect, useRef } from 'react';
import { Bold, GripHorizontal, Minus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { OverlayBgStyle, SlideOverlay } from '@shared/types';

interface SlideOverlayLayerProps {
  overlays: SlideOverlay[];
  slideWidth: number;
  slideHeight: number;
  selectedId: string | null;
  editingId: string | null;
  interactive: boolean;
  onSelect: (id: string | null) => void;
  onStartEdit: (id: string | null) => void;
  onChangeOverlay: (id: string, patch: Partial<SlideOverlay>, commit?: boolean) => void;
  onDeleteOverlay: (id: string) => void;
}

const TEXT_COLORS = [
  { value: '#1e293b', label: '炭黑' },
  { value: '#dc2626', label: '批注红' },
  { value: '#2563eb', label: '重点蓝' },
  { value: '#059669', label: '笔记绿' },
  { value: '#7c3aed', label: '紫罗兰' },
];

const BG_STYLES: Array<{ value: OverlayBgStyle; label: string; preview: string }> = [
  { value: 'none', label: '透明底', preview: 'bg-transparent border-dashed border-stone-400' },
  { value: 'paper', label: '白底遮盖', preview: 'bg-white border-stone-300' },
  { value: 'yellow', label: '便签黄', preview: 'bg-amber-100 border-amber-300' },
  { value: 'indigo', label: '淡蓝底', preview: 'bg-indigo-100 border-indigo-300' },
];

function getBgClass(bgStyle?: OverlayBgStyle): string {
  switch (bgStyle) {
    case 'paper':
      return 'bg-white/94 shadow-xs ring-1 ring-stone-200/90';
    case 'yellow':
      return 'bg-amber-50/95 shadow-xs ring-1 ring-amber-300/75';
    case 'indigo':
      return 'bg-indigo-50/94 shadow-xs ring-1 ring-indigo-200/80';
    default:
      return 'bg-transparent';
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const SlideOverlayLayer: React.FC<SlideOverlayLayerProps> = ({
  overlays,
  slideWidth,
  slideHeight,
  selectedId,
  editingId,
  interactive,
  onSelect,
  onStartEdit,
  onChangeOverlay,
  onDeleteOverlay,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-focus & auto-grow textarea reliably on next frame when entering inline text editing
  useEffect(() => {
    if (!editingId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const len = el.value.length;
      el.setSelectionRange(len, len);
      el.style.height = 'auto';
      el.style.height = `${Math.max(el.scrollHeight, 24)}px`;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingId]);

  const startMove = (e: React.PointerEvent, overlay: SlideOverlay) => {
    if (!interactive || e.button !== 0 || editingId === overlay.id) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(overlay.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = overlay.x;
    const origY = overlay.y;
    let latestPatch: Partial<SlideOverlay> | null = null;

    const onMove = (ev: PointerEvent) => {
      if (slideWidth <= 0 || slideHeight <= 0) return;
      const dx = (ev.clientX - startX) / slideWidth;
      const dy = (ev.clientY - startY) / slideHeight;
      const maxX = Math.max(0, 1 - Math.min(overlay.width, 0.95));
      const maxY = Math.max(0, 1 - Math.min(overlay.height || 0.05, 0.95));
      latestPatch = {
        x: clamp(origX + dx, 0, maxX),
        y: clamp(origY + dy, 0, maxY),
      };
      onChangeOverlay(overlay.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) {
        onChangeOverlay(overlay.id, latestPatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeTextWidth = (e: React.PointerEvent, overlay: SlideOverlay) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const origW = overlay.width;
    let latestPatch: Partial<SlideOverlay> | null = null;

    const onMove = (ev: PointerEvent) => {
      if (slideWidth <= 0) return;
      const dx = (ev.clientX - startX) / slideWidth;
      const nextW = clamp(origW + dx, 0.035, 1 - overlay.x);
      latestPatch = { width: nextW };
      onChangeOverlay(overlay.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) onChangeOverlay(overlay.id, latestPatch, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startScaleTextCorner = (e: React.PointerEvent, overlay: SlideOverlay) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = overlay.width;
    const origFont = overlay.fontSize ?? 0.028;
    let latestPatch: Partial<SlideOverlay> | null = null;

    const onMove = (ev: PointerEvent) => {
      if (slideWidth <= 0 || slideHeight <= 0) return;
      const dx = (ev.clientX - startX) / slideWidth;
      const dy = (ev.clientY - startY) / slideHeight;
      const nextW = clamp(origW + dx, 0.035, 1 - overlay.x);
      const nextFont = clamp(origFont + dy * 0.8, 0.014, 0.16);
      latestPatch = { width: nextW, fontSize: Number(nextFont.toFixed(4)) };
      onChangeOverlay(overlay.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) onChangeOverlay(overlay.id, latestPatch, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeImage = (
    e: React.PointerEvent,
    overlay: SlideOverlay,
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = overlay.x;
    const origY = overlay.y;
    const origW = overlay.width;
    const origH = overlay.height;
    const ratio =
      overlay.aspectRatio ||
      (slideWidth > 0 && slideHeight > 0 && origH > 0
        ? (origW * slideWidth) / (origH * slideHeight)
        : 1.4);

    const hasW = handle.includes('w');
    const hasE = handle.includes('e');
    const hasN = handle.includes('n');
    const hasS = handle.includes('s');
    const isCorner = (hasW || hasE) && (hasN || hasS);

    let latestPatch: Partial<SlideOverlay> | null = null;

    const onMove = (ev: PointerEvent) => {
      if (slideWidth <= 0 || slideHeight <= 0) return;
      const dx = (ev.clientX - startX) / slideWidth;
      const dy = (ev.clientY - startY) / slideHeight;

      const minW = 0.04;
      const minH = 0.04;

      let nextX = origX;
      let nextY = origY;
      let nextW = origW;
      let nextH = origH;

      // Hold Shift on a corner handle to lock original aspect ratio; otherwise stretch freely!
      if (isCorner && ev.shiftKey) {
        const dirX = hasE ? 1 : -1;
        const maxW = hasE ? 1 - origX : origX + origW;
        nextW = clamp(origW + dx * dirX, minW, Math.max(minW, maxW));
        nextH = (nextW * slideWidth) / (ratio * slideHeight);

        const maxH = hasS ? 1 - origY : origY + origH;
        if (nextH > maxH) {
          nextH = Math.max(minH, maxH);
          nextW = (nextH * slideHeight * ratio) / slideWidth;
        }
        nextX = hasE ? origX : clamp(origX + (origW - nextW), 0, 1 - nextW);
        nextY = hasS ? origY : clamp(origY + (origH - nextH), 0, 1 - nextH);
      } else {
        if (hasE) {
          nextW = clamp(origW + dx, minW, 1 - origX);
        } else if (hasW) {
          const maxLeft = origX + origW - minW;
          nextX = clamp(origX + dx, 0, maxLeft);
          nextW = origX + origW - nextX;
        }

        if (hasS) {
          nextH = clamp(origH + dy, minH, 1 - origY);
        } else if (hasN) {
          const maxTop = origY + origH - minH;
          nextY = clamp(origY + dy, 0, maxTop);
          nextH = origY + origH - nextY;
        }
      }

      latestPatch = { x: nextX, y: nextY, width: nextW, height: nextH };
      onChangeOverlay(overlay.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) onChangeOverlay(overlay.id, latestPatch, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const resetImageAspectRatio = (overlay: SlideOverlay) => {
    if (!overlay.aspectRatio || slideWidth <= 0 || slideHeight <= 0) return;
    let nextW = overlay.width;
    let nextH = (nextW * slideWidth) / (overlay.aspectRatio * slideHeight);
    if (nextH > 0.9) {
      nextH = 0.9;
      nextW = (nextH * slideHeight * overlay.aspectRatio) / slideWidth;
    }
    const nextX = clamp(overlay.x, 0, Math.max(0, 1 - nextW));
    const nextY = clamp(overlay.y, 0, Math.max(0, 1 - nextH));
    onChangeOverlay(overlay.id, { x: nextX, y: nextY, width: nextW, height: nextH }, true);
  };

  return (
    <>
      {overlays.map((overlay) => {
        const isSelected = selectedId === overlay.id;
        const isEditing = editingId === overlay.id;
        const toolbarBelow = overlay.y < 0.13;

        if (overlay.type === 'image') {
          return (
            <div
              key={overlay.id}
              onPointerDown={(e) => startMove(e, overlay)}
              onClick={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                onSelect(overlay.id);
              }}
              style={{
                left: `${overlay.x * 100}%`,
                top: `${overlay.y * 100}%`,
                width: `${overlay.width * 100}%`,
                height: `${overlay.height * 100}%`,
              }}
              className={`group absolute select-none rounded-md transition-shadow ${
                interactive ? 'pointer-events-auto cursor-move' : 'pointer-events-none'
              } ${
                isSelected
                  ? 'z-30 ring-2 ring-indigo-500 shadow-lg'
                  : 'z-15 hover:ring-1 hover:ring-indigo-400/70'
              }`}
            >
              {overlay.imageUrl && (
                <img
                  src={overlay.imageUrl}
                  alt="页面贴图"
                  draggable={false}
                  className="h-full w-full rounded-md object-fill shadow-xs"
                />
              )}

              {isSelected && interactive && (
                <>
                  {/* Mini floating toolbar */}
                  <div
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute right-0 z-40 flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200/90 bg-white/95 px-1.5 py-1 text-[11px] shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 ${
                      toolbarBelow ? '-bottom-9' : '-top-9'
                    }`}
                  >
                    <span className="px-1 text-[10px] text-stone-400">
                      自由拉伸 · Shift 等比
                    </span>
                    {overlay.aspectRatio && (
                      <button
                        type="button"
                        onClick={() => resetImageAspectRatio(overlay)}
                        title="恢复图片原始宽高比"
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-stone-600 hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3 w-3" />
                        原比例
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteOverlay(overlay.id)}
                      title="删除图片 (Delete)"
                      className="rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* 4 Corner resize handles (free resize; hold Shift for aspect-ratio lock) */}
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                    const posClass =
                      corner === 'nw'
                        ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                        : corner === 'ne'
                          ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                          : corner === 'sw'
                            ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                            : '-bottom-1.5 -right-1.5 cursor-nwse-resize';
                    return (
                      <div
                        key={corner}
                        onPointerDown={(e) => startResizeImage(e, overlay, corner)}
                        title="自由拖拽缩放（按住 Shift 锁定等比）"
                        className={`absolute z-30 h-3 w-3 rounded-xs border-2 border-indigo-600 bg-white shadow-xs ${posClass}`}
                      />
                    );
                  })}

                  {/* 4 Edge resize handles (independent horizontal / vertical stretching) */}
                  <div
                    onPointerDown={(e) => startResizeImage(e, overlay, 'n')}
                    title="上下拉伸高度"
                    className="absolute -top-1.5 left-1/2 z-30 h-2.5 w-6 -translate-x-1/2 cursor-ns-resize rounded-full border border-indigo-600 bg-white shadow-xs"
                  />
                  <div
                    onPointerDown={(e) => startResizeImage(e, overlay, 's')}
                    title="上下拉伸高度"
                    className="absolute -bottom-1.5 left-1/2 z-30 h-2.5 w-6 -translate-x-1/2 cursor-ns-resize rounded-full border border-indigo-600 bg-white shadow-xs"
                  />
                  <div
                    onPointerDown={(e) => startResizeImage(e, overlay, 'w')}
                    title="左右拉伸宽度"
                    className="absolute top-1/2 -left-1.5 z-30 h-6 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-indigo-600 bg-white shadow-xs"
                  />
                  <div
                    onPointerDown={(e) => startResizeImage(e, overlay, 'e')}
                    title="左右拉伸宽度"
                    className="absolute top-1/2 -right-1.5 z-30 h-6 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-indigo-600 bg-white shadow-xs"
                  />
                </>
              )}
            </div>
          );
        }

        // Text Overlay
        const fontScale = overlay.fontSize ?? 0.028;
        const fontPx = Math.max(10, Math.min(96, Math.round(fontScale * Math.max(slideHeight, 360))));
        const color = overlay.color || '#dc2626';
        const bgClass = getBgClass(overlay.bgStyle);

        return (
          <div
            key={overlay.id}
            onPointerDown={(e) => {
              if (!isEditing) startMove(e, overlay);
            }}
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect(overlay.id);
              // If an empty text box was clicked, jump straight into editing
              if (!isEditing && !(overlay.text || '').trim()) {
                onStartEdit(overlay.id);
              }
            }}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect(overlay.id);
              onStartEdit(overlay.id);
            }}
            style={{
              left: `${overlay.x * 100}%`,
              top: `${overlay.y * 100}%`,
              width: `${overlay.width * 100}%`,
              minWidth: '24px',
            }}
            className={`group absolute rounded-md transition-shadow ${bgClass} ${
              interactive
                ? isEditing
                  ? 'pointer-events-auto cursor-text'
                  : 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            } ${
              isSelected || isEditing
                ? 'z-30 ring-2 ring-indigo-500/90'
                : 'z-20 hover:ring-1 hover:ring-dashed hover:ring-indigo-400/80'
            }`}
          >
            {/* Floating Typography Mini-Toolbar */}
            {(isSelected || isEditing) && interactive && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className={`absolute left-0 z-40 flex flex-nowrap items-center gap-1 rounded-xl border border-stone-200/90 bg-white/96 px-1.5 py-1 text-[11px] whitespace-nowrap shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/96 ${
                  toolbarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                {/* Move handle when editing */}
                {isEditing && (
                  <span
                    onPointerDown={(e) => {
                      onStartEdit(null);
                      startMove(e, overlay);
                    }}
                    title="拖动文字框位置"
                    className="cursor-move rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  >
                    <GripHorizontal className="h-3.5 w-3.5" />
                  </span>
                )}

                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => onStartEdit(overlay.id)}
                    title="编辑文字（或双击文本框）"
                    className="rounded p-1 text-stone-600 hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}

                {/* Font size - / + */}
                <div className="flex items-center rounded-md border border-stone-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      const next = clamp(Number((fontScale - 0.004).toFixed(4)), 0.014, 0.16);
                      onChangeOverlay(overlay.id, { fontSize: next }, true);
                    }}
                    title="减小字号"
                    className="px-1 py-0.5 text-stone-600 hover:bg-stone-100 dark:text-slate-300"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[26px] text-center text-[10px] font-semibold tabular-nums text-stone-600 dark:text-slate-300">
                    {fontPx}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = clamp(Number((fontScale + 0.004).toFixed(4)), 0.014, 0.16);
                      onChangeOverlay(overlay.id, { fontSize: next }, true);
                    }}
                    title="增大字号"
                    className="px-1 py-0.5 text-stone-600 hover:bg-stone-100 dark:text-slate-300"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>

                {/* Bold toggle */}
                <button
                  type="button"
                  onClick={() => onChangeOverlay(overlay.id, { bold: !overlay.bold }, true)}
                  title="加粗"
                  className={`rounded p-1 transition-colors ${
                    overlay.bold
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-slate-300'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>

                <div className="mx-0.5 h-3.5 w-px bg-stone-200 dark:bg-slate-700" />

                {/* Text Colors */}
                <div className="flex items-center gap-1">
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      onClick={() => onChangeOverlay(overlay.id, { color: c.value }, true)}
                      style={{ backgroundColor: c.value }}
                      className={`h-3.5 w-3.5 rounded-full transition-transform hover:scale-115 ${
                        color === c.value ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                      }`}
                    />
                  ))}
                </div>

                <div className="mx-0.5 h-3.5 w-px bg-stone-200 dark:bg-slate-700" />

                {/* Background Styles */}
                <div className="flex items-center gap-1">
                  {BG_STYLES.map((bg) => (
                    <button
                      key={bg.value}
                      type="button"
                      title={bg.label}
                      onClick={() => onChangeOverlay(overlay.id, { bgStyle: bg.value }, true)}
                      className={`h-3.5 w-3.5 rounded-xs border transition-transform hover:scale-110 ${bg.preview} ${
                        (overlay.bgStyle || 'none') === bg.value
                          ? 'ring-2 ring-indigo-500 ring-offset-1'
                          : ''
                      }`}
                    />
                  ))}
                </div>

                <div className="mx-0.5 h-3.5 w-px bg-stone-200 dark:bg-slate-700" />

                <button
                  type="button"
                  onClick={() => onDeleteOverlay(overlay.id)}
                  title="删除文字标注 (Delete)"
                  className="rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Text Content or Inline Auto-Growing Textarea (line-height 1.25 + py-0.5 matches drawn box height 1:1!) */}
            <div className="px-1 py-0.5">
              {isEditing ? (
                <textarea
                  ref={textareaRef}
                  data-ignore-smart-paste="1"
                  value={overlay.text || ''}
                  placeholder="输入文字..."
                  rows={1}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const el = e.currentTarget;
                    el.style.height = 'auto';
                    el.style.height = `${Math.max(el.scrollHeight, Math.round(fontPx * 1.25))}px`;
                    onChangeOverlay(overlay.id, { text: el.value }, false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                      e.preventDefault();
                      e.stopPropagation();
                      const val = (overlay.text || '').trim();
                      if (!val) {
                        onDeleteOverlay(overlay.id);
                      } else {
                        onChangeOverlay(overlay.id, { text: overlay.text }, true);
                        onStartEdit(null);
                      }
                    }
                  }}
                  onBlur={() => {
                    const val = (overlay.text || '').trim();
                    if (!val) {
                      onDeleteOverlay(overlay.id);
                    } else {
                      onChangeOverlay(overlay.id, { text: overlay.text }, true);
                      onStartEdit(null);
                    }
                  }}
                  style={{
                    fontSize: `${fontPx}px`,
                    lineHeight: 1.25,
                    color,
                    fontWeight: overlay.bold ? 600 : 400,
                  }}
                  className="block w-full resize-none overflow-hidden bg-transparent p-0 focus:outline-none placeholder:text-stone-400/70"
                />
              ) : (
                <div
                  style={{
                    fontSize: `${fontPx}px`,
                    lineHeight: 1.25,
                    color,
                    fontWeight: overlay.bold ? 600 : 400,
                  }}
                  className="whitespace-pre-wrap break-words select-none"
                >
                  {overlay.text || (
                    <span className="italic opacity-45">点击输入...</span>
                  )}
                </div>
              )}
            </div>

            {/* Right-edge Wrap-Width Handle & Bottom-Right Scale Handle */}
            {(isSelected || isEditing) && interactive && (
              <>
                <div
                  onPointerDown={(e) => startResizeTextWidth(e, overlay)}
                  title="左右拖拽调整换行宽度"
                  className="absolute top-1/2 -right-1.5 z-30 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-indigo-600 bg-white shadow-xs"
                />
                <div
                  onPointerDown={(e) => startScaleTextCorner(e, overlay)}
                  title="拖拽同时调整换行宽度与字号"
                  className="absolute -right-1.5 -bottom-1.5 z-30 h-3 w-3 cursor-nwse-resize rounded-xs border-2 border-indigo-600 bg-white shadow-xs"
                />
              </>
            )}
          </div>
        );
      })}
    </>
  );
};
