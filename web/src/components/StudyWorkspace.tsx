import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  PanelLeft,
  PanelBottom,
  PanelRight,
  Download,
  Settings,
  Sun,
  Moon,
  Search,
  MessageSquare,
  StickyNote,
  Flame,
  Clock,
  CheckCircle2,
  X,
  Loader2,
  BookMarked,
  ChevronDown,
} from 'lucide-react';
import type {
  AppConfig,
  ChatMessage,
  ChatMode,
  Course,
  DeckMeta,
  MasteryStatus,
  PinAnnotation,
  SlideOverlay,
  SlidePageData,
  WebAiTargetId,
} from '@shared/types';
import { getCourseColorStyle } from '../lib/courseColors';
import { api, streamPageChat } from '../lib/api';
import {
  copyPngBlobToClipboard,
  dataUrlToPngBlob,
  extractPdfPageText,
  loadPdfDocument,
  renderSlideToDataUrl,
  renderSlideToPngBlob,
  type PDFDoc,
} from '../lib/pdf';
import { SlideRail } from './SlideRail';
import { SlideCanvas, type PendingSelection } from './SlideCanvas';
import { ChatPanel } from './ChatPanel';
import { QaNotesPanel } from './QaNotesPanel';
import { parseClipboardToQaPairs, type ParsedQaPair } from '../lib/clipboardParser';

interface StudyWorkspaceProps {
  initialDeck: DeckMeta;
  initialPage?: number;
  course?: Course | null;
  siblingDecks?: DeckMeta[];
  config: AppConfig;
  onUpdateConfig: (next: AppConfig) => Promise<void>;
  onOpenSettings: () => void;
  onSwitchDeck: (deck: DeckMeta) => void;
  onOpenNotesHub: (opts: { courseId?: string; deckId?: string }) => void;
  onBackToLibrary: () => void;
}

const MASTERY_OPTIONS: Array<{
  value: MasteryStatus;
  label: string;
  icon: React.FC<{ className?: string }>;
  activeClass: string;
}> = [
  {
    value: 'difficult',
    label: '重点难点',
    icon: Flame,
    activeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
  },
  {
    value: 'review',
    label: '待复习',
    icon: Clock,
    activeClass: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
  },
  {
    value: 'mastered',
    label: '已掌握',
    icon: CheckCircle2,
    activeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
  },
];

