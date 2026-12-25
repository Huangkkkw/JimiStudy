import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Square,
  Sparkles,
  BookmarkPlus,
  Check,
  Copy,
  Trash2,
  Eye,
  FileText,
  Layers,
  X,
  AlertCircle,
  Settings,
  Loader2,
  MapPin,
  Eraser,
  Globe,
  Cpu,
  ExternalLink,
  ClipboardPaste,
  Image as ImageIcon,
  FileCode2,
} from 'lucide-react';
import type { ChatMessage, ChatMode, ModelProfile, WebAiTargetId } from '@shared/types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { formatPinBadge, type PendingSelection } from './SlideCanvas';

export const WEB_AI_TARGETS: Array<{
  id: WebAiTargetId;
  label: string;
  url: string;
}> = [
  { id: 'gemini', label: 'Gemini 网页版', url: 'https://gemini.google.com/app' },
  { id: 'chatgpt', label: 'ChatGPT 网页版', url: 'https://chatgpt.com' },
  { id: 'deepseek', label: 'DeepSeek 网页版', url: 'https://chat.deepseek.com' },
  { id: 'kimi', label: 'Kimi 网页版', url: 'https://kimi.moonshot.cn' },
  { id: 'doubao', label: '豆包网页版', url: 'https://www.doubao.com/chat/' },
];

interface ChatPanelProps {
  pageNumber: number;
  messages: ChatMessage[];
  chatMode: ChatMode;
  webAiTarget: WebAiTargetId;
  profiles: ModelProfile[];
  activeProfileId: string;
  includeNeighbors: boolean;
  streaming: boolean;
  streamingContent: string;
  streamingReasoning: string;
  streamingModelName: string;
  chatError: string;
  attachedSelection: PendingSelection | null;
  highlightedMessageId: string | null;
  summarizing: boolean;
  archivingWebQa: boolean;
  inputFocusNonce: number;
  onChangeChatMode: (mode: ChatMode) => void;
  onChangeWebAiTarget: (target: WebAiTargetId) => void;
  onChangeProfile: (profileId: string) => void;
  onToggleNeighbors: (val: boolean) => void;
  onSendMessage: (question: string) => void;
  onStopStreaming: () => void;
  onCopyFullSlideImage: () => Promise<void>;
  onCopyContextPrompt: () => Promise<void>;
  onArchiveWebQa: (args: {
    question: string;
    answer: string;
    sourceLabel: string;
    alsoAddToNote: boolean;
  }) => Promise<boolean>;
  onClearAttachedSelection: () => void;
  onExcerptToNote: (assistantMsg: ChatMessage, userQuestion?: string) => void;
  onSummarizeToNotes: () => void;
  onDeleteMessage: (messageId: string) => void;
  onClearMessages: () => void;
  onClickPinBadge: (pinId: string) => void;
  onOpenSettings: () => void;
  onDismissError: () => void;
}

