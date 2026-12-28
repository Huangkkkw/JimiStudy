import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  ChevronDown,
  ChevronRight,
  Pencil,
  Trash2,
  Check,
  X,
  Plus,
  MapPin,
  Copy,
  ChevronsUpDown,
  Loader2,
  Sparkles,
  EyeOff,
  Eye,
} from 'lucide-react';
import type { QaNoteCard } from '@shared/types';
import {
  parseClipboardToQaPairs,
  readRichClipboard,
  type ParsedQaPair,
} from '../lib/clipboardParser';
import { MarkdownRenderer } from './MarkdownRenderer';
import { formatPinBadge, type PendingSelection } from './SlideCanvas';

interface QaNotesPanelProps {
  pageNumber: number;
  cards: QaNoteCard[];
  legacyNote: string;
  attachedSelection: PendingSelection | null;
  highlightedCardId: string | null;
  saving: boolean;
  onAddCards: (items: ParsedQaPair[], sourceLabel?: string) => Promise<void>;
  onUpdateCard: (cardId: string, patch: { question?: string; answer?: string }) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onConvertLegacyNoteToCard: () => Promise<void>;
  onClearLegacyNote: () => Promise<void>;
  onClearAttachedSelection: () => void;
  onClickPinBadge: (pinId: string) => void;
}

