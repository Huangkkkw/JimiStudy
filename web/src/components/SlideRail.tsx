import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, StickyNote } from 'lucide-react';
import type { MasteryStatus, PageSummary } from '@shared/types';
import type { PDFDoc } from '../lib/pdf';

interface SlideRailProps {
  pdfDoc: PDFDoc | null;
  pageCount: number;
  currentPage: number;
  pageSummaries: Record<number, PageSummary>;
  onSelectPage: (pageNumber: number) => void;
}

type RailFilter = 'all' | 'noted' | 'difficult';

const MASTERY_DOT: Record<MasteryStatus, string> = {
  none: '',
  difficult: 'bg-amber-500',
  review: 'bg-sky-500',
  mastered: 'bg-emerald-500',
};

const ThumbnailItem: React.FC<{
  pdfDoc: PDFDoc | null;
  pageNumber: number;
  active: boolean;
  summary?: PageSummary;
  onClick: () => void;
}> = ({ pdfDoc, pageNumber, active, summary, onClick }) => {
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!pdfDoc || !containerRef.current) return;
    let cancelled = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();

        (async () => {
          try {
            const page = await pdfDoc.getPage(pageNumber);
            if (cancelled || !canvasRef.current) return;
            const baseVp = page.getViewport({ scale: 1 });
            const scale = 220 / Math.max(baseVp.width, 1);
            const vp = page.getViewport({ scale });
            const canvas = canvasRef.current;
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
            if (!cancelled) setRendered(true);
          } catch {
            // ignore render cancellation
          }
        })();
      },
      { rootMargin: '180px' }
    );

    observer.observe(containerRef.current);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    if (active && containerRef.current) {
      containerRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [active]);

  const qaTurns = summary ? (summary.cardCount ?? 0) + Math.ceil(summary.messageCount / 2) : 0;

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={onClick}
      className={`group relative flex w-full flex-col rounded-xl border p-1.5 text-left transition-all ${
        active
          ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-500/15'
          : 'border-transparent hover:border-stone-300 hover:bg-stone-100/70 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
      }`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-stone-200/80 bg-stone-100 dark:border-slate-700 dark:bg-slate-800/80">
        <canvas
          ref={canvasRef}
          className={`h-full w-full object-contain transition-opacity duration-200 ${
            rendered ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center text-xs font-medium text-stone-300">
            {pageNumber}
          </div>
        )}
        {summary?.mastery && summary.mastery !== 'none' && (
          <span
            title={
              summary.mastery === 'difficult'
                ? '重点难点'
                : summary.mastery === 'review'
                  ? '待复习'
                  : '已掌握'
            }
            className={`absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${MASTERY_DOT[summary.mastery]}`}
          />
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between px-0.5 text-[11px]">
        <span
          className={`font-semibold ${
            active ? 'text-indigo-700 dark:text-indigo-300' : 'text-stone-500 dark:text-slate-400'
          }`}
        >
          第 {pageNumber} 页
        </span>

        <div className="flex items-center gap-1.5 text-stone-400 dark:text-slate-500">
          {summary?.hasNote && (
            <span title="本页有笔记" className="text-indigo-500 dark:text-indigo-400">
              <StickyNote className="h-3 w-3" />
            </span>
          )}
          {qaTurns > 0 && (
            <span
              title={`${qaTurns} 轮 AI 问答`}
              className="inline-flex items-center gap-0.5 font-medium text-sky-600 dark:text-sky-400"
            >
              <MessageSquare className="h-3 w-3" />
              {qaTurns}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};

export const SlideRail: React.FC<SlideRailProps> = ({
  pdfDoc,
  pageCount,
  currentPage,
  pageSummaries,
  onSelectPage,
}) => {
  const [filter, setFilter] = useState<RailFilter>('all');

  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => {
    const s = pageSummaries[p];
    if (filter === 'noted')
      return Boolean(s?.hasNote || (s?.messageCount ?? 0) > 0 || (s?.overlayCount ?? 0) > 0);
    if (filter === 'difficult') return s?.mastery === 'difficult' || s?.mastery === 'review';
    return true;
  });

  return (
    <aside className="flex h-full w-48 shrink-0 flex-col border-r border-stone-200/80 bg-white dark:border-slate-800 dark:bg-[#171a21]">
      {/* Filter Pills */}
      <div className="flex items-center gap-1 border-b border-stone-200/70 p-2 dark:border-slate-800">
        {(
          [
            ['all', '全部'],
            ['noted', '有记录'],
            ['difficult', '难点'],
          ] as Array<[RailFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`flex-1 rounded-md py-1 text-[11px] font-medium transition-colors ${
              filter === key
                ? 'bg-indigo-600 text-white'
                : 'text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Scrollable Thumbnails */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {pages.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-400 dark:text-slate-500">
            该筛选下暂无页面
          </div>
        ) : (
          pages.map((p) => (
            <ThumbnailItem
              key={p}
              pdfDoc={pdfDoc}
              pageNumber={p}
              active={p === currentPage}
              summary={pageSummaries[p]}
              onClick={() => onSelectPage(p)}
            />
          ))
        )}
      </div>
    </aside>
  );
};