export const StudyWorkspace: React.FC<StudyWorkspaceProps> = ({
  initialDeck,
  initialPage,
  course,
  siblingDecks = [],
  config,
  onUpdateConfig,
  onOpenSettings,
  onSwitchDeck,
  onOpenNotesHub,
  onBackToLibrary,
}) => {
  const [deck, setDeck] = useState<DeckMeta>(initialDeck);
  const [pdfDoc, setPdfDoc] = useState<PDFDoc | null>(null);
  const [pdfError, setPdfError] = useState('');

  const [currentPage, setCurrentPage] = useState<number>(
    Math.min(
      Math.max(1, initialPage || initialDeck.lastViewedPage || 1),
      Math.max(1, initialDeck.pageCount)
    )
  );
  const [pageData, setPageData] = useState<SlidePageData | null>(null);
  const pageDataRef = useRef<SlidePageData | null>(null);
  pageDataRef.current = pageData;

  // Layout states:
  // - 'study' (伴学模式，右侧开着 Gemini): PPT 最大化，点「笔记」在下方轻展开
  // - 'review' (复习模式，关掉右侧 AI 后全屏复习): 左 PPT + 右宽栏问答卡片笔记，同步翻页复习
  const [studyMode, setStudyMode] = useState<'study' | 'review'>(() => {
    const saved = localStorage.getItem('studyhelper_study_mode');
    return saved === 'review' ? 'review' : 'study';
  });
  const [showRail, setShowRail] = useState(() => window.innerWidth >= 1220);
  const [dockPosition, setDockPosition] = useState<'bottom' | 'right'>(() => {
    const savedMode = localStorage.getItem('studyhelper_study_mode');
    if (savedMode === 'review') return 'right';
    const saved = localStorage.getItem('studyhelper_dock_position');
    return saved === 'right' ? 'right' : 'bottom';
  });
  const [showSubPage, setShowSubPage] = useState<boolean>(() => {
    const savedMode = localStorage.getItem('studyhelper_study_mode');
    if (savedMode === 'review') return true;
    const saved = localStorage.getItem('studyhelper_show_subpage');
    return saved === '1';
  });
  const [rightTab, setRightTab] = useState<'notes' | 'chat'>('notes');
  const [rightWidth, setRightWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('studyhelper_right_width'));
    const maxForScreen = Math.max(360, Math.floor(window.innerWidth * 0.5));
    const base = saved >= 340 && saved <= 780 ? saved : Math.round(window.innerWidth * 0.42);
    return Math.min(Math.max(360, base), maxForScreen);
  });
  const [bottomHeight, setBottomHeight] = useState<number>(() => {
    const saved = Number(localStorage.getItem('studyhelper_bottom_height'));
    const defaultH = Math.round(Math.max(250, Math.min(390, window.innerHeight * 0.4)));
    return saved >= 180 && saved <= 650 ? saved : defaultH;
  });

  // Slide interaction states
  const [selectMode, setSelectMode] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const editingOverlayIdRef = useRef<string | null>(null);
  editingOverlayIdRef.current = editingOverlayId;
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [attachedSelection, setAttachedSelection] = useState<PendingSelection | null>(null);
  const [highlightedPinId, setHighlightedPinId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [inputFocusNonce, setInputFocusNonce] = useState(0);
  const overlayImageInputRef = useRef<HTMLInputElement | null>(null);
  const overlaySaveTimerRef = useRef<number | null>(null);
  const pendingOverlaysRef = useRef<{ pageNumber: number; overlays: SlideOverlay[] } | null>(null);

  // Chat streaming & AI states
  const [includeNeighbors, setIncludeNeighbors] = useState<boolean>(
    config.defaultIncludeNeighbors
  );
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [streamingModelName, setStreamingModelName] = useState('');
  const [chatError, setChatError] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [archivingWebQa, setArchivingWebQa] = useState(false);
  const [savingCards, setSavingCards] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const chatMode: ChatMode = config.chatMode === 'web' ? 'web' : 'api';
  const webAiTarget: WebAiTargetId = config.webAiTarget || 'gemini';

  // Legacy note flush ref (kept for safe cleanup if any pending note exists)
  const noteTimerRef = useRef<number | null>(null);
  const pendingNoteRef = useRef<{ pageNumber: number; note: string } | null>(null);

  // Search & export popovers
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<
    Array<{ pageNumber: number; source: 'note' | 'qa' | 'slide' | 'speaker'; snippet: string }>
  >([]);
  const [searching, setSearching] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [toast, setToast] = useState('');

  // Text cache per page from PDF.js
  const pageTextCacheRef = useRef<Record<number, string>>({});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2400);
  }, []);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDoc | null = null;

    setPdfError('');
    (async () => {
      try {
        const doc = await loadPdfDocument(api.pdfUrl(initialDeck.id));
        if (cancelled) {
          await doc.destroy();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);

        if (doc.numPages !== initialDeck.pageCount) {
          const updated = await api.updateDeck(initialDeck.id, { pageCount: doc.numPages });
          if (!cancelled) setDeck(updated);
        }

        // Gently extract text in background for in-deck search (capped smoothly)
        const textsToSync: Record<string, string> = {};
        const maxBg = Math.min(doc.numPages, 120);
        for (let p = 1; p <= maxBg; p++) {
          if (cancelled) break;
          try {
            const txt = await extractPdfPageText(doc, p);
            pageTextCacheRef.current[p] = txt;
            if (txt) textsToSync[String(p)] = txt;
          } catch {
            // ignore page text error
          }
        }
        if (!cancelled && Object.keys(textsToSync).length > 0) {
          void api.updateDeck(initialDeck.id, { slideTexts: textsToSync }).catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          setPdfError(err instanceof Error ? err.message : 'PDF 课件加载失败');
        }
      }
    })();

    return () => {
      cancelled = true;
      loadedDoc?.destroy().catch(() => {});
    };
  }, [initialDeck.id, initialDeck.pageCount]);

  // Flush unsaved note & overlays immediately
  const flushPendingNote = useCallback(async () => {
    if (noteTimerRef.current) {
      window.clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }
    if (overlaySaveTimerRef.current) {
      window.clearTimeout(overlaySaveTimerRef.current);
      overlaySaveTimerRef.current = null;
    }
    const pending = pendingNoteRef.current;
    if (pending) {
      pendingNoteRef.current = null;
      try {
        const { summary } = await api.updatePage(deck.id, pending.pageNumber, {
          note: pending.note,
        });
        setDeck((prev) => ({
          ...prev,
          pageSummaries: { ...prev.pageSummaries, [pending.pageNumber]: summary },
        }));
      } catch {
        // ignore flush error
      }
    }
    const pendingOv = pendingOverlaysRef.current;
    if (pendingOv) {
      pendingOverlaysRef.current = null;
      try {
        const { summary } = await api.updatePage(deck.id, pendingOv.pageNumber, {
          overlays: pendingOv.overlays,
        });
        setDeck((prev) => ({
          ...prev,
          pageSummaries: { ...prev.pageSummaries, [pendingOv.pageNumber]: summary },
        }));
      } catch {
        // ignore flush error
      }
    }
  }, [deck.id]);

  // Load current page sub-page data whenever pageNumber changes
  useEffect(() => {
    let cancelled = false;

    // Abort any running stream from previous slide
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setStreaming(false);
    }

    setPendingSelection(null);
    setAttachedSelection(null);
    setSelectMode(false);
    setTextMode(false);
    setSelectedOverlayId(null);
    setEditingOverlayId(null);
    setChatError('');
    setHighlightedPinId(null);
    setHighlightedMessageId(null);

    (async () => {
      try {
        const data = await api.getPage(deck.id, currentPage);
        if (!cancelled) {
          setPageData(data);
        }
      } catch (err) {
        if (!cancelled) {
          setChatError(err instanceof Error ? err.message : '加载本页数据失败');
        }
      }
    })();

    // Persist lastViewedPage
    void api.updateDeck(deck.id, { lastViewedPage: currentPage }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [deck.id, currentPage]);

  // Switch page safely (flushing notes first)
  const handleChangePage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(deck.pageCount, nextPage));
      if (clamped === currentPage) return;
      void flushPendingNote();
      setCurrentPage(clamped);
    },
    [deck.pageCount, currentPage, flushPendingNote]
  );

  // Persist overlays cleanly (optimistic local state + immediate or debounced API commit)
  const commitOverlays = useCallback(
    async (pageNum: number, nextOverlays: SlideOverlay[]) => {
      if (overlaySaveTimerRef.current) {
        window.clearTimeout(overlaySaveTimerRef.current);
        overlaySaveTimerRef.current = null;
      }
      pendingOverlaysRef.current = null;
      try {
        const { summary } = await api.updatePage(deck.id, pageNum, { overlays: nextOverlays });
        setDeck((prev) => ({
          ...prev,
          pageSummaries: { ...prev.pageSummaries, [pageNum]: summary },
        }));
      } catch {
        // ignore save error
      }
    },
    [deck.id]
  );

  const handleCreateTextOverlay = useCallback(
    (spec: { x: number; y: number; width: number; fontSize: number }) => {
      const cur = pageDataRef.current;
      if (!cur) return;
      const now = new Date().toISOString();
      const id = `ov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const created: SlideOverlay = {
        id,
        type: 'text',
        x: spec.x,
        y: spec.y,
        width: spec.width,
        height: Math.max(0.05, spec.fontSize * 1.6),
        text: '',
        fontSize: spec.fontSize,
        color: '#dc2626',
        bgStyle: 'paper',
        bold: false,
        createdAt: now,
        updatedAt: now,
      };
      const nextOverlays = [...(cur.overlays || []), created];
      const nextPage: SlidePageData = { ...cur, overlays: nextOverlays };
      pageDataRef.current = nextPage;
      setPageData(nextPage);
      setSelectedOverlayId(id);
      setEditingOverlayId(id);
    },
    []
  );

  const handleUpdateOverlay = useCallback(
    (id: string, patch: Partial<SlideOverlay>, commit = false) => {
      const cur = pageDataRef.current;
      if (!cur) return;
      const now = new Date().toISOString();
      const nextOverlays = (cur.overlays || []).map((ov) =>
        ov.id === id ? { ...ov, ...patch, updatedAt: now } : ov
      );
      const nextPage: SlidePageData = { ...cur, overlays: nextOverlays };
      pageDataRef.current = nextPage;
      setPageData(nextPage);

      if (commit) {
        void commitOverlays(cur.pageNumber, nextOverlays);
      } else {
        pendingOverlaysRef.current = { pageNumber: cur.pageNumber, overlays: nextOverlays };
        if (overlaySaveTimerRef.current) window.clearTimeout(overlaySaveTimerRef.current);
        overlaySaveTimerRef.current = window.setTimeout(() => {
          const p = pendingOverlaysRef.current;
          if (p) void commitOverlays(p.pageNumber, p.overlays);
        }, 650);
      }
    },
    [commitOverlays]
  );

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      const cur = pageDataRef.current;
      if (!cur) return;
      const nextOverlays = (cur.overlays || []).filter((ov) => ov.id !== id);
      const nextPage: SlidePageData = { ...cur, overlays: nextOverlays };
      pageDataRef.current = nextPage;
      setPageData(nextPage);
      setSelectedOverlayId((curId) => (curId === id ? null : curId));
      setEditingOverlayId((curId) => (curId === id ? null : curId));
      void commitOverlays(cur.pageNumber, nextOverlays);
    },
    [commitOverlays]
  );

  // Unified edit-state setter: exiting text edit auto-discards empty boxes & commits non-empty text immediately
  const handleSetEditingOverlay = useCallback(
    (nextId: string | null) => {
      const prevId = editingOverlayIdRef.current;
      if (prevId && prevId !== nextId) {
        const cur = pageDataRef.current;
        const prevOv = cur?.overlays?.find((o) => o.id === prevId);
        if (cur && prevOv && prevOv.type === 'text') {
          if (!(prevOv.text || '').trim()) {
            const filtered = cur.overlays.filter((o) => o.id !== prevId);
            const nextPage: SlidePageData = { ...cur, overlays: filtered };
            pageDataRef.current = nextPage;
            setPageData(nextPage);
            setSelectedOverlayId((s) => (s === prevId ? null : s));
            void commitOverlays(cur.pageNumber, filtered);
          } else {
            void commitOverlays(cur.pageNumber, cur.overlays);
          }
        }
      }
      editingOverlayIdRef.current = nextId;
      setEditingOverlayId(nextId);
    },
    [commitOverlays]
  );

  const addImageBlobAsOverlay = useCallback(
    async (blob: Blob, dropPos?: { x: number; y: number }) => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(blob);
      });

      // Measure natural aspect ratio so image never distorts on the slide
      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || 400, h: img.naturalHeight || 300 });
        img.onerror = () => resolve({ w: 400, h: 300 });
        img.src = dataUrl;
      });
      const ratio = Math.max(0.2, Math.min(5, dims.w / Math.max(dims.h, 1)));
      const initW = Math.min(0.42, Math.max(0.22, ratio > 1.5 ? 0.4 : 0.32));
      const initH = Math.min(0.55, Math.max(0.14, (initW * (16 / 9)) / ratio));

      const targetPageNum = pageDataRef.current?.pageNumber || currentPage;
      const { url } = await api.uploadAsset(deck.id, dataUrl, `p${targetPageNum}-img`);
      const now = new Date().toISOString();
      const id = `ov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const x = dropPos
        ? Math.max(0.02, Math.min(dropPos.x - initW / 2, 1 - initW - 0.02))
        : Math.max(0.05, (1 - initW) / 2);
      const y = dropPos
        ? Math.max(0.02, Math.min(dropPos.y - initH / 2, 1 - initH - 0.02))
        : Math.max(0.05, (1 - initH) / 2);

      const created: SlideOverlay = {
        id,
        type: 'image',
        x,
        y,
        width: initW,
        height: initH,
        imageUrl: url,
        aspectRatio: ratio,
        createdAt: now,
        updatedAt: now,
      };

      const cur = pageDataRef.current;
      if (!cur || cur.pageNumber !== targetPageNum) return;
      const nextOverlays = [...(cur.overlays || []), created];
      const nextPage: SlidePageData = { ...cur, overlays: nextOverlays };
      pageDataRef.current = nextPage;
      setPageData(nextPage);
      setSelectedOverlayId(id);
      setEditingOverlayId(null);
      await commitOverlays(targetPageNum, nextOverlays);
      showToast(`已将图片贴到第 ${targetPageNum} 页，可拖拽移动或拉角缩放`);
    },
    [commitOverlays, currentPage, deck.id, showToast]
  );

  const handlePasteImageButton = useCallback(async () => {
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            await addImageBlobAsOverlay(blob);
            return;
          }
        }
      }
    } catch {
      // Clipboard read not granted or empty -> fall back to file picker smoothly
    }
    overlayImageInputRef.current?.click();
  }, [addImageBlobAsOverlay]);

  // Global Ctrl+V direct image paste onto slide (when not typing inside text inputs)
  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (!imgItem) return;
      const blob = imgItem.getAsFile();
      if (!blob) return;
      e.preventDefault();
      void addImageBlobAsOverlay(blob);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [addImageBlobAsOverlay]);

  // Keyboard shortcuts (← / → / ↑ / ↓ / PageUp / PageDown flip slides, T text, S select, N notes, Delete overlay)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (showSearch) setShowSearch(false);
        else if (showExportMenu) setShowExportMenu(false);
        else if (pendingSelection) setPendingSelection(null);
        else if (textMode) setTextMode(false);
        else if (selectMode) setSelectMode(false);
        else if (editingOverlayId) handleSetEditingOverlay(null);
        else if (selectedOverlayId) setSelectedOverlayId(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable;
      if (isTyping) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedOverlayId && !editingOverlayId) {
        e.preventDefault();
        handleDeleteOverlay(selectedOverlayId);
        return;
      }

      const inNotesScroll = Boolean(target?.closest('[data-notes-scroll="1"]'));

      if (
        e.key === 'ArrowLeft' ||
        e.key === 'PageUp' ||
        (e.key === 'ArrowUp' && !inNotesScroll)
      ) {
        e.preventDefault();
        handleChangePage(currentPage - 1);
      } else if (
        e.key === 'ArrowRight' ||
        e.key === 'PageDown' ||
        (e.key === 'ArrowDown' && !inNotesScroll)
      ) {
        e.preventDefault();
        handleChangePage(currentPage + 1);
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setTextMode(false);
        setSelectMode((v) => !v);
      } else if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setSelectMode(false);
        setTextMode((v) => !v);
      } else if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShowSubPage((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentPage,
    editingOverlayId,
    handleChangePage,
    handleDeleteOverlay,
    handleSetEditingOverlay,
    pendingSelection,
    selectMode,
    selectedOverlayId,
    showExportMenu,
    showSearch,
    textMode,
  ]);

  // Drag resize divider for right sub-page panel
  const handleDividerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightWidth;

    const onMove = (moveEvent: PointerEvent) => {
      const delta = startX - moveEvent.clientX;
      const next = Math.max(320, Math.min(760, startWidth + delta));
      setRightWidth(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag resize divider for bottom sub-page panel
  const handleBottomDividerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = bottomHeight;

    const onMove = (moveEvent: PointerEvent) => {
      const delta = startY - moveEvent.clientY;
      const maxH = Math.max(260, Math.floor(window.innerHeight * 0.72));
      const next = Math.max(170, Math.min(maxH, startHeight + delta));
      setBottomHeight(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    localStorage.setItem('studyhelper_right_width', String(rightWidth));
  }, [rightWidth]);

  useEffect(() => {
    localStorage.setItem('studyhelper_bottom_height', String(bottomHeight));
  }, [bottomHeight]);

  useEffect(() => {
    localStorage.setItem('studyhelper_dock_position', dockPosition);
  }, [dockPosition]);

  useEffect(() => {
    localStorage.setItem('studyhelper_show_subpage', showSubPage ? '1' : '0');
  }, [showSubPage]);

  useEffect(() => {
    localStorage.setItem('studyhelper_study_mode', studyMode);
  }, [studyMode]);

  const handleSwitchStudyMode = (mode: 'study' | 'review') => {
    setStudyMode(mode);
    if (mode === 'review') {
      // Review mode (no AI sidebar on right -> full-screen Left PPT + Right Wide Q&A Cards)
      setDockPosition('right');
      setShowSubPage(true);
      setRightTab('notes');
      const targetW = Math.max(420, Math.min(680, Math.round(window.innerWidth * 0.44)));
      setRightWidth(targetW);
    } else {
      // Study mode (Chrome Gemini sidebar open -> Maximize PPT, toggle bottom Notes on demand)
      setDockPosition('bottom');
      setShowSubPage(false);
    }
  };

  // Update mastery status for current slide
  const handleToggleMastery = async (target: MasteryStatus) => {
    if (!pageData) return;
    const next: MasteryStatus = pageData.mastery === target ? 'none' : target;
    setPageData({ ...pageData, mastery: next });
    try {
      const { page, summary } = await api.updatePage(deck.id, currentPage, { mastery: next });
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
    } catch {
      // ignore
    }
  };

  // Helper to get/extract text for a page
  const getPageText = async (pNum: number): Promise<string> => {
    if (pNum < 1 || pNum > deck.pageCount) return '';
    if (pageTextCacheRef.current[pNum]) return pageTextCacheRef.current[pNum];
    if (pdfDoc) {
      const txt = await extractPdfPageText(pdfDoc, pNum);
      pageTextCacheRef.current[pNum] = txt;
      return txt;
    }
    return '';
  };

  // Send AI Chat message (with automatic full slide image + optional cropped region + neighbor text!)
  const handleSendMessage = async (
    question: string,
    overrideSelection?: PendingSelection | null
  ) => {
    if (!question.trim() || streaming) return;

    const selectionToUse = overrideSelection !== undefined ? overrideSelection : attachedSelection;
    const activeProfile =
      config.profiles.find((p) => p.id === config.activeProfileId) || config.profiles[0];

    setChatError('');
    setStreaming(true);
    setStreamingContent('');
    setStreamingReasoning('');
    setStreamingModelName(activeProfile?.name || 'AI 导师');
    setPendingSelection(null);
    setAttachedSelection(null);
    if (rightTab === 'notes') setRightTab('chat');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const slideText = pageData?.extractedText?.trim() || (await getPageText(currentPage));

      let slideImageDataUrl: string | undefined;
      if (activeProfile?.supportsVision && pdfDoc) {
        slideImageDataUrl = await renderSlideToDataUrl(pdfDoc, currentPage, 1440);
      }

      let neighborTexts: { prev?: string; next?: string } | undefined;
      if (includeNeighbors) {
        const [prev, next] = await Promise.all([
          currentPage > 1 ? getPageText(currentPage - 1) : Promise.resolve(''),
          currentPage < deck.pageCount ? getPageText(currentPage + 1) : Promise.resolve(''),
        ]);
        neighborTexts = { prev, next };
      }

      await streamPageChat(
        deck.id,
        currentPage,
        {
          question,
          profileId: activeProfile?.id,
          includeNeighbors,
          slideImageDataUrl,
          cropImageDataUrl: selectionToUse?.cropDataUrl,
          regionRect: selectionToUse?.rect,
          slideText,
          neighborTexts,
        },
        {
          onMeta: (meta) => {
            setStreamingModelName(meta.modelName);
            setPageData((prev) => {
              if (!prev || prev.pageNumber !== currentPage) return prev;
              return {
                ...prev,
                messages: [...prev.messages, meta.userMessage],
                pins: meta.pin ? [...prev.pins, meta.pin] : prev.pins,
              };
            });
          },
          onDelta: (delta) => {
            if (delta.reasoning) {
              setStreamingReasoning((prev) => prev + delta.reasoning);
            }
            if (delta.content) {
              setStreamingContent((prev) => prev + delta.content);
            }
          },
          onDone: (result) => {
            setPageData(result.page);
            setDeck((prev) => ({
              ...prev,
              pageSummaries: { ...prev.pageSummaries, [currentPage]: result.summary },
            }));
          },
          onError: (errMsg) => {
            setChatError(errMsg);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setChatError(err instanceof Error ? err.message : '请求失败，请检查模型配置');
      }
    } finally {
      setStreaming(false);
      setStreamingContent('');
      setStreamingReasoning('');
      abortRef.current = null;
    }
  };

  // One-click excerpt an AI answer into current slide's Q&A Cards!
  const handleExcerptToNote = async (assistantMsg: ChatMessage, userQuestion?: string) => {
    if (!pageData) return;
    const cleanedAnswer = assistantMsg.content
      .replace(/^<details>\s*<summary>深度思考过程<\/summary>[\s\S]*?<\/details>\s*/m, '')
      .trim();

    await handleAddCards(
      [
        {
          question: userQuestion?.trim() || `第 ${currentPage} 页要点摘录`,
          answer: cleanedAnswer,
        },
      ],
      assistantMsg.modelName || 'AI 摘录'
    );
  };

  // Add one or more Q&A Note Cards (from Gemini paste or manual add)
  const handleAddCards = async (items: ParsedQaPair[], sourceLabel = 'Gemini 网页版') => {
    if (items.length === 0) return;
    setSavingCards(true);
    try {
      const result = await api.addCards(deck.id, currentPage, {
        items,
        sourceLabel,
        cropImageDataUrl: attachedSelection?.cropDataUrl,
        regionRect: attachedSelection?.rect,
      });
      setPageData(result.page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: result.summary },
      }));
      setAttachedSelection(null);
      showToast(
        result.pin
          ? `已保存 ${result.createdCards.length} 张问答卡片，并在 PPT 上标注图钉 #${result.pin.number}`
          : `已保存 ${result.createdCards.length} 张问答卡片到第 ${currentPage} 页`
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '保存问答卡片失败');
    } finally {
      setSavingCards(false);
    }
  };

  const handleUpdateCard = async (
    cardId: string,
    patch: { question?: string; answer?: string }
  ) => {
    try {
      const { page, summary } = await api.updateCard(deck.id, currentPage, cardId, patch);
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
      showToast('已保存卡片修改');
    } catch {
      // ignore
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    try {
      const { page, summary } = await api.deleteCard(deck.id, currentPage, cardId);
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
    } catch {
      // ignore
    }
  };

  const handleConvertLegacyNoteToCard = async () => {
    if (!pageData?.note.trim()) return;
    const { pairs } = parseClipboardToQaPairs({ plain: pageData.note, pageNumber: currentPage });
    if (pairs.length === 0) return;
    await handleAddCards(pairs, '历史笔记');
    const { page, summary } = await api.updatePage(deck.id, currentPage, { note: '' });
    setPageData(page);
    setDeck((prev) => ({
      ...prev,
      pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
    }));
  };

  const handleClearLegacyNote = async () => {
    const { page, summary } = await api.updatePage(deck.id, currentPage, { note: '' });
    setPageData(page);
    setDeck((prev) => ({
      ...prev,
      pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
    }));
  };

  // AI summarize entire conversation on this slide into structured notes
  const handleSummarizeToNotes = async () => {
    if (!pageData || pageData.messages.length === 0 || summarizing) return;
    await flushPendingNote();
    setSummarizing(true);
    setChatError('');
    try {
      const { page, summary } = await api.summarizePageToNotes(
        deck.id,
        currentPage,
        config.activeProfileId,
        'append'
      );
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
      if (rightTab === 'chat') setRightTab('notes');
      showToast('已将本页对话提炼写入笔记');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'AI 提炼笔记失败');
    } finally {
      setSummarizing(false);
    }
  };

  // Copy full slide high-DPI PNG straight to OS clipboard for Web AI (Ctrl+V in Gemini Web)
  const handleCopyFullSlideImage = async () => {
    if (!pdfDoc) return;
    setChatError('');
    try {
      const blob = await renderSlideToPngBlob(pdfDoc, currentPage, 1600);
      await copyPngBlobToClipboard(blob);
      showToast(`已复制第 ${currentPage} 页高清图！切到右侧网页 AI 按 Ctrl+V 即可提问`);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '复制图片到剪贴板失败');
    }
  };

  // Copy cropped region PNG to OS clipboard AND attach selection so pasting Q&A creates Pin ①
  const handleCopySelectionForWebAi = async (selection: PendingSelection) => {
    setChatError('');
    try {
      const blob = await dataUrlToPngBlob(selection.cropDataUrl);
      await copyPngBlobToClipboard(blob);
      setAttachedSelection(selection);
      setPendingSelection(null);
      showToast('已复制框选图！去右侧 Gemini Ctrl+V 提问，答完回来点「笔记」粘贴即可自动留图钉');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '复制框选图失败');
    }
  };

  // Copy structured slide + optional neighbor text prompt to clipboard for Web AI
  const handleCopyContextPrompt = async () => {
    setChatError('');
    try {
      const slideText = pageData?.extractedText?.trim() || (await getPageText(currentPage));
      const speakerNotes = pageData?.speakerNotes?.trim() || '';
      const parts: string[] = [
        `我正在学习课件《${deck.title}》的第 ${currentPage} 页（共 ${deck.pageCount} 页），请结合我粘贴的页面截图和以下背景帮我通俗且严谨地讲解（数学公式请用 LaTeX $...$ / $$...$$ 表示）：`,
      ];
      if (slideText) {
        parts.push(`\n【本页文字】\n${slideText.slice(0, 2500)}`);
      }
      if (speakerNotes) {
        parts.push(`\n【演讲者备注】\n${speakerNotes.slice(0, 1200)}`);
      }
      if (includeNeighbors) {
        const [prev, next] = await Promise.all([
          currentPage > 1 ? getPageText(currentPage - 1) : Promise.resolve(''),
          currentPage < deck.pageCount ? getPageText(currentPage + 1) : Promise.resolve(''),
        ]);
        if (prev.trim()) parts.push(`\n【上一页参考】\n${prev.trim().slice(0, 1200)}`);
        if (next.trim()) parts.push(`\n【下一页参考】\n${next.trim().slice(0, 1200)}`);
      }
      parts.push('\n我的问题：请解释这一页（或我框选部分）的核心概念与关键推导。');
      await navigator.clipboard.writeText(parts.join('\n'));
      showToast('已复制带上下文的提问提示词，去右侧粘贴即可');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '复制提示词失败');
    }
  };

  // Archive a Web AI answer (e.g. copied from Gemini Web) straight onto current slide + Pin!
  const handleArchiveWebQa = async (args: {
    question: string;
    answer: string;
    sourceLabel: string;
    alsoAddToNote: boolean;
  }): Promise<boolean> => {
    setChatError('');
    setArchivingWebQa(true);
    try {
      const result = await api.archiveWebQa(deck.id, currentPage, {
        question: args.question,
        answer: args.answer,
        sourceLabel: args.sourceLabel,
        cropImageDataUrl: attachedSelection?.cropDataUrl,
        regionRect: attachedSelection?.rect,
        alsoAddToNote: args.alsoAddToNote,
      });
      setPageData(result.page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: result.summary },
      }));
      setAttachedSelection(null);
      showToast(
        args.alsoAddToNote
          ? result.pin
            ? `已归档至第 ${currentPage} 页（生成图钉 #${result.pin.number}）并写入笔记`
            : `已归档至第 ${currentPage} 页并写入笔记`
          : result.pin
            ? `已归档至第 ${currentPage} 页，并在 PPT 上生成标注图钉 #${result.pin.number}`
            : `已归档至第 ${currentPage} 页问答记录`
      );
      return true;
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '归档失败');
      return false;
    } finally {
      setArchivingWebQa(false);
    }
  };

  const handleChangeChatMode = async (mode: ChatMode) => {
    await onUpdateConfig({ ...config, chatMode: mode });
  };

  const handleChangeWebAiTarget = async (target: WebAiTargetId) => {
    await onUpdateConfig({ ...config, webAiTarget: target });
  };

  // Snip selected slide region directly as a Q&A Note Card (with Pin attached!)
  const handleSnipSelectionToNote = async (selection: PendingSelection) => {
    if (!pageData) return;
    setSavingCards(true);
    try {
      const { url } = await api.uploadAsset(deck.id, selection.cropDataUrl, `p${currentPage}-snip`);
      const result = await api.addCards(deck.id, currentPage, {
        items: [
          {
            question: `第 ${currentPage} 页局部图解摘录`,
            answer: `![第 ${currentPage} 页局部摘图](${url})`,
          },
        ],
        sourceLabel: '课件摘图',
        cropImageDataUrl: selection.cropDataUrl,
        regionRect: selection.rect,
      });
      setPendingSelection(null);
      setPageData(result.page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: result.summary },
      }));
      setRightTab('notes');
      showToast('局部截图已保存为本页笔记卡片');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '贴图失败');
    } finally {
      setSavingCards(false);
    }
  };

  // Click pin on slide -> highlight & scroll to linked card or message
  const handleClickPin = (pin: PinAnnotation) => {
    setHighlightedPinId(pin.id);
    if (pin.messageId) {
      const isCard = pageData?.cards.some((c) => c.id === pin.messageId);
      setRightTab(isCard ? 'notes' : 'chat');
      setHighlightedMessageId(pin.messageId);
    }
    window.setTimeout(() => {
      setHighlightedPinId((cur) => (cur === pin.id ? null : cur));
    }, 2400);
  };

  // Click pin badge inside Chat -> highlight & pulse box on Slide
  const handleClickPinBadge = (pinId: string) => {
    setHighlightedPinId(pinId);
    window.setTimeout(() => {
      setHighlightedPinId((cur) => (cur === pinId ? null : cur));
    }, 2400);
  };

  // In-deck search
  useEffect(() => {
    if (!showSearch || !searchQuery.trim()) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const hits = await api.searchDeck(deck.id, searchQuery);
        setSearchHits(hits);
      } catch {
        setSearchHits([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [deck.id, searchQuery, showSearch]);

  const handleDeleteMessage = async (messageId: string) => {
    try {
      const { page, summary } = await api.deleteMessage(deck.id, currentPage, messageId);
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
    } catch {
      // ignore
    }
  };

  const handleClearMessages = async () => {
    try {
      const { page, summary } = await api.clearMessages(deck.id, currentPage);
      setPageData(page);
      setDeck((prev) => ({
        ...prev,
        pageSummaries: { ...prev.pageSummaries, [currentPage]: summary },
      }));
    } catch {
      // ignore
    }
  };

  const handleQuickChangeProfile = async (profileId: string) => {
    await onUpdateConfig({ ...config, activeProfileId: profileId });
  };

  const handleToggleTheme = async () => {
    await onUpdateConfig({
      ...config,
      theme: config.theme === 'light' ? 'dark' : 'light',
    });
  };

  const currentSummary = deck.pageSummaries[currentPage];
  const qaTurns = pageData ? Math.ceil(pageData.messages.length / 2) : 0;
  const cardCount = pageData?.cards?.length ?? currentSummary?.cardCount ?? 0;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f6f5f1] text-stone-900 dark:bg-[#111318] dark:text-slate-100">
      {/* Top Workspace Header */}
      <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-stone-200/80 bg-white px-3 dark:border-slate-800 dark:bg-[#171a21]">
        {/* Left: Back, Sidebar toggle, Title */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await flushPendingNote();
              onBackToLibrary();
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
            title="返回课件库"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">书架</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRail((v) => !v)}
            className={`rounded-lg p-1.5 transition-colors ${
              showRail
                ? 'bg-stone-100 text-stone-800 dark:bg-slate-800 dark:text-slate-100'
                : 'text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
            title={showRail ? '收起缩略图栏' : '展开缩略图栏'}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-stone-200 dark:bg-slate-700" />

          {course && (
            <span
              className={`hidden shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold md:inline-flex ${getCourseColorStyle(course.color).badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${getCourseColorStyle(course.color).dot}`} />
              {course.name}
            </span>
          )}

          {siblingDecks.length > 1 ? (
            <select
              value={deck.id}
              onChange={async (e) => {
                const target = siblingDecks.find((d) => d.id === e.target.value);
                if (!target || target.id === deck.id) return;
                await flushPendingNote();
                onSwitchDeck(target);
              }}
              title="快速切换本课程的其他章节 PPT"
              className="max-w-[200px] truncate rounded-lg border border-stone-200 bg-stone-50/70 px-2 py-1 text-xs font-semibold text-stone-800 focus:border-indigo-400 focus:outline-none md:max-w-[260px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {siblingDecks.map((d, i) => (
                <option key={d.id} value={d.id}>
                  第 {i + 1} 章 · {d.title}
                </option>
              ))}
            </select>
          ) : (
            <h1
              className="max-w-[180px] truncate text-sm font-semibold text-stone-800 md:max-w-[280px] dark:text-slate-100"
              title={deck.title}
            >
              {deck.title}
            </h1>
          )}
        </div>

        {/* Center: Mastery Status Pills */}
        <div className="hidden items-center gap-1 lg:flex">
          {MASTERY_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = pageData?.mastery === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void handleToggleMastery(opt.value)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all ${
                  active
                    ? opt.activeClass
                    : 'border-transparent text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Study/Review Mode Toggle, Pure Notes, Search, Export, Settings, Theme */}
        <div className="flex items-center gap-1.5">
          {/* Mode Switcher: 伴学模式 (with right AI sidebar) vs 复习模式 (full-screen without AI sidebar) */}
          <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] dark:bg-slate-800">
            <button
              type="button"
              onClick={() => handleSwitchStudyMode('study')}
              title="伴学模式（配合右侧 Gemini 侧边栏）：PPT 铺满最大，点「笔记」在下方展开粘贴问答"
              className={`whitespace-nowrap rounded-md px-2 py-1 font-semibold transition-colors ${
                studyMode === 'study'
                  ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-stone-500 hover:text-stone-800 dark:text-slate-400'
              }`}
            >
              伴学
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStudyMode('review')}
              title="复习模式（关掉右侧 AI 窗口后全屏复习）：左看 PPT + 右宽栏同步看本页所有问答笔记"
              className={`whitespace-nowrap rounded-md px-2 py-1 font-semibold transition-colors ${
                studyMode === 'review'
                  ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-stone-500 hover:text-stone-800 dark:text-slate-400'
              }`}
            >
              复习
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              await flushPendingNote();
              onOpenNotesHub(course ? { courseId: course.id } : { deckId: deck.id });
            }}
            title="脱离 PPT，纯笔记模式按课程/问题卡片阅读与分类导出"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <BookMarked className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">纯笔记</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            title="课件内全局搜索 (Ctrl+K)"
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">搜索</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              title="导出本课件或整门课程的分类笔记"
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">导出笔记</span>
            </button>

            {showExportMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowExportMenu(false)}
                />
                <div className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-stone-200 bg-white p-1.5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <a
                    href={api.exportUrl(deck.id, false)}
                    onClick={() => setShowExportMenu(false)}
                    className="block rounded-lg px-3 py-2 text-stone-700 hover:bg-stone-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    仅导出本章节笔记 (.md)
                  </a>
                  <a
                    href={api.exportUrl(deck.id, true)}
                    onClick={() => setShowExportMenu(false)}
                    className="block rounded-lg px-3 py-2 text-stone-700 hover:bg-stone-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    本章节笔记 + 内置对话 (.md)
                  </a>
                  {course && (
                    <>
                      <div className="my-1 border-t border-stone-100 dark:border-slate-800" />
                      <a
                        href={api.classifiedExportUrl({
                          courseId: course.id,
                          groupBy: 'course',
                          includeQa: false,
                        })}
                        onClick={() => setShowExportMenu(false)}
                        className="block rounded-lg px-3 py-2 font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                      >
                        整门《{course.name}》按章节导出
                      </a>
                      <a
                        href={api.classifiedExportUrl({
                          courseId: course.id,
                          groupBy: 'mastery',
                          includeQa: false,
                        })}
                        onClick={() => setShowExportMenu(false)}
                        className="block rounded-lg px-3 py-2 font-medium text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/15"
                      >
                        整门《{course.name}》按重点导出
                      </a>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            title="AI 模型配置"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleTheme()}
            title={config.theme === 'light' ? '深色模式' : '浅色模式'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {config.theme === 'light' ? (
              <Moon className="h-3.5 w-3.5" />
            ) : (
              <Sun className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Main Body: Left Thumbnail Rail + (PPT & Sub-Page stacked Bottom or Side-by-Side Right) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Thumbnail Rail */}
        {showRail && (
          <SlideRail
            pdfDoc={pdfDoc}
            pageCount={deck.pageCount}
            currentPage={currentPage}
            pageSummaries={deck.pageSummaries}
            onSelectPage={handleChangePage}
          />
        )}

        {/* Center+SubPage Container: flex-col when bottom-docked, flex-row when right-docked */}
        <div
          className={`flex min-h-0 min-w-0 flex-1 overflow-hidden ${
            dockPosition === 'bottom' ? 'flex-col' : 'flex-row'
          }`}
        >
          {/* Slide Stage */}
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            {pdfError ? (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-red-600">
                {pdfError}
              </div>
            ) : (
              <SlideCanvas
                pdfDoc={pdfDoc}
                pageNumber={currentPage}
                pageCount={deck.pageCount}
                pins={pageData?.pins || []}
                overlays={pageData?.overlays || []}
                speakerNotes={pageData?.speakerNotes || ''}
                chatMode={chatMode}
                showSubPage={showSubPage}
                rightEdgeClearance={!showSubPage}
                hasCurrentNote={Boolean(currentSummary?.hasNote)}
                currentNoteCount={cardCount}
                selectMode={selectMode}
                textMode={textMode}
                selectedOverlayId={selectedOverlayId}
                editingOverlayId={editingOverlayId}
                highlightedPinId={highlightedPinId}
                pendingSelection={pendingSelection}
                onToggleSubPage={() => setShowSubPage((v) => !v)}
                onToggleSelectMode={(val) => {
                  if (val) setTextMode(false);
                  setSelectMode(val);
                }}
                onToggleTextMode={(val) => {
                  if (val) setSelectMode(false);
                  setTextMode(val);
                }}
                onSelectOverlay={setSelectedOverlayId}
                onEditOverlay={handleSetEditingOverlay}
                onCreateTextOverlay={handleCreateTextOverlay}
                onUpdateOverlay={handleUpdateOverlay}
                onDeleteOverlay={handleDeleteOverlay}
                onPasteImageButton={handlePasteImageButton}
                onDropImageFile={async (file, pos) => {
                  await addImageBlobAsOverlay(file, pos);
                }}
                onChangePage={handleChangePage}
                onSelectionComplete={(sel) => setPendingSelection(sel)}
                onClearSelection={() => setPendingSelection(null)}
                onQuickAskSelection={(sel, prompt) => {
                  setShowSubPage(true);
                  void handleSendMessage(prompt, sel);
                }}
                onAttachSelectionToComposer={(sel) => {
                  setAttachedSelection(sel);
                  setPendingSelection(null);
                  setShowSubPage(true);
                  if (rightTab === 'notes') setRightTab('chat');
                  setInputFocusNonce((n) => n + 1);
                }}
                onCopyFullSlideImage={handleCopyFullSlideImage}
                onCopySelectionForWebAi={async (sel) => {
                  await handleCopySelectionForWebAi(sel);
                }}
                onSnipSelectionToNote={async (sel) => {
                  setShowSubPage(true);
                  await handleSnipSelectionToNote(sel);
                }}
                onClickPin={(pin) => {
                  setShowSubPage(true);
                  handleClickPin(pin);
                }}
              />
            )}
            <input
              ref={overlayImageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) await addImageBlobAsOverlay(file);
              }}
            />
          </div>

          {/* Resizable Divider + Sub-Page Panel (completely removed when hidden so PPT gets 100% space!) */}
          {showSubPage && (
            <>
              {dockPosition === 'bottom' ? (
                <div
                  onPointerDown={handleBottomDividerPointerDown}
                  title="上下拖拽调节笔记区高度"
                  className="group relative z-20 flex h-1.5 shrink-0 cursor-row-resize items-center justify-center bg-stone-200/90 transition-colors hover:bg-indigo-400 dark:bg-slate-800 dark:hover:bg-indigo-500"
                >
                  <div className="h-0.5 w-10 rounded-full bg-stone-400/70 group-hover:bg-white dark:bg-slate-600" />
                </div>
              ) : (
                <div
                  onPointerDown={handleDividerPointerDown}
                  title="左右拖拽调节右侧子页宽度"
                  className="group relative z-20 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-stone-200/80 transition-colors hover:bg-indigo-400 dark:bg-slate-800 dark:hover:bg-indigo-500"
                >
                  <div className="h-8 w-0.5 rounded-full bg-stone-400/60 group-hover:bg-white dark:bg-slate-600" />
                </div>
              )}

              {/* Sub-Page Panel (Bound 1-to-1 to Current Slide; Bottom or Right Dock) */}
              <section
                style={
                  dockPosition === 'bottom'
                    ? { height: `${bottomHeight}px` }
                    : { width: `${rightWidth}px` }
                }
                className="flex shrink-0 flex-col bg-white dark:bg-[#171a21]"
              >
                {/* Sub-Page Header & Tab Switcher */}
                <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stone-200/80 px-2.5 dark:border-slate-800">
                  <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-stone-100 p-0.5 text-xs dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setRightTab('notes')}
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                        rightTab === 'notes'
                          ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                          : 'text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <StickyNote className="h-3.5 w-3.5 shrink-0" />
                      <span>问答笔记</span>
                      {cardCount > 0 && (
                        <span className="rounded-full bg-indigo-100 px-1.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200">
                          {cardCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setRightTab('chat')}
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                        rightTab === 'chat'
                          ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                          : 'text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                      <span>内置对话</span>
                      {qaTurns > 0 && (
                        <span className="rounded-full bg-indigo-100 px-1.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200">
                          {qaTurns}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="whitespace-nowrap text-[11px] font-semibold text-stone-400 dark:text-slate-500">
                      第 {currentPage} 页子页
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setDockPosition((pos) => (pos === 'bottom' ? 'right' : 'bottom'))
                      }
                      title={
                        dockPosition === 'bottom'
                          ? '切换为右侧布局（适合超宽屏）'
                          : '切换为下方布局（PPT 更大、适合配合右侧 Gemini 侧边栏）'
                      }
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {dockPosition === 'bottom' ? (
                        <>
                          <PanelRight className="h-3 w-3" />
                          <span className="hidden sm:inline">移到右侧</span>
                        </>
                      ) : (
                        <>
                          <PanelBottom className="h-3 w-3" />
                          <span className="hidden sm:inline">移到下方</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSubPage(false)}
                      title="隐藏笔记区，给 PPT 最大空间（快捷键 N）"
                      className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      {dockPosition === 'bottom' ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Sub-Page Body */}
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {rightTab === 'chat' && (
                    <ChatPanel
                      pageNumber={currentPage}
                      messages={pageData?.messages || []}
                      chatMode={chatMode}
                      webAiTarget={webAiTarget}
                      profiles={config.profiles}
                      activeProfileId={config.activeProfileId}
                      includeNeighbors={includeNeighbors}
                      streaming={streaming}
                      streamingContent={streamingContent}
                      streamingReasoning={streamingReasoning}
                      streamingModelName={streamingModelName}
                      chatError={chatError}
                      attachedSelection={attachedSelection}
                      highlightedMessageId={highlightedMessageId}
                      summarizing={summarizing}
                      archivingWebQa={archivingWebQa}
                      inputFocusNonce={inputFocusNonce}
                      onChangeChatMode={(m) => void handleChangeChatMode(m)}
                      onChangeWebAiTarget={(t) => void handleChangeWebAiTarget(t)}
                      onChangeProfile={(id) => void handleQuickChangeProfile(id)}
                      onToggleNeighbors={setIncludeNeighbors}
                      onSendMessage={(q) => void handleSendMessage(q)}
                      onStopStreaming={() => abortRef.current?.abort()}
                      onCopyFullSlideImage={handleCopyFullSlideImage}
                      onCopyContextPrompt={handleCopyContextPrompt}
                      onArchiveWebQa={handleArchiveWebQa}
                      onClearAttachedSelection={() => setAttachedSelection(null)}
                      onExcerptToNote={(m, q) => void handleExcerptToNote(m, q)}
                      onSummarizeToNotes={() => void handleSummarizeToNotes()}
                      onDeleteMessage={(id) => void handleDeleteMessage(id)}
                      onClearMessages={() => void handleClearMessages()}
                      onClickPinBadge={handleClickPinBadge}
                      onOpenSettings={onOpenSettings}
                      onDismissError={() => setChatError('')}
                    />
                  )}

                  {rightTab === 'notes' && (
                    <QaNotesPanel
                      pageNumber={currentPage}
                      cards={pageData?.cards || []}
                      legacyNote={pageData?.note || ''}
                      attachedSelection={attachedSelection}
                      highlightedCardId={highlightedMessageId}
                      saving={savingCards}
                      onAddCards={handleAddCards}
                      onUpdateCard={handleUpdateCard}
                      onDeleteCard={handleDeleteCard}
                      onConvertLegacyNoteToCard={handleConvertLegacyNoteToCard}
                      onClearLegacyNote={handleClearLegacyNote}
                      onClearAttachedSelection={() => setAttachedSelection(null)}
                      onClickPinBadge={handleClickPinBadge}
                    />
                  )}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Floating Search Modal (Ctrl+K) */}
        {showSearch && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-20 backdrop-blur-2xs"
            onClick={() => setShowSearch(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#171a21]"
            >
              <div className="flex items-center gap-2.5 border-b border-stone-200 px-4 py-3 dark:border-slate-800">
                <Search className="h-4 w-4 text-stone-400" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索本课件的 PPT 原文、学习笔记、历史 AI 问答..."
                  className="flex-1 bg-transparent text-sm focus:outline-none"
                />
                {searching && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
                <button
                  type="button"
                  onClick={() => setShowSearch(false)}
                  className="rounded p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto p-2">
                {!searchQuery.trim() ? (
                  <p className="py-8 text-center text-xs text-stone-400">
                    输入关键词即可同时检索课件正文、你的笔记与 AI 回答
                  </p>
                ) : searchHits.length === 0 && !searching ? (
                  <p className="py-8 text-center text-xs text-stone-400">未找到匹配内容</p>
                ) : (
                  searchHits.map((hit, idx) => (
                    <button
                      key={`${hit.pageNumber}-${hit.source}-${idx}`}
                      type="button"
                      onClick={() => {
                        handleChangePage(hit.pageNumber);
                        if (hit.source === 'note') setRightTab('notes');
                        if (hit.source === 'qa') setRightTab('chat');
                        setShowSearch(false);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left text-xs hover:bg-stone-100 dark:hover:bg-slate-800"
                    >
                      <span className="mt-0.5 shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                        P.{hit.pageNumber}
                      </span>
                      <span className="mt-0.5 shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 dark:bg-slate-700 dark:text-slate-300">
                        {hit.source === 'note'
                          ? '笔记'
                          : hit.source === 'qa'
                            ? '问答'
                            : hit.source === 'speaker'
                              ? '备注'
                              : '课件'}
                      </span>
                      <span className="line-clamp-2 flex-1 text-stone-600 dark:text-slate-300">
                        {hit.snippet}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900/90 px-4 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-sm dark:bg-indigo-600">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
};
