import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Printer,
  Search,
  Flame,
  Clock,
  CheckCircle2,
  StickyNote,
  MessageSquare,
  ExternalLink,
  FolderTree,
  Tags,
  Loader2,
  Sun,
  Moon,
  EyeOff,
  Eye,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { Course, DigestPageItem, MasteryStatus, NotesDigestResponse } from '@shared/types';
import { api } from '../lib/api';
import { getCourseColorStyle } from '../lib/courseColors';
import { MarkdownRenderer } from './MarkdownRenderer';

interface NotesHubProps {
  courses: Course[];
  initialCourseId?: string;
  initialDeckId?: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBack: () => void;
  onJumpToSlide: (deckId: string, pageNumber: number) => void;
}

const MASTERY_META: Record<
  MasteryStatus,
  { label: string; heading: string; pillClass: string }
> = {
  difficult: {
    label: '重点难点',
    heading: '重点难点',
    pillClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  },
  review: {
    label: '待复习',
    heading: '待复习',
    pillClass: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
  },
  mastered: {
    label: '已掌握',
    heading: '已掌握',
    pillClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  none: {
    label: '常规笔记',
    heading: '常规学习笔记',
    pillClass: 'bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300',
  },
};

export const NotesHub: React.FC<NotesHubProps> = ({
  courses,
  initialCourseId = '',
  initialDeckId = '',
  theme,
  onToggleTheme,
  onBack,
  onJumpToSlide,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(initialCourseId);
  const [selectedDeckId, setSelectedDeckId] = useState<string>(initialDeckId);
  const [groupBy, setGroupBy] = useState<'course' | 'mastery'>('course');
  const [masteryFilter, setMasteryFilter] = useState<MasteryStatus | 'all'>('all');
  const [includeQa, setIncludeQa] = useState<boolean>(false);
  const [selfTestMode, setSelfTestMode] = useState<boolean>(false);
  const [revealedCardIds, setRevealedCardIds] = useState<Record<string, boolean>>({});
  const [searchText, setSearchText] = useState('');

  const [digest, setDigest] = useState<NotesDigestResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await api.getNotesDigest({
          courseId: selectedDeckId ? undefined : selectedCourseId || undefined,
          deckId: selectedDeckId || undefined,
          mastery: masteryFilter,
          includeQa,
        });
        if (!cancelled) setDigest(res);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedCourseId, selectedDeckId, masteryFilter, includeQa]);

  const filteredItems = useMemo(() => {
    const items = digest?.items || [];
    const q = searchText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.note.toLowerCase().includes(q) ||
        item.cards?.some(
          (c) => c.question.toLowerCase().includes(q) || c.answer.toLowerCase().includes(q)
        ) ||
        item.deckTitle.toLowerCase().includes(q) ||
        item.courseName.toLowerCase().includes(q) ||
        (includeQa && item.messages.some((m) => m.content.toLowerCase().includes(q)))
    );
  }, [digest?.items, searchText, includeQa]);

  // Group by Course -> Chapter (Deck)
  const courseGrouped = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        courseName: string;
        courseColor: DigestPageItem['courseColor'];
        decks: Map<string, { deckId: string; deckTitle: string; items: DigestPageItem[] }>;
      }
    >();
    for (const item of filteredItems) {
      const cKey = item.courseId || '__unassigned__';
      if (!map.has(cKey)) {
        map.set(cKey, {
          id: cKey,
          courseName: item.courseName,
          courseColor: item.courseColor,
          decks: new Map(),
        });
      }
      const cg = map.get(cKey)!;
      if (!cg.decks.has(item.deckId)) {
        cg.decks.set(item.deckId, {
          deckId: item.deckId,
          deckTitle: item.deckTitle,
          items: [],
        });
      }
      cg.decks.get(item.deckId)!.items.push(item);
    }
    return Array.from(map.values()).map((c) => ({
      ...c,
      decks: Array.from(c.decks.values()),
    }));
  }, [filteredItems]);

  // Group by Mastery category
  const masteryGrouped = useMemo(() => {
    const order: MasteryStatus[] = ['difficult', 'review', 'mastered', 'none'];
    return order
      .map((key) => ({
        key,
        ...MASTERY_META[key],
        items: filteredItems.filter((i) => i.mastery === key),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const exportUrl = api.classifiedExportUrl({
    courseId: selectedDeckId ? undefined : selectedCourseId || undefined,
    deckId: selectedDeckId || undefined,
    groupBy,
    mastery: masteryFilter,
    includeQa,
  });

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderPageCard = (item: DigestPageItem, showCourseContext: boolean) => {
    const mMeta = MASTERY_META[item.mastery];
    const hasCards = Array.isArray(item.cards) && item.cards.length > 0;
    const hasNote = item.note.trim().length > 0;

    return (
      <article
        key={`${item.deckId}-${item.pageNumber}`}
        className="print-avoid-break rounded-2xl border border-stone-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-[#171a21]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {showCourseContext && (
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${getCourseColorStyle(item.courseColor).badge}`}
              >
                {item.courseName}
              </span>
            )}
            {showCourseContext && (
              <span className="text-xs font-semibold text-stone-700 dark:text-slate-200">
                {item.deckTitle}
              </span>
            )}
            <span className="rounded-md bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
              第 {item.pageNumber} 页
            </span>
            {item.mastery !== 'none' && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${mMeta.pillClass}`}>
                {mMeta.label}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onJumpToSlide(item.deckId, item.pageNumber)}
            className="no-print inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
            title="跳回原课件这一页查看 PPT"
          >
            <span>查看原 PPT</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        {/* Structured Q&A Note Cards (Question as clear heading, supports Self-Test hide-answer mode!) */}
        {hasCards && (
          <div className="space-y-3">
            {item.cards.map((card, cIdx) => {
              const hidden = selfTestMode && !revealedCardIds[card.id];
              return (
                <div
                  key={card.id}
                  className="overflow-hidden rounded-xl border border-stone-200/80 bg-stone-50/50 dark:border-slate-800 dark:bg-slate-900/40"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!selfTestMode) return;
                      setRevealedCardIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }));
                    }}
                    className={`flex w-full items-start justify-between gap-2.5 px-4 py-3 text-left sm:px-5 ${
                      selfTestMode
                        ? 'cursor-pointer hover:bg-stone-100/80 dark:hover:bg-slate-800/70'
                        : 'cursor-default'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {selfTestMode && (
                        <span className="mt-0.5 shrink-0 text-indigo-500">
                          {hidden ? (
                            <ChevronRight className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      )}
                      <span className="mt-0.5 shrink-0 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/20 dark:text-indigo-300 dark:ring-indigo-500/30">
                        Q{cIdx + 1}
                      </span>
                      <span className="text-[15px] font-semibold leading-snug text-pretty text-stone-900 dark:text-slate-100">
                        {card.question}
                      </span>
                    </div>
                    {selfTestMode && (
                      <span className="no-print mt-0.5 shrink-0 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        {hidden ? '点击看答案' : '收起答案'}
                      </span>
                    )}
                  </button>

                  {!hidden && (
                    <div className="border-t border-stone-200/70 bg-white px-4 py-4 sm:px-5 sm:py-4.5 dark:border-slate-800 dark:bg-[#171a21]">
                      {card.cropImageUrl && (
                        <img
                          src={card.cropImageUrl}
                          alt="框选区域"
                          className="mb-3.5 max-h-40 rounded-lg border border-stone-200 bg-white object-contain dark:border-slate-700"
                        />
                      )}
                      <MarkdownRenderer content={card.answer} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {hasNote && (
          <div className={hasCards ? 'mt-4 border-t border-stone-100 pt-3 dark:border-slate-800' : ''}>
            <MarkdownRenderer content={item.note} />
          </div>
        )}

        {!hasCards && !hasNote && (
          <p className="text-xs italic text-stone-400 dark:text-slate-500">
            （本页暂无笔记内容，已因重点标记或问答收录）
          </p>
        )}

        {includeQa && item.messages.length > 0 && (
          <div className="mt-4 space-y-2.5 rounded-xl border border-stone-200/80 bg-stone-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-slate-300">
              <MessageSquare className="h-3.5 w-3.5 text-sky-500" />
              <span>AI 问答记录（{Math.ceil(item.messages.length / 2)} 轮）</span>
            </div>
            {item.messages.map((msg) => (
              <div key={msg.id} className="text-sm">
                {msg.role === 'user' ? (
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                    Q：{msg.content}
                  </div>
                ) : (
                  <div className="mt-1 pl-3 border-l-2 border-indigo-200 dark:border-indigo-500/40">
                    <MarkdownRenderer content={msg.content} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="flex h-full flex-col bg-[#f6f5f1] text-stone-900 dark:bg-[#111318] dark:text-slate-100">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-stone-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-[#171a21]/90">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>返回</span>
          </button>
          <div className="h-4 w-px bg-stone-200 dark:bg-slate-700" />
          <div className="flex items-center gap-2">
            <BookOpen className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
            <h1 className="text-sm font-bold">纯笔记阅读 & 一键分类导出</h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelfTestMode((v) => !v);
              setRevealedCardIds({});
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              selfTestMode
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
            title="隐藏全部答案，只展示你问过的问题列表，点击问题再核对答案"
          >
            {selfTestMode ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{selfTestMode ? '显示全部答案' : '自测：只看问题'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="通过浏览器打印或另存为 PDF 讲义（含公式与局部截图）"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>打印 / 存 PDF</span>
          </button>

          <a
            href={exportUrl}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              一键导出分类笔记 (.md)
            </span>
          </a>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Split: Filter & TOC Sidebar + Book-style Reading Stream */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Controls & Outline */}
        <aside className="no-print flex w-72 shrink-0 flex-col border-r border-stone-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#171a21]">
          {/* Search inside notes */}
          <div className="relative mb-4">
            <Search className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="在笔记中快速检索..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50/70 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          {/* Classification Mode */}
          <div className="mb-4">
            <div className="mb-1.5 text-[11px] font-semibold text-stone-400 dark:text-slate-500">
              分类方式（同步用于一键导出）
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 text-xs dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setGroupBy('course')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition-colors ${
                  groupBy === 'course'
                    ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                <FolderTree className="h-3.5 w-3.5" />
                <span>按课程章节</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('mastery')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition-colors ${
                  groupBy === 'mastery'
                    ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                <Tags className="h-3.5 w-3.5" />
                <span>按重点分类</span>
              </button>
            </div>
          </div>

          {/* Scope Filter: Course */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-stone-400 dark:text-slate-500">
              <span>课程范围</span>
              {selectedDeckId && (
                <button
                  type="button"
                  onClick={() => setSelectedDeckId('')}
                  className="text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  切回全部章节
                </button>
              )}
            </div>
            <select
              value={selectedDeckId ? '' : selectedCourseId}
              onChange={(e) => {
                setSelectedDeckId('');
                setSelectedCourseId(e.target.value);
              }}
              className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">全部课程与课件</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__unassigned__">未归类课件</option>
            </select>
          </div>

          {/* Mastery Filter Pills */}
          <div className="mb-4">
            <div className="mb-1.5 text-[11px] font-semibold text-stone-400 dark:text-slate-500">
              筛选标记状态
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {(
                [
                  ['all', '全部', StickyNote],
                  ['difficult', '重点难点', Flame],
                  ['review', '待复习', Clock],
                  ['mastered', '已掌握', CheckCircle2],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMasteryFilter(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                    masteryFilter === key
                      ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500/50 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Include AI Q&A Switch */}
          <label className="mb-4 flex cursor-pointer items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/50">
            <span className="font-medium text-stone-700 dark:text-slate-200">
              同时显示/导出 AI 问答
            </span>
            <input
              type="checkbox"
              checked={includeQa}
              onChange={(e) => setIncludeQa(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>

          {/* Interactive Table of Contents */}
          <div className="mb-1.5 text-[11px] font-semibold text-stone-400 dark:text-slate-500">
            笔记目录（共 {filteredItems.length} 页）
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
            {groupBy === 'course'
              ? courseGrouped.map((cg) => (
                  <div key={cg.id}>
                    <button
                      type="button"
                      onClick={() => scrollToSection(`course-${cg.id}`)}
                      className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-semibold text-stone-800 hover:bg-stone-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${getCourseColorStyle(cg.courseColor).dot}`}
                      />
                      <span className="truncate">{cg.courseName}</span>
                    </button>
                    <div className="mt-0.5 ml-3 space-y-0.5 border-l border-stone-200 pl-2 dark:border-slate-800">
                      {cg.decks.map((dg) => (
                        <button
                          key={dg.deckId}
                          type="button"
                          onClick={() => scrollToSection(`deck-${dg.deckId}`)}
                          className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <span className="truncate">{dg.deckTitle}</span>
                          <span className="ml-1 shrink-0 text-[10px] text-stone-400">
                            {dg.items.length}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              : masteryGrouped.map((mg) => (
                  <button
                    key={mg.key}
                    type="button"
                    onClick={() => scrollToSection(`mastery-${mg.key}`)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left font-medium text-stone-700 hover:bg-stone-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span>{mg.heading}</span>
                    <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">
                      {mg.items.length}
                    </span>
                  </button>
                ))}
          </div>
        </aside>

        {/* Right Pure Reading Stream */}
        <main className="print-container flex-1 overflow-y-auto px-6 py-8 md:px-10">
          <div className="mx-auto max-w-3xl">
            {loading ? (
              <div className="flex items-center justify-center py-24 text-sm text-stone-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
                正在整理分类笔记...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white py-20 text-center dark:border-slate-800 dark:bg-[#171a21]">
                <StickyNote className="mx-auto h-10 w-10 text-stone-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-stone-700 dark:text-slate-300">
                  当前筛选条件下暂无笔记
                </p>
                <p className="mt-1 text-xs text-stone-400 dark:text-slate-500">
                  在课件学习页面记下笔记、摘录 AI 回答或打上「重点难点」标记后，这里会自动按课程与章节为你汇总。
                </p>
              </div>
            ) : groupBy === 'course' ? (
              <div className="space-y-10">
                {courseGrouped.map((cg) => (
                  <section key={cg.id} id={`course-${cg.id}`} className="scroll-mt-6">
                    <div className="mb-4 flex items-center gap-2.5 border-b-2 border-stone-200 pb-2 dark:border-slate-700">
                      <span
                        className={`h-3 w-3 rounded-full ${getCourseColorStyle(cg.courseColor).dot}`}
                      />
                      <h2 className="text-xl font-bold tracking-tight">{cg.courseName}</h2>
                    </div>

                    <div className="space-y-8">
                      {cg.decks.map((dg) => (
                        <div key={dg.deckId} id={`deck-${dg.deckId}`} className="scroll-mt-6">
                          <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-stone-700 dark:text-slate-200">
                            <span className="h-4 w-1 rounded-full bg-indigo-500" />
                            <span>{dg.deckTitle}</span>
                            <span className="text-xs font-normal text-stone-400">
                              （{dg.items.length} 页）
                            </span>
                          </h3>
                          <div className="space-y-4">
                            {dg.items.map((item) => renderPageCard(item, false))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="space-y-10">
                {masteryGrouped.map((mg) => (
                  <section key={mg.key} id={`mastery-${mg.key}`} className="scroll-mt-6">
                    <div className="mb-4 flex items-center justify-between border-b-2 border-stone-200 pb-2 dark:border-slate-700">
                      <h2 className="text-xl font-bold tracking-tight">{mg.heading}</h2>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${mg.pillClass}`}>
                        共 {mg.items.length} 页
                      </span>
                    </div>
                    <div className="space-y-4">
                      {mg.items.map((item) => renderPageCard(item, true))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
