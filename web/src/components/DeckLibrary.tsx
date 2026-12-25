import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Trash2,
  Pencil,
  Check,
  X,
  MessageSquare,
  StickyNote,
  AlertCircle,
  Settings,
  Sun,
  Moon,
  Sparkles,
  Loader2,
  Presentation,
  FolderPlus,
  FolderOpen,
  Layers,
  BookMarked,
  Download,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  ArrowDownAZ,
  Power,
} from 'lucide-react';
import type { Course, CourseColor, DeckMeta, ModelProfile } from '@shared/types';
import { compareChapterTitles } from '@shared/chapterSort';
import { api } from '../lib/api';
import { loadPdfDocument } from '../lib/pdf';
import { COURSE_COLORS, getCourseColorStyle } from '../lib/courseColors';

interface DeckLibraryProps {
  courses: Course[];
  decks: DeckMeta[];
  loading: boolean;
  theme: 'light' | 'dark';
  chatMode?: 'api' | 'web';
  activeProfile?: ModelProfile;
  selectedCourseId: string;
  onSelectCourse: (courseId: string) => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenDeck: (deck: DeckMeta) => void;
  onOpenNotesHub: (courseId?: string) => void;
  onDataChanged: () => Promise<void>;
}

const DeckCoverThumbnail: React.FC<{ deckId: string }> = ({ deckId }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let docRef: Awaited<ReturnType<typeof loadPdfDocument>> | null = null;

    (async () => {
      try {
        const doc = await loadPdfDocument(api.pdfUrl(deckId));
        docRef = doc;
        if (cancelled) return;
        const page = await doc.getPage(1);
        if (cancelled || !canvasRef.current) return;
        const baseVp = page.getViewport({ scale: 1 });
        const scale = 360 / Math.max(baseVp.width, 1);
        const vp = page.getViewport({ scale });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
        if (!cancelled) setLoaded(true);
      } catch {
        // fallback placeholder remains visible
      }
    })();

    return () => {
      cancelled = true;
      docRef?.destroy().catch(() => {});
    };
  }, [deckId]);

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-white dark:bg-slate-800/90">
      <canvas
        ref={canvasRef}
        className={`h-full w-full object-contain transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-stone-100 text-stone-300 dark:bg-slate-800 dark:text-slate-600">
          <Presentation className="h-10 w-10" />
        </div>
      )}
    </div>
  );
};

export const DeckLibrary: React.FC<DeckLibraryProps> = ({
  courses,
  decks,
  loading,
  theme,
  chatMode = 'web',
  activeProfile,
  selectedCourseId,
  onSelectCourse,
  onToggleTheme,
  onOpenSettings,
  onOpenDeck,
  onOpenNotesHub,
  onDataChanged,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Deck rename, delete & drag-and-drop reorder
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [draggedDeckId, setDraggedDeckId] = useState<string | null>(null);
  const [dragOverDeckId, setDragOverDeckId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  // Course creation / edit modal state
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseNameInput, setCourseNameInput] = useState('');
  const [courseColorInput, setCourseColorInput] = useState<CourseColor>('indigo');
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);

  // Shutdown confirmation
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const [shutDownDone, setShutDownDone] = useState(false);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const courseRank = useMemo(() => {
    const map = new Map<string, number>();
    courses.forEach((c, idx) => map.set(c.id, idx));
    return map;
  }, [courses]);

  const activeCourse =
    selectedCourseId && selectedCourseId !== '__unassigned__'
      ? courseMap.get(selectedCourseId) || null
      : null;

  const getDeckGroupKey = (deck: DeckMeta) =>
    deck.courseId && courseMap.has(deck.courseId) ? deck.courseId : '__unassigned__';

  const unassignedCount = useMemo(
    () => decks.filter((d) => !d.courseId || !courseMap.has(d.courseId)).length,
    [decks, courseMap]
  );

  const visibleDecks = useMemo(() => {
    let list: DeckMeta[];
    if (selectedCourseId === '__unassigned__') {
      list = decks.filter((d) => !d.courseId || !courseMap.has(d.courseId));
    } else if (selectedCourseId) {
      list = decks.filter((d) => d.courseId === selectedCourseId);
    } else {
      list = decks;
    }
    return [...list].sort((a, b) => {
      if (!selectedCourseId) {
        const ra = a.courseId && courseRank.has(a.courseId) ? courseRank.get(a.courseId)! : 99999;
        const rb = b.courseId && courseRank.has(b.courseId) ? courseRank.get(b.courseId)! : 99999;
        if (ra !== rb) return ra - rb;
      }
      const oa = typeof a.chapterOrder === 'number' ? a.chapterOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.chapterOrder === 'number' ? b.chapterOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return compareChapterTitles(a.title, b.title);
    });
  }, [decks, selectedCourseId, courseMap, courseRank]);

  const groupedVisibleDecks = useMemo(() => {
    const map = new Map<string, DeckMeta[]>();
    for (const d of visibleDecks) {
      const key = d.courseId && courseMap.has(d.courseId) ? d.courseId : '__unassigned__';
      const arr = map.get(key);
      if (arr) arr.push(d);
      else map.set(key, [d]);
    }
    return map;
  }, [visibleDecks, courseMap]);

  const hasReorderableGroup = useMemo(
    () => Array.from(groupedVisibleDecks.values()).some((g) => g.length > 1),
    [groupedVisibleDecks]
  );

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const validFiles = Array.from(files).filter((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      return ['pdf', 'pptx', 'ppt'].includes(ext);
    });

    if (validFiles.length === 0) {
      setErrorMsg('目前仅支持导入 .pdf、.pptx 或 .ppt 格式的课件文件。');
      return;
    }

    // Sort batch files naturally (handles Chinese numerals 第一章..第十章 AND Arabic Chapter_01..10!)
    validFiles.sort((a, b) => compareChapterTitles(a.name, b.name));

    setErrorMsg('');
    setImporting(true);

    const targetCourseId = activeCourse ? activeCourse.id : null;
    const importedDecks: DeckMeta[] = [];
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const prefix = validFiles.length > 1 ? `(${i + 1}/${validFiles.length}) ` : '';
        setImportStatus(
          ext === 'pdf'
            ? `${prefix}正在导入「${file.name}」...`
            : `${prefix}正在调用本机 PowerPoint 转换「${file.name}」，请稍候...`
        );
        try {
          const { deck } = await api.importDeck(file, targetCourseId);
          importedDecks.push(deck);
        } catch (err) {
          failedNames.push(
            `${file.name}（${err instanceof Error ? err.message : '导入失败'}）`
          );
        }
      }

      await onDataChanged();
      if (failedNames.length > 0) {
        setErrorMsg(`部分课件导入失败：\n${failedNames.join('\n')}`);
      }
      // Single-file import jumps right into workspace; multi-file batch import stays on shelf
      if (validFiles.length === 1 && importedDecks.length === 1) {
        onOpenDeck(importedDecks[0]);
      }
    } finally {
      setImporting(false);
      setImportStatus('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleOpenCreateCourse = () => {
    setEditingCourse(null);
    setCourseNameInput('');
    setCourseColorInput(COURSE_COLORS[courses.length % COURSE_COLORS.length].value);
    setShowCourseForm(true);
  };

  const handleOpenEditCourse = (c: Course) => {
    setEditingCourse(c);
    setCourseNameInput(c.name);
    setCourseColorInput(c.color);
    setShowCourseForm(true);
  };

  const handleSaveCourse = async () => {
    if (!courseNameInput.trim()) return;
    try {
      if (editingCourse) {
        await api.updateCourse(editingCourse.id, {
          name: courseNameInput.trim(),
          color: courseColorInput,
        });
      } else {
        const created = await api.createCourse({
          name: courseNameInput.trim(),
          color: courseColorInput,
        });
        onSelectCourse(created.id);
      }
      await onDataChanged();
      setShowCourseForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存课程失败');
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      await api.deleteCourse(courseId);
      if (selectedCourseId === courseId) onSelectCourse('');
      setConfirmDeleteCourseId(null);
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除课程失败');
    }
  };

  const handleMoveDeckCourse = async (deckId: string, nextCourseId: string) => {
    try {
      await api.updateDeck(deckId, { courseId: nextCourseId || null });
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '归类失败');
    }
  };

  const persistGroupOrder = async (groupKey: string, deckIds: string[]) => {
    if (groupKey !== '__unassigned__') {
      await api.reorderCourseDecks(groupKey, deckIds);
    } else {
      await api.reorderDecks(deckIds);
    }
  };

  const handleReorderChapter = async (deck: DeckMeta, direction: -1 | 1) => {
    if (reordering) return;
    const groupKey = getDeckGroupKey(deck);
    const group = groupedVisibleDecks.get(groupKey) || [];
    const deckIndex = group.findIndex((d) => d.id === deck.id);
    const swapIdx = deckIndex + direction;
    if (deckIndex < 0 || swapIdx < 0 || swapIdx >= group.length) return;
    const nextOrder = group.map((d) => d.id);
    [nextOrder[deckIndex], nextOrder[swapIdx]] = [nextOrder[swapIdx], nextOrder[deckIndex]];
    setReordering(true);
    try {
      await persistGroupOrder(groupKey, nextOrder);
      await onDataChanged();
    } finally {
      setReordering(false);
    }
  };

  const handleDropReorder = async (sourceId: string, targetId: string) => {
    setDraggedDeckId(null);
    setDragOverDeckId(null);
    if (sourceId === targetId || reordering) return;
    const sourceDeck = visibleDecks.find((d) => d.id === sourceId);
    const targetDeck = visibleDecks.find((d) => d.id === targetId);
    if (!sourceDeck || !targetDeck) return;
    const groupKey = getDeckGroupKey(sourceDeck);
    if (groupKey !== getDeckGroupKey(targetDeck)) return;
    const group = groupedVisibleDecks.get(groupKey) || [];
    const ids = group.map((d) => d.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, sourceId);
    setReordering(true);
    try {
      await persistGroupOrder(groupKey, ids);
      await onDataChanged();
    } finally {
      setReordering(false);
    }
  };

  const handleAutoSortByChapterNumber = async () => {
    if (!hasReorderableGroup || reordering) return;
    setReordering(true);
    try {
      const tasks: Array<Promise<void>> = [];
      for (const [groupKey, group] of groupedVisibleDecks.entries()) {
        if (group.length < 2) continue;
        const sortedIds = [...group]
          .sort((a, b) => compareChapterTitles(a.title, b.title))
          .map((d) => d.id);
        tasks.push(persistGroupOrder(groupKey, sortedIds));
      }
      await Promise.all(tasks);
      await onDataChanged();
    } finally {
      setReordering(false);
    }
  };

  const handleRenameSubmit = async (deckId: string) => {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await api.updateDeck(deckId, { title: renameText.trim() });
      await onDataChanged();
    } finally {
      setRenamingId(null);
    }
  };

  const handleDeleteDeck = async (deckId: string) => {
    try {
      await api.deleteDeck(deckId);
      setConfirmDeleteId(null);
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleShutdown = async () => {
    try {
      await api.shutdownServer();
      setShutDownDone(true);
      setConfirmShutdown(false);
    } catch {
      setShutDownDone(true);
    }
  };

  const getDeckStats = (deck: DeckMeta) => {
    const summaries = Object.values(deck.pageSummaries || {});
    const notePages = summaries.filter((s) => s.hasNote || (s.cardCount ?? 0) > 0).length;
    const qaTurns = summaries.reduce(
      (acc, s) => acc + (s.cardCount ?? 0) + Math.ceil(s.messageCount / 2),
      0
    );
    const difficultPages = summaries.filter((s) => s.mastery === 'difficult').length;
    return { notePages, qaTurns, difficultPages };
  };

  const needsApiKey =
    chatMode === 'api' && !activeProfile?.apiKey && activeProfile?.provider !== 'ollama';

  if (shutDownDone) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[#f6f5f1] p-6 text-center dark:bg-[#111318]">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-[#171a21]">
          <Power className="mx-auto h-10 w-10 text-stone-400" />
          <h2 className="mt-3 text-base font-bold text-stone-800 dark:text-slate-100">
            基米伴学 (JimiStudy) 后台服务已安全退出
          </h2>
          <p className="mt-1.5 text-xs text-stone-500 dark:text-slate-400">
            你现在可以直接关闭此浏览器标签页。下次学习双击桌面图标或 <code>启动StudyHelper.vbs</code> 即可无黑框启动。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#f6f5f1] text-stone-900 dark:bg-[#111318] dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-stone-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800 dark:bg-[#171a21]/90">
        <div className="flex h-14 items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <img
              src="/icon.png"
              alt="基米伴学"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/logo.svg')) {
                  e.currentTarget.src = '/logo.svg';
                }
              }}
              className="h-9 w-9 shrink-0 object-contain drop-shadow-xs"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight leading-tight">基米伴学</h1>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                JimiStudy · 课程章节管理 · 逐页 AI 伴学 · 分类笔记沉淀
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenNotesHub(selectedCourseId || undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              title="脱离 PPT，按课程或重点分类阅读与一键导出全部笔记"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>纯笔记总览 / 分类导出</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                needsApiKey
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {chatMode === 'web'
                  ? '网页 AI 协同 (免 API)'
                  : activeProfile
                    ? activeProfile.name
                    : '配置 AI 模型'}
              </span>
              {needsApiKey && (
                <span className="ml-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold">
                  待填 Key
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {confirmShutdown ? (
              <div className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs dark:border-red-900/60 dark:bg-red-950/50">
                <button
                  type="button"
                  onClick={() => void handleShutdown()}
                  className="font-semibold text-red-600 hover:underline dark:text-red-300"
                >
                  确认退出服务
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmShutdown(false)}
                  className="text-stone-400 hover:text-stone-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmShutdown(true)}
                title="安全关闭 StudyHelper 后台服务"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Power className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Layout: Left Course Sidebar + Right Chapters Grid */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Courses Sidebar */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-stone-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-[#171a21]">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectCourse('')}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                selectedCourseId === ''
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Layers className="h-4 w-4" />
                <span>全部课件</span>
              </span>
              <span className="rounded-full bg-stone-200/70 px-2 py-0.5 text-[10px] dark:bg-slate-700">
                {decks.length}
              </span>
            </button>

            {unassignedCount > 0 && (
              <button
                type="button"
                onClick={() => onSelectCourse('__unassigned__')}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  selectedCourseId === '__unassigned__'
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <FolderOpen className="h-4 w-4" />
                  <span>未归类课件</span>
                </span>
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] dark:bg-slate-800">
                  {unassignedCount}
                </span>
              </button>
            )}
          </div>

          {/* Courses Section */}
          <div className="mt-5 mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase dark:text-slate-500">
              我的课程 ({courses.length})
            </span>
            <button
              type="button"
              onClick={handleOpenCreateCourse}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>新建课程</span>
            </button>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto">
            {courses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 p-3 text-center text-[11px] leading-relaxed text-stone-400 dark:border-slate-800 dark:text-slate-500">
                按课程建文件夹（如《机器学习》《高数》），把每一章的 PPT 都放进去管理。
                <button
                  type="button"
                  onClick={handleOpenCreateCourse}
                  className="mt-2 block w-full rounded-lg bg-indigo-50 py-1 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  + 创建第一门课程
                </button>
              </div>
            ) : (
              courses.map((course) => {
                const count = decks.filter((d) => d.courseId === course.id).length;
                const active = selectedCourseId === course.id;
                const colorStyle = getCourseColorStyle(course.color);

                return (
                  <div key={course.id}>
                    <div
                      onClick={() => onSelectCourse(course.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors ${
                        active
                          ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'text-stone-700 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorStyle.dot}`} />
                        <span className="truncate">{course.name}</span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <div
                          className="hidden items-center gap-0.5 group-hover:flex"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="编辑课程"
                            onClick={() => handleOpenEditCourse(course)}
                            className="rounded p-1 text-stone-400 hover:bg-white hover:text-stone-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="删除课程（仅移出归类，不删课件）"
                            onClick={() => setConfirmDeleteCourseId(course.id)}
                            className="rounded p-1 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500 group-hover:hidden dark:bg-slate-800 dark:text-slate-400">
                          {count}章
                        </span>
                      </div>
                    </div>

                    {confirmDeleteCourseId === course.id && (
                      <div className="mt-1 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                        <span>删除课程分组？</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteCourse(course.id)}
                            className="font-bold hover:underline"
                          >
                            确认
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCourseId(null)}
                            className="text-stone-500"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Quick Classified Export Shortcut */}
          <div className="mt-3 border-t border-stone-200/80 pt-3 dark:border-slate-800">
            <a
              href={api.classifiedExportUrl({
                courseId: activeCourse ? activeCourse.id : undefined,
                groupBy: 'course',
                includeQa: false,
              })}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-indigo-500/50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {activeCourse ? `一键导出《${activeCourse.name}》笔记` : '一键导出全部课程分类笔记'}
              </span>
            </a>
          </div>
        </aside>

        {/* Right Main Content */}
        <main className="flex-1 overflow-y-auto px-6 py-7">
          <div className="mx-auto max-w-5xl">
            {/* Course Context Banner when inside a Course */}
            {activeCourse && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white px-5 py-4 shadow-2xs dark:border-slate-800 dark:bg-[#171a21]">
                <div className="flex items-center gap-3">
                  <span
                    className={`h-3.5 w-3.5 rounded-full ${getCourseColorStyle(activeCourse.color).dot}`}
                  />
                  <div>
                    <h2 className="text-base font-bold text-stone-900 dark:text-slate-100">
                      {activeCourse.name}
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-slate-400">
                      共 {visibleDecks.length} 个章节课件 · 可一次拖入多个章节 PPT 批量导入
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenNotesHub(activeCourse.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    <BookMarked className="h-3.5 w-3.5" />
                    <span>只看本课笔记</span>
                  </button>
                  <a
                    href={api.classifiedExportUrl({
                      courseId: activeCourse.id,
                      groupBy: 'course',
                      includeQa: false,
                    })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>导出本课笔记 (.md)</span>
                  </a>
                </div>
              </div>
            )}

            {/* Hero Batch Import Dropzone */}
            <section
              onDragOver={(e) => {
                if (!Array.from(e.dataTransfer.types).includes('Files')) return;
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                if (!Array.from(e.dataTransfer.types).includes('Files')) return;
                e.preventDefault();
                setDragging(false);
                void handleFiles(e.dataTransfer.files);
              }}
              className={`relative mb-7 overflow-hidden rounded-2xl border-2 border-dashed p-6 transition-all ${
                dragging
                  ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/30'
                  : 'border-stone-300/90 bg-white hover:border-indigo-400/70 dark:border-slate-700 dark:bg-[#171a21] dark:hover:border-indigo-500/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.pptx,.ppt"
                multiple
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />

              <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                    {importing ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Upload className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                      {importing
                        ? '正在导入课件...'
                        : activeCourse
                          ? `批量导入章节 PPT 到《${activeCourse.name}》`
                          : '导入课件（支持一次多选多个章节 PPT / PDF）'}
                    </h2>
                    <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
                      {importing
                        ? importStatus
                        : '拖拽单个或多个 .pptx / .ppt / .pdf 到此处。按章节名自动排序，支持滚轮翻页、框选提问、纯笔记阅读与分类导出。'}
                    </p>
                    {!importing && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-stone-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 dark:bg-slate-800">
                          <Sparkles className="h-3 w-3 text-indigo-500" />
                          支持多章节批量导入
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 dark:bg-slate-800">
                          鼠标滚轮直接切换 PPT 页面
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 dark:bg-slate-800">
                          纯笔记模式 & 一键分类导出
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
                >
                  {importing ? '处理中...' : '选择课件文件'}
                </button>
              </div>
            </section>

            {errorMsg && (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex-1 whitespace-pre-wrap">{errorMsg}</div>
                <button type="button" onClick={() => setErrorMsg('')} className="opacity-70 hover:opacity-100">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Section Heading + Smart Sort & Drag Hint */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h3 className="text-xs font-semibold text-stone-600 dark:text-slate-300">
                  {activeCourse
                    ? `《${activeCourse.name}》章节列表（${visibleDecks.length} 讲）`
                    : selectedCourseId === '__unassigned__'
                      ? `未归类课件（${visibleDecks.length}）`
                      : `全部课件（${visibleDecks.length}）`}
                </h3>
                {hasReorderableGroup && (
                  <span className="hidden text-[11px] text-stone-400 sm:inline dark:text-slate-500">
                    可直接拖拽卡片或点 ← → 调整顺序
                  </span>
                )}
              </div>

              {hasReorderableGroup && (
                <button
                  type="button"
                  disabled={reordering}
                  onClick={() => void handleAutoSortByChapterNumber()}
                  title="自动识别中文数字（第一章~第十章）与阿拉伯数字（Chapter 1~10）一键排好顺序"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <ArrowDownAZ className="h-3.5 w-3.5" />
                  <span>{reordering ? '排序中...' : '按章节号一键排序'}</span>
                </button>
              )}
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20 text-sm text-stone-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                加载课件库...
              </div>
            ) : visibleDecks.length === 0 ? (
              <div className="rounded-2xl border border-stone-200/80 bg-white/70 py-16 text-center dark:border-slate-800 dark:bg-[#171a21]/60">
                <FileText className="mx-auto h-10 w-10 text-stone-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-medium text-stone-600 dark:text-slate-300">
                  {activeCourse ? `《${activeCourse.name}》下还没有导入章节课件` : '还没有导入任何课件'}
                </p>
                <p className="mt-1 text-xs text-stone-400 dark:text-slate-500">
                  把这门课的所有章节 PPTX 或 PDF 一起拖到上方区域即可自动归档
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleDecks.map((deck) => {
                  const stats = getDeckStats(deck);
                  const isRenaming = renamingId === deck.id;
                  const isConfirmDelete = confirmDeleteId === deck.id;
                  const deckCourse = deck.courseId ? courseMap.get(deck.courseId) || null : null;
                  const groupKey = getDeckGroupKey(deck);
                  const group = groupedVisibleDecks.get(groupKey) || [];
                  const groupIdx = group.findIndex((d) => d.id === deck.id);
                  const canReorder = group.length > 1;
                  const draggedDeck = draggedDeckId
                    ? visibleDecks.find((d) => d.id === draggedDeckId) || null
                    : null;
                  const canAcceptDrop = Boolean(
                    canReorder && draggedDeck && getDeckGroupKey(draggedDeck) === groupKey
                  );

                  const isDragged = draggedDeckId === deck.id;
                  const isDragOver = dragOverDeckId === deck.id && draggedDeckId !== deck.id && canAcceptDrop;

                  return (
                    <div
                      key={deck.id}
                      draggable={Boolean(canReorder && !isRenaming && !isConfirmDelete)}
                      onDragStart={(e) => {
                        if (!canReorder) return;
                        setDraggedDeckId(deck.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', deck.id);
                      }}
                      onDragOver={(e) => {
                        if (!canAcceptDrop) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverDeckId !== deck.id) setDragOverDeckId(deck.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverDeckId === deck.id) setDragOverDeckId(null);
                      }}
                      onDrop={(e) => {
                        if (!canAcceptDrop || !draggedDeckId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        void handleDropReorder(draggedDeckId, deck.id);
                      }}
                      onDragEnd={() => {
                        setDraggedDeckId(null);
                        setDragOverDeckId(null);
                      }}
                      onClick={() => {
                        if (!isRenaming && !isConfirmDelete) onOpenDeck(deck);
                      }}
                      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-xs transition-all dark:bg-[#171a21] ${
                        isDragged
                          ? 'scale-[0.98] border-indigo-400 opacity-50'
                          : isDragOver
                            ? 'scale-[1.01] border-indigo-500 ring-2 ring-indigo-500/40'
                            : 'border-stone-200/90 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:hover:border-indigo-500/50'
                      }`}
                    >
                      {/* Cover */}
                      <div className="relative border-b border-stone-100 dark:border-slate-800">
                        <DeckCoverThumbnail deckId={deck.id} />
                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
                          {(deckCourse || canReorder) && (
                            <span
                              title={canReorder ? '按住卡片可拖拽调整章节顺序' : undefined}
                              className={`inline-flex items-center gap-0.5 rounded-md bg-indigo-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs ${
                                canReorder ? 'cursor-grab active:cursor-grabbing' : ''
                              }`}
                            >
                              {canReorder && <GripVertical className="h-3 w-3 opacity-85" />}
                              <span>{deckCourse ? `第 ${groupIdx + 1} 章` : `#${groupIdx + 1}`}</span>
                            </span>
                          )}
                          <span className="rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-xs">
                            {deck.sourceType}
                          </span>
                        </div>
                        {canReorder && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2 right-2 flex items-center gap-0.5 rounded-lg bg-white/92 p-0.5 shadow-sm ring-1 ring-black/8 backdrop-blur-xs dark:bg-slate-900/90 dark:ring-white/10"
                          >
                            <button
                              type="button"
                              disabled={groupIdx === 0 || reordering}
                              title="往前移一章"
                              onClick={() => void handleReorderChapter(deck, -1)}
                              className="rounded-md p-1 text-stone-600 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={groupIdx === group.length - 1 || reordering}
                              title="往后移一章"
                              onClick={() => void handleReorderChapter(deck, 1)}
                              className="rounded-md p-1 text-stone-600 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                          {deck.lastViewedPage} / {deck.pageCount} 页
                        </span>
                      </div>

                      {/* Body */}
                      <div className="flex flex-1 flex-col p-4">
                        {isRenaming ? (
                          <div
                            className="flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleRenameSubmit(deck.id);
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              className="min-w-0 flex-1 rounded-md border border-indigo-400 bg-white px-2 py-1 text-sm font-semibold focus:outline-none dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameSubmit(deck.id)}
                              className="rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="rounded p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <h4
                              className="line-clamp-2 text-sm font-semibold text-stone-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400"
                              title={deck.title}
                            >
                              {deck.title}
                            </h4>
                            <div
                              className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                title="重命名"
                                onClick={() => {
                                  setRenamingId(deck.id);
                                  setRenameText(deck.title);
                                }}
                                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="删除课件"
                                onClick={() => setConfirmDeleteId(deck.id)}
                                className="rounded-md p-1 text-stone-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Stats row */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <StickyNote className="h-3.5 w-3.5 text-indigo-500" />
                            {stats.notePages} 页笔记
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3.5 w-3.5 text-sky-500" />
                            {stats.qaTurns} 轮问答
                          </span>
                          {stats.difficultPages > 0 && (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              {stats.difficultPages} 难点
                            </span>
                          )}
                        </div>

                        {/* Course Assignment Selector + Timestamp */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-auto flex items-center justify-between gap-2 pt-3"
                        >
                          <select
                            value={deckCourse ? deckCourse.id : ''}
                            onChange={(e) => void handleMoveDeckCourse(deck.id, e.target.value)}
                            title="归属课程"
                            className={`max-w-[140px] truncate rounded-md border px-1.5 py-0.5 text-[11px] font-medium focus:outline-none ${
                              deckCourse
                                ? getCourseColorStyle(deckCourse.color).badge
                                : 'border-stone-200 bg-stone-50 text-stone-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            <option value="">未归类</option>
                            {courses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>

                          <span className="text-[11px] text-stone-400 dark:text-slate-500">
                            {new Date(deck.updatedAt).toLocaleString('zh-CN', {
                              month: 'numeric',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {isConfirmDelete && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-3 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                          >
                            <span>确认删除课件及笔记？</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteDeck(deck.id)}
                                className="rounded bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700"
                              >
                                删除
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded bg-white px-2 py-0.5 text-stone-600 hover:bg-stone-100 dark:bg-slate-800 dark:text-slate-300"
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Create / Edit Course Modal */}
      {showCourseForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setShowCourseForm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#171a21]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingCourse ? '编辑课程' : '新建课程文件夹'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCourseForm(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-600 dark:text-slate-300">
                  课程名称
                </label>
                <input
                  autoFocus
                  value={courseNameInput}
                  onChange={(e) => setCourseNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveCourse();
                  }}
                  placeholder="例如：机器学习 / 操作系统 / 线性代数"
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-stone-600 dark:text-slate-300">
                  标记颜色
                </label>
                <div className="flex items-center gap-2">
                  {COURSE_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCourseColorInput(c.value)}
                      title={c.label}
                      className={`h-7 w-7 rounded-full ${c.dot} transition-transform ${
                        courseColorInput === c.value
                          ? 'scale-110 ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-[#171a21]'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCourseForm(false)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!courseNameInput.trim()}
                onClick={() => void handleSaveCourse()}
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                {editingCourse ? '保存修改' : '创建课程'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