const QUICK_PROMPTS = [
  '总结这一页的核心概念和要点',
  '用通俗的生活例子解释这一页讲的内容',
  '帮我一步步拆解这一页的公式或逻辑推导',
  '如果考试考到这一页，最容易出什么题或易错点？',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  pageNumber,
  messages,
  chatMode,
  webAiTarget,
  profiles,
  activeProfileId,
  includeNeighbors,
  streaming,
  streamingContent,
  streamingReasoning,
  streamingModelName,
  chatError,
  attachedSelection,
  highlightedMessageId,
  summarizing,
  archivingWebQa,
  inputFocusNonce,
  onChangeChatMode,
  onChangeWebAiTarget,
  onChangeProfile,
  onToggleNeighbors,
  onSendMessage,
  onStopStreaming,
  onCopyFullSlideImage,
  onCopyContextPrompt,
  onArchiveWebQa,
  onClearAttachedSelection,
  onExcerptToNote,
  onSummarizeToNotes,
  onDeleteMessage,
  onClearMessages,
  onClickPinBadge,
  onOpenSettings,
  onDismissError,
}) => {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [excerptedId, setExcerptedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // Web AI Companion states
  const [webQuestion, setWebQuestion] = useState('');
  const [webAnswer, setWebAnswer] = useState('');
  const [alsoAddToNote, setAlsoAddToNote] = useState(false);
  const [webActionHint, setWebActionHint] = useState('');
  const [copyingSlideBtn, setCopyingSlideBtn] = useState(false);
  const [copyingPromptBtn, setCopyingPromptBtn] = useState(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const webAnswerRef = useRef<HTMLTextAreaElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0];
  const missingApiKey =
    chatMode === 'api' &&
    activeProfile &&
    !activeProfile.apiKey?.trim() &&
    activeProfile.provider !== 'ollama';

  const currentWebTarget =
    WEB_AI_TARGETS.find((t) => t.id === webAiTarget) || WEB_AI_TARGETS[0];

  // Auto-scroll to bottom on new messages or streaming
  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth' });
  }, [messages.length, streamingContent, streamingReasoning]);

  // Focus composer when selection is attached
  useEffect(() => {
    if (inputFocusNonce > 0) {
      if (chatMode === 'web') {
        webAnswerRef.current?.focus();
      } else {
        inputRef.current?.focus();
      }
    }
  }, [inputFocusNonce, chatMode]);

  // Scroll to highlighted message when user clicks a pin on the slide
  useEffect(() => {
    if (highlightedMessageId && msgRefs.current[highlightedMessageId]) {
      msgRefs.current[highlightedMessageId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [highlightedMessageId]);

  // Reset per-page transient UI states on page switch
  useEffect(() => {
    setConfirmClear(false);
    setWebActionHint('');
  }, [pageNumber]);

  const handleSubmitApi = () => {
    const q = input.trim();
    if (!q || streaming) return;
    setInput('');
    onSendMessage(q);
  };

  const handleOpenSplitWebAi = () => {
    const availW = window.screen.availWidth || 1440;
    const availH = window.screen.availHeight || 900;
    const width = Math.max(480, Math.floor(availW * 0.48));
    const left = Math.max(0, availW - width);
    window.open(
      currentWebTarget.url,
      'studyhelper_web_ai',
      `width=${width},height=${availH},left=${left},top=0,resizable=yes,scrollbars=yes`
    );
  };

  const handleArchiveText = async (answerText: string) => {
    const cleaned = answerText.trim();
    if (!cleaned || archivingWebQa) return;
    const ok = await onArchiveWebQa({
      question: webQuestion.trim(),
      answer: cleaned,
      sourceLabel: currentWebTarget.label,
      alsoAddToNote,
    });
    if (ok) {
      setWebQuestion('');
      setWebAnswer('');
      setWebActionHint('');
    }
  };

  const handleReadClipboardAndArchive = async () => {
    if (archivingWebQa) return;
    // If user already pasted text into textarea, archive it directly
    if (webAnswer.trim()) {
      await handleArchiveText(webAnswer);
      return;
    }

    setWebActionHint('');
    try {
      if (!navigator.clipboard?.readText) {
        setWebActionHint('请直接在下方输入框按 Ctrl+V 粘贴回答，再点归档。');
        webAnswerRef.current?.focus();
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setWebActionHint('剪贴板里目前没有文字。请先在右侧网页 AI 点「复制」按钮，再点这里一键归档。');
        return;
      }
      await handleArchiveText(clipText);
    } catch {
      setWebActionHint('浏览器未授予自动读取剪贴板权限，请直接在下方框内按 Ctrl+V 粘贴后归档。');
      webAnswerRef.current?.focus();
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleExcerpt = (msg: ChatMessage, idx: number) => {
    const prevUserMsg =
      idx > 0 && messages[idx - 1].role === 'user' ? messages[idx - 1].content : undefined;
    onExcerptToNote(msg, prevUserMsg);
    setExcerptedId(msg.id);
    setTimeout(() => setExcerptedId(null), 1800);
  };

  const streamingPreviewContent = streamingReasoning
    ? `<details>\n<summary>深度思考过程</summary>\n\n${streamingReasoning}\n\n</details>\n\n${streamingContent}`
    : streamingContent;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Mode Switcher + Context Bar */}
      <div className="space-y-2 border-b border-stone-200/70 bg-stone-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/40">
        {/* Top Row: Web AI Companion vs API Direct */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-stone-200/75 p-0.5 text-[11px] dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onChangeChatMode('web')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors ${
                chatMode === 'web'
                  ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-stone-500 hover:text-stone-800 dark:text-slate-400'
              }`}
              title="配合分屏或浏览器侧边栏使用 Gemini / ChatGPT 网页版，零 API 费用且 100% 合规"
            >
              <Globe className="h-3 w-3" />
              <span>网页 AI (免 API)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeChatMode('api')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition-colors ${
                chatMode === 'api'
                  ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-stone-500 hover:text-stone-800 dark:text-slate-400'
              }`}
              title="配置 OpenAI 兼容 API Key 后在软件内直接流式对话"
            >
              <Cpu className="h-3 w-3" />
              <span>API 直连</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {chatMode === 'api' && messages.length > 0 && (
              <button
                type="button"
                disabled={summarizing || streaming}
                onClick={onSummarizeToNotes}
                title="让 AI 将本页所有多轮对话提炼成精简要点并写入本页笔记"
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                {summarizing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>{summarizing ? '提炼中...' : 'AI 提炼笔记'}</span>
              </button>
            )}

            {messages.length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1 rounded-lg bg-red-50 px-1.5 py-0.5 text-[11px] text-red-600 dark:bg-red-950/50 dark:text-red-300">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClear(false);
                      onClearMessages();
                    }}
                    className="font-semibold hover:underline"
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-stone-400 hover:text-stone-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={streaming}
                  onClick={() => setConfirmClear(true)}
                  title="清空本页问答记录"
                  className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-600 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              ))}
          </div>
        </div>

        {/* Second Row: Mode-Specific Controls */}
        {chatMode === 'web' ? (
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <select
                value={webAiTarget}
                onChange={(e) => onChangeWebAiTarget(e.target.value as WebAiTargetId)}
                className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {WEB_AI_TARGETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => onToggleNeighbors(!includeNeighbors)}
                title="点击「复制提示词」时一并附上前后页文字背景"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                  includeNeighbors
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Layers className="h-3 w-3" />
                <span>±1页</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenSplitWebAi}
              title="在屏幕右半边打开官方网页版 AI 窗口（100% 合规，使用你浏览器已登录账号）"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white shadow-2xs hover:bg-indigo-700"
            >
              <span>右侧打开 {currentWebTarget.label.replace('网页版', '').trim()}</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <select
              value={activeProfile?.id || ''}
              onChange={(e) => onChangeProfile(e.target.value)}
              title="快速切换 AI 模型"
              className="max-w-[185px] truncate rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 focus:border-indigo-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.supportsVision ? '👁 ' : '📝 '}
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onToggleNeighbors(!includeNeighbors)}
              title="开启后提问时会自动附带上一页与下一页的文字背景，适合跨页推导"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                includeNeighbors
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>±1页</span>
            </button>
          </div>
        )}
      </div>

      {/* API Key missing prompt (with 1-click switch to Web AI mode!) */}
      {missingApiKey && (
        <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <span>模型「{activeProfile?.name}」还未填 API Key</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeChatMode('web')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-800 dark:text-amber-200"
            >
              <Globe className="h-3 w-3" />
              改用免 API 网页协同
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-700"
            >
              <Settings className="h-3 w-3" />
              填 Key
            </button>
          </div>
        </div>
      )}

      {/* Messages List (Unified Archive for both Web AI & API modes!) */}
      <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-4">
        {messages.length === 0 && !streaming ? (
          chatMode === 'web' ? (
            <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/40 p-4 text-xs dark:border-indigo-500/25 dark:bg-indigo-500/8">
              <div className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300">
                <Globe className="h-4 w-4" />
                <span>第 {pageNumber} 页 · 免 API 网页 AI 协同模式</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-stone-600 dark:text-slate-300">
                配合分屏或浏览器侧边栏使用官方 {currentWebTarget.label}，零 API 费用且每页问答照样自动归档：
              </p>
              <ol className="mt-3 space-y-2 text-stone-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                    1
                  </span>
                  <span>
                    点上方 <strong>右侧打开 Gemini</strong>（或用 Edge/Chrome 侧边栏）并排显示。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                    2
                  </span>
                  <span>
                    点下方 <strong>复制本页图</strong>（或在 PPT 上<strong>框选局部</strong>点复制），去右侧直接 <code>Ctrl+V</code> 提问，完全不用外部截图。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                    3
                  </span>
                  <span>
                    点 Gemini 回答底部的「复制」，回到这里点 <strong>读取剪贴板一键归档</strong>，自动按页存档、渲染数学公式并生成页面图钉！
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <h4 className="mt-3 text-sm font-semibold text-stone-800 dark:text-slate-200">
                第 {pageNumber} 页 · 专属 AI 问答
              </h4>
              <p className="mt-1 max-w-[280px] text-xs leading-relaxed text-stone-500 dark:text-slate-400">
                直接提问即可，无需截图。系统会自动把本页画面与文字发给 AI，所有对话自动归档在这一页。
              </p>

              <div className="mt-5 flex w-full flex-col gap-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSendMessage(q)}
                    className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-left text-xs text-stone-700 transition-all hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/10"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          <>
            {messages.map((msg, idx) => {
              const isHighlighted = highlightedMessageId === msg.id;

              if (msg.role === 'user') {
                return (
                  <div
                    key={msg.id}
                    ref={(el) => {
                      msgRefs.current[msg.id] = el;
                    }}
                    className={`flex flex-col items-end transition-all ${
                      isHighlighted ? 'scale-[1.01]' : ''
                    }`}
                  >
                    <div
                      className={`group relative max-w-[92%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-sm shadow-xs ${
                        isHighlighted
                          ? 'bg-indigo-600 text-white ring-2 ring-amber-400'
                          : 'bg-indigo-600 text-white'
                      }`}
                    >
                      {(msg.pinId || msg.cropImageUrl) && (
                        <div className="mb-2 flex flex-col gap-1.5">
                          {msg.pinId && msg.pinNumber && (
                            <button
                              type="button"
                              onClick={() => onClickPinBadge(msg.pinId!)}
                              className="inline-flex w-fit items-center gap-1 rounded-md bg-amber-400/95 px-2 py-0.5 text-[11px] font-bold text-stone-950 hover:bg-amber-300"
                              title="点击高亮课件上对应的框选位置"
                            >
                              <MapPin className="h-3 w-3" />
                              框选标注 {formatPinBadge(msg.pinNumber)}
                            </button>
                          )}
                          {msg.cropImageUrl && (
                            <img
                              src={msg.cropImageUrl}
                              alt="框选区域"
                              onClick={() => msg.pinId && onClickPinBadge(msg.pinId)}
                              className="max-h-32 cursor-pointer rounded-lg border border-white/25 bg-white object-contain"
                            />
                          )}
                        </div>
                      )}

                      <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>

                      <button
                        type="button"
                        onClick={() => onDeleteMessage(msg.id)}
                        title="删除这条提问"
                        className="absolute -left-7 top-1.5 rounded p-1 text-stone-400 opacity-0 transition-opacity hover:bg-stone-200/70 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-slate-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  ref={(el) => {
                    msgRefs.current[msg.id] = el;
                  }}
                  className="group rounded-2xl border border-stone-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/70"
                >
                  {/* Assistant message top bar */}
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-stone-400 dark:text-slate-500">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-semibold text-indigo-600 dark:text-indigo-400">
                        {msg.modelName || 'AI 导师'}
                      </span>
                      {msg.modelName?.includes('网页') ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                          <Globe className="h-2.5 w-2.5" />
                          网页归档
                        </span>
                      ) : msg.usedVision ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          <Eye className="h-2.5 w-2.5" />
                          已看图
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-slate-800 dark:text-slate-400">
                          <FileText className="h-2.5 w-2.5" />
                          文本模式
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleExcerpt(msg, idx)}
                        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 font-medium transition-colors ${
                          excerptedId === msg.id
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25'
                        }`}
                        title="把这条回答一键摘录进本页笔记"
                      >
                        {excerptedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 shrink-0" />
                            已写入笔记
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3 w-3 shrink-0" />
                            摘录到笔记
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        title="复制 Markdown"
                        className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteMessage(msg.id)}
                        title="删除这条回答"
                        className="rounded p-1 text-stone-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <MarkdownRenderer content={msg.content} />
                </div>
              );
            })}

            {/* Live Streaming Bubble */}
            {streaming && (
              <div className="rounded-2xl border border-indigo-200 bg-white p-3.5 shadow-xs dark:border-indigo-500/30 dark:bg-slate-900/80">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{streamingModelName || 'AI 导师'} 正在解答...</span>
                </div>
                {streamingPreviewContent ? (
                  <MarkdownRenderer content={streamingPreviewContent} />
                ) : (
                  <p className="text-xs text-stone-400">正在阅读本页课件内容并生成回答...</p>
                )}
              </div>
            )}
          </>
        )}

        {chatError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1 whitespace-pre-wrap">{chatError}</div>
            <button type="button" onClick={onDismissError} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Footer Composer: Switches cleanly between Web AI Companion & API Direct */}
      <div className="shrink-0 border-t border-stone-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#171a21]">
        {/* Attached cropped region preview (shared by BOTH modes!) */}
        {attachedSelection && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2 dark:border-amber-500/30 dark:bg-amber-500/10">
            <img
              src={attachedSelection.cropDataUrl}
              alt="已绑定的框选区域"
              className="h-12 w-20 rounded-md border border-amber-200 bg-white object-contain dark:border-slate-700"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                已绑定局部框选区域
              </div>
              <div className="text-[11px] text-amber-700/80 dark:text-amber-200/70">
                {chatMode === 'web'
                  ? '图已复制！归档回答后将在 PPT 对应位置自动生成标注图钉'
                  : '发送后将自动在课件上生成编号锚点标注'}
              </div>
            </div>
            <button
              type="button"
              onClick={onClearAttachedSelection}
              className="rounded-lg p-1 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300 dark:hover:bg-amber-500/20"
              title="移除框选绑定"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {chatMode === 'web' ? (
          <div className="space-y-2">
            {/* Step 1: One-click Copy to Web AI */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={copyingSlideBtn}
                onClick={async () => {
                  setCopyingSlideBtn(true);
                  try {
                    await onCopyFullSlideImage();
                  } finally {
                    setCopyingSlideBtn(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>{copyingSlideBtn ? '复制中...' : '复制本页高清图'}</span>
              </button>

              <button
                type="button"
                disabled={copyingPromptBtn}
                onClick={async () => {
                  setCopyingPromptBtn(true);
                  try {
                    await onCopyContextPrompt();
                  } finally {
                    setCopyingPromptBtn(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>{copyingPromptBtn ? '复制中...' : '复制提问提示词'}</span>
              </button>
            </div>

            {/* Step 2: Optional question + Paste Answer & Archive */}
            <input
              value={webQuestion}
              onChange={(e) => setWebQuestion(e.target.value)}
              placeholder="记录你问的问题（选填，留空将自动标注页码）"
              className="w-full rounded-lg border border-stone-200 bg-stone-50/60 px-2.5 py-1.5 text-xs text-stone-800 placeholder:text-stone-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />

            <textarea
              ref={webAnswerRef}
              rows={2}
              value={webAnswer}
              onChange={(e) => {
                setWebAnswer(e.target.value);
                if (webActionHint) setWebActionHint('');
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && webAnswer.trim()) {
                  e.preventDefault();
                  void handleArchiveText(webAnswer);
                }
              }}
              placeholder={`把 ${currentWebTarget.label} 的回答 Ctrl+V 粘到这里，或直接点下方一键读取剪贴板归档...`}
              className="w-full resize-none rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 text-xs leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />

            {webActionHint && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">{webActionHint}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={alsoAddToNote}
                  onChange={(e) => setAlsoAddToNote(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>同时写入本页笔记</span>
              </label>

              <button
                type="button"
                disabled={archivingWebQa}
                onClick={() => void handleReadClipboardAndArchive()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                {archivingWebQa ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ClipboardPaste className="h-3.5 w-3.5" />
                )}
                <span>
                  {archivingWebQa
                    ? '归档中...'
                    : webAnswer.trim()
                      ? '归档到本页'
                      : '读取剪贴板一键归档'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-2 focus-within:border-indigo-400 focus-within:bg-white dark:border-slate-700 dark:bg-slate-900/70 dark:focus-within:border-indigo-500">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmitApi();
                }
              }}
              placeholder={
                attachedSelection
                  ? '针对你框选的局部区域提问... (Enter 发送)'
                  : `针对第 ${pageNumber} 页直接提问，无需截图... (Enter 发送，Shift+Enter 换行)`
              }
              className="max-h-36 min-h-[44px] flex-1 resize-none bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />

            {streaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                title="停止生成"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-500 text-white hover:bg-red-600"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim()}
                onClick={handleSubmitApi}
                title="发送提问 (Enter)"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