export const QaNotesPanel: React.FC<QaNotesPanelProps> = ({
  pageNumber,
  cards,
  legacyNote,
  attachedSelection,
  highlightedCardId,
  saving,
  onAddCards,
  onUpdateCard,
  onDeleteCard,
  onConvertLegacyNoteToCard,
  onClearLegacyNote,
  onClearAttachedSelection,
  onClickPinBadge,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editAnswer, setEditAnswer] = useState('');

  // Quick manual add card form
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualQuestion, setManualQuestion] = useState('');
  const [manualAnswer, setManualAnswer] = useState('');

  const [pasteFeedback, setPasteFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pasteInputRef = useRef<HTMLInputElement | null>(null);
  const pastingLockRef = useRef(false);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setEditingCardId(null);
    setShowManualForm(false);
    setPasteFeedback('');
  }, [pageNumber]);

  useEffect(() => {
    if (highlightedCardId && cardRefs.current[highlightedCardId]) {
      setCollapsedIds((prev) => ({ ...prev, [highlightedCardId]: false }));
      cardRefs.current[highlightedCardId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [highlightedCardId]);

  const showTempFeedback = (msg: string) => {
    setPasteFeedback(msg);
    window.setTimeout(() => setPasteFeedback((cur) => (cur === msg ? '' : cur)), 2800);
  };

  const handleParsedPairs = async (html: string, plain: string) => {
    if (pastingLockRef.current) return;
    const { pairs, usedHtmlLatex } = parseClipboardToQaPairs({ html, plain, pageNumber });
    if (pairs.length === 0) {
      showTempFeedback('剪贴板里没有检测到有效文字，请先复制 Gemini 的问答内容');
      return;
    }
    pastingLockRef.current = true;
    try {
      await onAddCards(pairs, 'Gemini 网页版');
      showTempFeedback(
        pairs.length > 1
          ? `已自动拆分为 ${pairs.length} 张问答卡片${usedHtmlLatex ? '（已还原 LaTeX 公式）' : ''}`
          : `已生成问答卡片${usedHtmlLatex ? '（已还原 LaTeX 公式）' : ''}`
      );
    } finally {
      pastingLockRef.current = false;
    }
  };

  // Direct Ctrl+V paste handler (reads native text/html + text/plain without needing permission prompts!)
  const handleNativePaste = async (e: React.ClipboardEvent) => {
    // Do not hijack paste when editing inside an existing card or manual form
    const target = e.target as HTMLElement | null;
    if (target?.dataset.ignoreSmartPaste === '1') return;

    const html = e.clipboardData?.getData('text/html') || '';
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (!html && !plain) return;

    e.preventDefault();
    e.stopPropagation();
    if (pasteInputRef.current) pasteInputRef.current.value = '';
    await handleParsedPairs(html, plain);
  };

  // One-click button using Async Clipboard API (reads text/html too!)
  const handleButtonPaste = async () => {
    try {
      const { html, plain } = await readRichClipboard();
      if (!html.trim() && !plain.trim()) {
        showTempFeedback('剪贴板为空，请先在右侧 Gemini 复制「问题+回答」');
        return;
      }
      await handleParsedPairs(html, plain);
    } catch {
      showTempFeedback('请点击左侧粘贴栏直接按 Ctrl+V（支持直接还原公式）');
      pasteInputRef.current?.focus();
    }
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allCollapsed = cards.length > 0 && cards.every((c) => Boolean(collapsedIds[c.id]));

  const handleToggleAllCollapse = () => {
    if (allCollapsed) {
      setCollapsedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const c of cards) next[c.id] = true;
      setCollapsedIds(next);
    }
  };

  const startEditCard = (card: QaNoteCard) => {
    setEditingCardId(card.id);
    setEditQuestion(card.question);
    setEditAnswer(card.answer);
    setCollapsedIds((prev) => ({ ...prev, [card.id]: false }));
  };

  const saveEditCard = async () => {
    if (!editingCardId) return;
    await onUpdateCard(editingCardId, {
      question: editQuestion.trim() || `第 ${pageNumber} 页问题`,
      answer: editAnswer,
    });
    setEditingCardId(null);
  };

  const handleAddManual = async () => {
    if (!manualAnswer.trim() && !manualQuestion.trim()) return;
    await onAddCards(
      [
        {
          question: manualQuestion.trim() || `第 ${pageNumber} 页笔记`,
          answer: manualAnswer.trim() || manualQuestion.trim(),
        },
      ],
      '手动记录'
    );
    setManualQuestion('');
    setManualAnswer('');
    setShowManualForm(false);
  };

  const handleCopyCard = async (card: QaNoteCard) => {
    try {
      await navigator.clipboard.writeText(`### ${card.question}\n\n${card.answer}`);
      setCopiedId(card.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div
      onPaste={(e) => void handleNativePaste(e)}
      className="flex h-full min-h-0 flex-col"
    >
      {/* Top Action & Instant Paste Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200/70 bg-stone-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/40">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleButtonPaste()}
          title="读取剪贴板里的 Gemini 问答（自动还原公式、清理附件名，并按问题拆成卡片）"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ClipboardPaste className="h-3.5 w-3.5" />
          )}
          <span>粘贴问答卡片</span>
        </button>

        {/* Direct Ctrl+V Receiver Input (Zero permission prompts, reads rich text/html via container onPaste!) */}
        <input
          ref={pasteInputRef}
          type="text"
          readOnly
          placeholder="点此按 Ctrl+V 粘贴 Gemini 问答（自动还原公式并拆卡）"
          className="min-w-[160px] flex-1 cursor-text rounded-lg border border-dashed border-indigo-300/80 bg-white px-2.5 py-1.5 text-xs text-stone-600 placeholder:text-stone-400 focus:border-indigo-500 focus:outline-none dark:border-indigo-500/40 dark:bg-slate-900 dark:text-slate-200"
        />

        <div className="flex shrink-0 items-center gap-1">
          {cards.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAllCollapse}
              title={allCollapsed ? '展开全部答案' : '折叠全部答案（只看问题标题自测）'}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {allCollapsed ? (
                <>
                  <Eye className="h-3 w-3" />
                  <span>展开答案</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" />
                  <span>只看问题</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            title="手动新增一条问答/笔记卡片"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <Plus className="h-3 w-3" />
            <span>手动加卡</span>
          </button>
        </div>
      </div>

      {/* Transient Feedback */}
      {pasteFeedback && (
        <div className="border-b border-emerald-200/70 bg-emerald-50/80 px-3.5 py-1.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {pasteFeedback}
        </div>
      )}

      {/* Attached Region Selection Preview (if user just box-selected a formula on PPT) */}
      {attachedSelection && (
        <div className="mx-3 mt-2.5 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/75 p-2 dark:border-amber-500/30 dark:bg-amber-500/10">
          <img
            src={attachedSelection.cropDataUrl}
            alt="已绑定的框选区域"
            className="h-11 w-18 rounded-md border border-amber-200 bg-white object-contain dark:border-slate-700"
          />
          <div className="min-w-0 flex-1 text-xs">
            <div className="font-semibold text-amber-800 dark:text-amber-300">
              已绑定局部框选区域
            </div>
            <div className="text-[11px] text-amber-700/80 dark:text-amber-200/70">
              粘贴 Gemini 问答后，将自动在 PPT 对应位置生成编号标注图钉
            </div>
          </div>
          <button
            type="button"
            onClick={onClearAttachedSelection}
            className="rounded-lg p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300"
            title="取消框选绑定"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Optional Quick Manual Card Form */}
      {showManualForm && (
        <div className="mx-3 mt-2.5 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <input
            data-ignore-smart-paste="1"
            value={manualQuestion}
            onChange={(e) => setManualQuestion(e.target.value)}
            placeholder="问题标题（例如：为什么因果序列要按 z 降幂排列？）"
            className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
          />
          <textarea
            data-ignore-smart-paste="1"
            rows={3}
            value={manualAnswer}
            onChange={(e) => setManualAnswer(e.target.value)}
            placeholder="答案或要点内容（支持 Markdown 与 $LaTeX$ 公式）..."
            className="w-full resize-none rounded-lg border border-stone-200 bg-white p-2.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="rounded-lg px-2.5 py-1 text-xs text-stone-500 hover:bg-stone-200/60 dark:text-slate-400"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving || (!manualQuestion.trim() && !manualAnswer.trim())}
              onClick={() => void handleAddManual()}
              className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              保存卡片
            </button>
          </div>
        </div>
      )}

      {/* Cards List (centered comfortable reading measure when panel is wide!) */}
      <div
        data-notes-scroll="1"
        className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-5"
      >
        <div className="mx-auto max-w-[780px] space-y-3.5">
        {cards.length === 0 && !legacyNote.trim() ? (
          <div
            tabIndex={0}
            className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-2xl border border-dashed border-stone-200 bg-stone-50/50 px-5 py-7 text-center focus:border-indigo-400 focus:outline-none dark:border-slate-800 dark:bg-slate-900/30"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <h4 className="mt-2.5 text-sm font-bold text-stone-800 dark:text-slate-200">
              第 {pageNumber} 页 · 问答卡片笔记
            </h4>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500 dark:text-slate-400">
              在右侧 Gemini 提问后，直接<strong>鼠标拖选「问题 + 回答」按 Ctrl+C</strong>（或点 Gemini 复制），回来点下方按钮或直接按 <code>Ctrl+V</code>——自动还原清晰数学公式，并把你的问题做成标题卡片。
            </p>
            <button
              type="button"
              onClick={() => void handleButtonPaste()}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              从剪贴板导入问答卡片
            </button>
          </div>
        ) : (
          <>
            {cards.map((card, idx) => {
              const isCollapsed = Boolean(collapsedIds[card.id]);
              const isEditing = editingCardId === card.id;
              const isHighlighted = highlightedCardId === card.id;

              return (
                <article
                  key={card.id}
                  ref={(el) => {
                    cardRefs.current[card.id] = el;
                  }}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-2xs transition-all dark:bg-slate-900/70 ${
                    isHighlighted
                      ? 'border-amber-400 ring-2 ring-amber-400/40'
                      : 'border-stone-200/90 dark:border-slate-800'
                  }`}
                >
                  {/* Card Question Header */}
                  <div
                    onClick={() => {
                      if (!isEditing) toggleCollapse(card.id);
                    }}
                    className="group flex cursor-pointer items-start justify-between gap-3 bg-stone-50/55 px-4 py-3 transition-colors hover:bg-stone-100/60 sm:px-5 dark:bg-slate-800/40 dark:hover:bg-slate-800/75"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 text-stone-400">
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </span>

                      <span className="mt-0.5 shrink-0 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-700 ring-1 ring-indigo-200/80 dark:bg-indigo-500/20 dark:text-indigo-300 dark:ring-indigo-500/30">
                        Q{idx + 1}
                      </span>

                      {card.pinId && card.pinNumber && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClickPinBadge(card.pinId!);
                          }}
                          title="点击高亮 PPT 上对应的框选位置"
                          className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300/70 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/40"
                        >
                          <MapPin className="h-2.5 w-2.5" />
                          {formatPinBadge(card.pinNumber)}
                        </button>
                      )}

                      <h4
                        className="min-w-0 flex-1 line-clamp-2 text-[15px] font-semibold leading-snug text-pretty text-stone-900 dark:text-slate-100"
                        title={card.question}
                      >
                        {card.question}
                      </h4>
                    </div>

                    {/* Card Quick Actions */}
                    <div
                      className="flex shrink-0 items-center gap-0.5 opacity-55 transition-opacity group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => startEditCard(card)}
                        title="修改问题标题或答案"
                        className="rounded-md p-1 text-stone-500 hover:bg-white hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyCard(card)}
                        title="复制 Markdown"
                        className="rounded-md p-1 text-stone-500 hover:bg-white hover:text-stone-800 dark:text-slate-400 dark:hover:bg-slate-700"
                      >
                        {copiedId === card.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteCard(card.id)}
                        title="删除此问答卡片"
                        className="rounded-md p-1 text-stone-500 hover:bg-red-50 hover:text-red-500 dark:text-slate-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Body or Inline Editor */}
                  {isEditing ? (
                    <div className="space-y-2.5 border-t border-stone-200/70 p-3.5 dark:border-slate-800">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                          问题标题
                        </label>
                        <input
                          data-ignore-smart-paste="1"
                          value={editQuestion}
                          onChange={(e) => setEditQuestion(e.target.value)}
                          className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-semibold focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                          回答内容 (Markdown & LaTeX)
                        </label>
                        <textarea
                          data-ignore-smart-paste="1"
                          rows={6}
                          value={editAnswer}
                          onChange={(e) => setEditAnswer(e.target.value)}
                          className="w-full resize-y rounded-lg border border-stone-200 bg-white p-2.5 font-mono text-xs leading-relaxed focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCardId(null)}
                          className="rounded-lg px-3 py-1 text-xs text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEditCard()}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          保存修改
                        </button>
                      </div>
                    </div>
                  ) : (
                    !isCollapsed && (
                      <div className="border-t border-stone-100/90 px-4 py-4 sm:px-5 sm:py-4.5 dark:border-slate-800/80">
                        {card.cropImageUrl && (
                          <div className="mb-3.5">
                            <img
                              src={card.cropImageUrl}
                              alt="框选区域截图"
                              onClick={() => card.pinId && onClickPinBadge(card.pinId)}
                              className="max-h-36 cursor-pointer rounded-lg border border-stone-200 bg-white object-contain dark:border-slate-700"
                            />
                          </div>
                        )}
                        <MarkdownRenderer content={card.answer} />
                      </div>
                    )
                  )}
                </article>
              );
            })}

            {/* Backward-compatible legacy freeform note display if present */}
            {legacyNote.trim() && (
              <article className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white dark:border-slate-800 dark:bg-slate-900/70">
                <div className="flex items-center justify-between gap-2 bg-stone-50/80 px-3.5 py-2 text-xs dark:bg-slate-800/50">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-stone-600 dark:text-slate-300">
                    <ChevronsUpDown className="h-3.5 w-3.5 text-stone-400" />
                    原有笔记内容
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onConvertLegacyNoteToCard()}
                      className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
                    >
                      转为问答卡片
                    </button>
                    <button
                      type="button"
                      onClick={() => void onClearLegacyNote()}
                      title="清空旧笔记"
                      className="rounded p-1 text-stone-400 hover:bg-red-50 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="border-t border-stone-100 px-4 py-4 sm:px-5 dark:border-slate-800/80">
                  <MarkdownRenderer content={legacyNote} />
                </div>
              </article>
            )}
          </>
        )}
        </div>
      </div>
    </div>
  );
};
