import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type {
  AppConfig,
  Course,
  CourseColor,
  DeckMeta,
  DigestPageItem,
  MasteryStatus,
  NotesDigestResponse,
  PageSummary,
  SlidePageData,
} from '../../shared/types.js';
import { compareChapterTitles } from '../../shared/chapterSort.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve project root both in dev (`server/src`) and compiled (`dist/server/server/src`)
export function getProjectRoot(): string {
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
    dir = path.dirname(dir);
  }
  return process.cwd();
}

export function getDataDir(): string {
  const custom = process.env.STUDYHELPER_DATA_DIR;
  return custom ? path.resolve(custom) : path.join(getProjectRoot(), 'data');
}

export function getDecksDir(): string {
  return path.join(getDataDir(), 'decks');
}

export function getDeckDir(deckId: string): string {
  assertSafeId(deckId);
  return path.join(getDecksDir(), deckId);
}

export function assertSafeId(id: string): void {
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(id)) {
    throw new Error(`Invalid identifier: ${id}`);
  }
}

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const DEFAULT_SYSTEM_PROMPT = `你是一位耐心、严谨且善于启发思考的学术学习导师。用户正在逐页学习一份课程 PPT/PDF 课件，并向你提问。

请遵循以下原则回答：
1. **紧扣当前页面**：直接基于课件当前页的画面（含公式、图表、框选区域）和文本进行解释，如果用户框选了局部区域，重点聚焦该局部内容。
2. **由浅入深**：先给出一句话直觉/核心结论，再展开严谨推导或关键步骤，必要时结合通俗例子帮助理解。
3. **规范排版**：使用清晰的 Markdown 结构；数学公式统一使用 LaTeX 语法（行内公式用 $...$，独立公式块用 $$...$$）。
4. **凝练实用**：避免客套废话，重点突出，方便用户直接摘录进本页学习笔记。`;

export function createDefaultConfig(): AppConfig {
  return {
    activeProfileId: 'profile-qwen-vl',
    profiles: [
      {
        id: 'profile-qwen-vl',
        name: '通义千问 VL (识图推荐)',
        provider: 'qwen',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKey: '',
        model: 'qwen-vl-max-latest',
        supportsVision: true,
        temperature: 0.4,
        maxTokens: 2048,
      },
      {
        id: 'profile-deepseek',
        name: 'DeepSeek (纯文本深度推导)',
        provider: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: '',
        model: 'deepseek-chat',
        supportsVision: false,
        temperature: 0.4,
        maxTokens: 4096,
      },
    ],
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    theme: 'light',
    defaultIncludeNeighbors: true,
    chatMode: 'web',
    webAiTarget: 'gemini',
  };
}

export function getConfigPath(): string {
  return path.join(getDataDir(), 'config.json');
}

export function loadConfig(): AppConfig {
  ensureDir(getDataDir());
  const existing = readJsonSafe<AppConfig>(getConfigPath());
  if (!existing || !Array.isArray(existing.profiles) || existing.profiles.length === 0) {
    const def = createDefaultConfig();
    writeJsonAtomic(getConfigPath(), def);
    return def;
  }
  return {
    ...createDefaultConfig(),
    ...existing,
  };
}

export function saveConfig(config: AppConfig): AppConfig {
  ensureDir(getDataDir());
  const normalized: AppConfig = {
    activeProfileId: config.activeProfileId || config.profiles[0]?.id || '',
    profiles: config.profiles,
    systemPrompt: config.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
    theme: config.theme === 'dark' ? 'dark' : 'light',
    defaultIncludeNeighbors: Boolean(config.defaultIncludeNeighbors),
    chatMode: config.chatMode === 'web' ? 'web' : 'api',
    webAiTarget: config.webAiTarget || 'gemini',
  };
  writeJsonAtomic(getConfigPath(), normalized);
  return normalized;
}

export function listDecks(): DeckMeta[] {
  const dir = getDecksDir();
  ensureDir(dir);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const decks: DeckMeta[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const meta = readJsonSafe<DeckMeta>(path.join(dir, entry.name, 'meta.json'));
    if (meta) {
      decks.push(meta);
    }
  }
  decks.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return decks;
}

export function getDeckMeta(deckId: string): DeckMeta | null {
  try {
    const metaPath = path.join(getDeckDir(deckId), 'meta.json');
    return readJsonSafe<DeckMeta>(metaPath);
  } catch {
    return null;
  }
}

export function saveDeckMeta(meta: DeckMeta): DeckMeta {
  const deckDir = getDeckDir(meta.id);
  ensureDir(deckDir);
  writeJsonAtomic(path.join(deckDir, 'meta.json'), meta);
  return meta;
}

export function deleteDeck(deckId: string): boolean {
  const deckDir = getDeckDir(deckId);
  if (!fs.existsSync(deckDir)) return false;
  fs.rmSync(deckDir, { recursive: true, force: true });
  return true;
}

export function getDeckPdfPath(deckId: string): string {
  return path.join(getDeckDir(deckId), 'slides.pdf');
}

export function getPageFilePath(deckId: string, pageNumber: number): string {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 5000) {
    throw new Error(`Invalid page number: ${pageNumber}`);
  }
  return path.join(getDeckDir(deckId), 'pages', `${pageNumber}.json`);
}

export function createEmptyPageData(pageNumber: number): SlidePageData {
  return {
    pageNumber,
    mastery: 'none',
    note: '',
    cards: [],
    messages: [],
    pins: [],
    overlays: [],
    extractedText: '',
    speakerNotes: '',
    updatedAt: new Date().toISOString(),
  };
}

export function getPageData(deckId: string, pageNumber: number): SlidePageData {
  const existing = readJsonSafe<SlidePageData>(getPageFilePath(deckId, pageNumber));
  if (!existing) {
    return createEmptyPageData(pageNumber);
  }
  return {
    ...createEmptyPageData(pageNumber),
    ...existing,
    cards: Array.isArray(existing.cards) ? existing.cards : [],
    overlays: Array.isArray(existing.overlays) ? existing.overlays : [],
    pageNumber,
  };
}

export function computePageSummary(page: SlidePageData): PageSummary {
  const cardCount = Array.isArray(page.cards) ? page.cards.length : 0;
  const overlayCount = Array.isArray(page.overlays) ? page.overlays.length : 0;
  return {
    mastery: page.mastery || 'none',
    hasNote: page.note.trim().length > 0 || cardCount > 0,
    cardCount,
    messageCount: page.messages.length,
    pinCount: page.pins.length,
    overlayCount,
    hasSpeakerNotes: page.speakerNotes.trim().length > 0,
  };
}

export function savePageData(deckId: string, page: SlidePageData): {
  page: SlidePageData;
  summary: PageSummary;
} {
  const now = new Date().toISOString();
  const updated: SlidePageData = {
    ...page,
    updatedAt: now,
  };
  writeJsonAtomic(getPageFilePath(deckId, page.pageNumber), updated);

  const summary = computePageSummary(updated);
  const meta = getDeckMeta(deckId);
  if (meta) {
    meta.pageSummaries = meta.pageSummaries || {};
    meta.pageSummaries[page.pageNumber] = summary;
    meta.updatedAt = now;
    saveDeckMeta(meta);
  }

  return { page: updated, summary };
}

export function saveDataUrlAsset(
  deckId: string,
  prefix: string,
  dataUrl: string
): { filename: string; url: string } {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const buffer = Buffer.from(match[2], 'base64');
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'img';
  const filename = `${safePrefix}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const assetsDir = path.join(getDeckDir(deckId), 'assets');
  ensureDir(assetsDir);
  fs.writeFileSync(path.join(assetsDir, filename), buffer);
  return {
    filename,
    url: `/api/decks/${deckId}/assets/${filename}`,
  };
}

export function getAssetPath(deckId: string, filename: string): string | null {
  if (!/^[a-zA-Z0-9_.-]{3,120}$/.test(filename) || filename.includes('..')) {
    return null;
  }
  const fullPath = path.join(getDeckDir(deckId), 'assets', filename);
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}

const MASTERY_LABELS: Record<MasteryStatus, string> = {
  none: '',
  difficult: '重点难点',
  review: '待复习',
  mastered: '已掌握',
};

export function exportDeckMarkdown(deckId: string, includeQa: boolean): string {
  const meta = getDeckMeta(deckId);
  if (!meta) throw new Error('Deck not found');

  const lines: string[] = [];
  lines.push(`# ${meta.title}`);
  lines.push('');
  lines.push(`> 源文件：\`${meta.originalFileName}\` · 共 ${meta.pageCount} 页 · 导出时间：${new Date().toLocaleString('zh-CN')}`);
  lines.push('');

  let exportedPages = 0;

  for (let p = 1; p <= meta.pageCount; p++) {
    const page = getPageData(deckId, p);
    const hasCards = page.cards.length > 0;
    const hasNote = page.note.trim().length > 0;
    const hasQa = includeQa && page.messages.length > 0;
    const hasTag = page.mastery !== 'none';

    if (!hasCards && !hasNote && !hasQa && !hasTag) continue;
    exportedPages++;

    const tagText = MASTERY_LABELS[page.mastery] ? ` [${MASTERY_LABELS[page.mastery]}]` : '';
    lines.push(`---`);
    lines.push('');
    lines.push(`## 第 ${p} 页${tagText}`);
    lines.push('');

    if (hasCards) {
      for (const card of page.cards) {
        const pinBadge = card.pinNumber ? ` [框选 #${card.pinNumber}]` : '';
        lines.push(`### Q${pinBadge}：${card.question.trim()}`);
        lines.push('');
        lines.push(card.answer.trim());
        lines.push('');
      }
    }

    if (hasNote) {
      lines.push(`### 补充笔记`);
      lines.push('');
      lines.push(page.note.trim());
      lines.push('');
    }

    if (hasQa) {
      lines.push(`### AI 问答记录`);
      lines.push('');
      for (const msg of page.messages) {
        if (msg.role === 'user') {
          const pinBadge = msg.pinNumber ? ` [框选区域 #${msg.pinNumber}]` : '';
          lines.push(`**Q${pinBadge}：** ${msg.content.trim()}`);
          lines.push('');
        } else {
          lines.push(`**A：**`);
          lines.push('');
          lines.push(msg.content.trim());
          lines.push('');
        }
      }
    }
  }

  if (exportedPages === 0) {
    lines.push('_当前课件暂无笔记或标记页面。_');
    lines.push('');
  }

  return lines.join('\n');
}

export function getCoursesPath(): string {
  return path.join(getDataDir(), 'courses.json');
}

const VALID_COURSE_COLORS: CourseColor[] = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'violet'];

export function listCourses(): Course[] {
  ensureDir(getDataDir());
  const raw = readJsonSafe<{ courses?: Course[] }>(getCoursesPath());
  const courses = Array.isArray(raw?.courses) ? raw.courses : [];
  return courses.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

function saveCourses(courses: Course[]): void {
  ensureDir(getDataDir());
  writeJsonAtomic(getCoursesPath(), { courses });
}

export function getCourse(courseId: string): Course | null {
  return listCourses().find((c) => c.id === courseId) || null;
}

export function createCourse(args: {
  name: string;
  color?: CourseColor;
  description?: string;
}): Course {
  const courses = listCourses();
  const now = new Date().toISOString();
  const color =
    args.color && VALID_COURSE_COLORS.includes(args.color)
      ? args.color
      : VALID_COURSE_COLORS[courses.length % VALID_COURSE_COLORS.length];
  const course: Course = {
    id: `course-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    name: args.name.trim() || '未命名课程',
    color,
    description: args.description?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };
  courses.push(course);
  saveCourses(courses);
  return course;
}

export function updateCourse(
  courseId: string,
  patch: Partial<Pick<Course, 'name' | 'color' | 'description'>>
): Course | null {
  const courses = listCourses();
  const idx = courses.findIndex((c) => c.id === courseId);
  if (idx < 0) return null;
  const cur = courses[idx];
  if (typeof patch.name === 'string' && patch.name.trim()) {
    cur.name = patch.name.trim();
  }
  if (patch.color && VALID_COURSE_COLORS.includes(patch.color)) {
    cur.color = patch.color;
  }
  if (typeof patch.description === 'string') {
    cur.description = patch.description.trim();
  }
  cur.updatedAt = new Date().toISOString();
  courses[idx] = cur;
  saveCourses(courses);
  return cur;
}

export function deleteCourse(courseId: string): boolean {
  const courses = listCourses();
  const next = courses.filter((c) => c.id !== courseId);
  if (next.length === courses.length) return false;
  saveCourses(next);

  // Unassign decks belonging to deleted course (never delete user slides/notes)
  for (const deck of listDecks()) {
    if (deck.courseId === courseId) {
      deck.courseId = null;
      deck.chapterOrder = undefined;
      saveDeckMeta(deck);
    }
  }
  return true;
}

export function reorderCourseDecks(courseId: string, deckIds: string[]): DeckMeta[] {
  const updated: DeckMeta[] = [];
  deckIds.forEach((deckId, idx) => {
    const meta = getDeckMeta(deckId);
    if (!meta) return;
    meta.courseId = courseId;
    meta.chapterOrder = idx + 1;
    saveDeckMeta(meta);
    updated.push(meta);
  });
  return updated;
}

export function reorderDecks(deckIds: string[]): DeckMeta[] {
  const updated: DeckMeta[] = [];
  deckIds.forEach((deckId, idx) => {
    const meta = getDeckMeta(deckId);
    if (!meta) return;
    meta.chapterOrder = idx + 1;
    saveDeckMeta(meta);
    updated.push(meta);
  });
  return updated;
}

export function insertDeckIntoSortedOrder(deckId: string, courseId: string | null): number {
  const target = getDeckMeta(deckId);
  if (!target) return 1;

  const courses = new Set(listCourses().map((c) => c.id));
  const normalizeCourse = (cid: string | null | undefined) =>
    cid && courses.has(cid) ? cid : null;
  const targetCourse = normalizeCourse(courseId);

  const siblings = listDecks()
    .filter((d) => d.id !== deckId && normalizeCourse(d.courseId) === targetCourse)
    .sort((a, b) => {
      const oa = typeof a.chapterOrder === 'number' ? a.chapterOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.chapterOrder === 'number' ? b.chapterOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return compareChapterTitles(a.title, b.title);
    });

  let insertAt = siblings.findIndex((s) => compareChapterTitles(target.title, s.title) < 0);
  if (insertAt < 0) insertAt = siblings.length;

  const ordered = [...siblings];
  ordered.splice(insertAt, 0, target);
  ordered.forEach((d, idx) => {
    const meta = d.id === target.id ? target : getDeckMeta(d.id);
    if (!meta) return;
    if (meta.chapterOrder !== idx + 1) {
      meta.chapterOrder = idx + 1;
      saveDeckMeta(meta);
    }
  });
  return insertAt + 1;
}

export function getNextChapterOrder(courseId: string): number {
  const decks = listDecks().filter((d) => d.courseId === courseId);
  const maxOrder = decks.reduce((max, d) => Math.max(max, d.chapterOrder || 0), 0);
  return maxOrder + 1;
}

export function sortCourseDecks(decks: DeckMeta[]): DeckMeta[] {
  return [...decks].sort((a, b) => {
    const oa = typeof a.chapterOrder === 'number' ? a.chapterOrder : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.chapterOrder === 'number' ? b.chapterOrder : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return compareChapterTitles(a.title, b.title);
  });
}

export function buildNotesDigest(options: {
  courseId?: string;
  deckId?: string;
  mastery?: MasteryStatus | 'all';
  includeQaOnly?: boolean;
}): NotesDigestResponse {
  const courses = listCourses();
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const allDecks = listDecks();

  let targetDecks = allDecks;
  if (options.deckId) {
    targetDecks = targetDecks.filter((d) => d.id === options.deckId);
  } else if (options.courseId === '__unassigned__') {
    targetDecks = targetDecks.filter((d) => !d.courseId || !courseMap.has(d.courseId));
  } else if (options.courseId) {
    targetDecks = targetDecks.filter((d) => d.courseId === options.courseId);
  }

  // Group and order decks: courses in creation order -> chapters in chapterOrder -> unassigned last
  const courseRank = new Map<string, number>();
  courses.forEach((c, idx) => courseRank.set(c.id, idx));

  targetDecks.sort((a, b) => {
    const ra = a.courseId && courseRank.has(a.courseId) ? courseRank.get(a.courseId)! : 99999;
    const rb = b.courseId && courseRank.has(b.courseId) ? courseRank.get(b.courseId)! : 99999;
    if (ra !== rb) return ra - rb;
    const oa = typeof a.chapterOrder === 'number' ? a.chapterOrder : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.chapterOrder === 'number' ? b.chapterOrder : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return compareChapterTitles(a.title, b.title);
  });

  const items: DigestPageItem[] = [];
  const stats = {
    totalPages: 0,
    notedPages: 0,
    difficultPages: 0,
    reviewPages: 0,
    masteredPages: 0,
    qaPages: 0,
  };

  for (const deck of targetDecks) {
    const course = deck.courseId ? courseMap.get(deck.courseId) || null : null;
    for (let p = 1; p <= deck.pageCount; p++) {
      const page = getPageData(deck.id, p);
      const hasCards = page.cards.length > 0;
      const hasNote = page.note.trim().length > 0 || hasCards;
      const hasQa = page.messages.length > 0;
      const hasTag = page.mastery !== 'none';

      if (!hasNote && !hasTag && !(options.includeQaOnly && hasQa)) continue;

      if (options.mastery && options.mastery !== 'all' && page.mastery !== options.mastery) {
        continue;
      }

      stats.totalPages++;
      if (hasNote) stats.notedPages++;
      if (page.mastery === 'difficult') stats.difficultPages++;
      if (page.mastery === 'review') stats.reviewPages++;
      if (page.mastery === 'mastered') stats.masteredPages++;
      if (hasQa) stats.qaPages++;

      items.push({
        deckId: deck.id,
        deckTitle: deck.title,
        courseId: course ? course.id : null,
        courseName: course ? course.name : '未归类课件',
        courseColor: course ? course.color : 'stone',
        chapterOrder: deck.chapterOrder || 0,
        pageNumber: p,
        mastery: page.mastery,
        note: page.note,
        cards: page.cards,
        messages: page.messages,
        updatedAt: page.updatedAt,
      });
    }
  }

  return { items, courses, stats };
}

function cleanReasoningTag(content: string): string {
  return content
    .replace(/^<details>\s*<summary>深度思考过程<\/summary>[\s\S]*?<\/details>\s*/m, '')
    .trim();
}

export function exportClassifiedMarkdown(options: {
  courseId?: string;
  deckId?: string;
  groupBy: 'course' | 'mastery';
  mastery?: MasteryStatus | 'all';
  includeQa: boolean;
}): { filename: string; markdown: string } {
  const digest = buildNotesDigest({
    courseId: options.courseId,
    deckId: options.deckId,
    mastery: options.mastery,
    includeQaOnly: options.includeQa,
  });

  let scopeTitle = '全部课程学习笔记汇总';
  if (options.deckId) {
    const deck = getDeckMeta(options.deckId);
    if (deck) scopeTitle = `${deck.title} - 学习笔记`;
  } else if (options.courseId === '__unassigned__') {
    scopeTitle = '未归类课件 - 学习笔记汇总';
  } else if (options.courseId) {
    const course = getCourse(options.courseId);
    if (course) scopeTitle = `${course.name} - 课程学习笔记汇总`;
  }

  const groupSuffix = options.groupBy === 'mastery' ? '按重点分类' : '按课程章节分类';
  const lines: string[] = [];
  lines.push(`# ${scopeTitle}`);
  lines.push('');
  lines.push(
    `> 分类方式：**${groupSuffix}** · 共收录 ${digest.items.length} 页（含笔记 ${digest.stats.notedPages} 页 · 重点难点 ${digest.stats.difficultPages} 页 · 待复习 ${digest.stats.reviewPages} 页 · 已掌握 ${digest.stats.masteredPages} 页） · 导出时间：${new Date().toLocaleString('zh-CN')}`
  );
  lines.push('');

  if (digest.items.length === 0) {
    lines.push('_当前筛选条件下暂无学习笔记或标记页面。_');
    lines.push('');
    const safeEmpty = `${scopeTitle.replace(/[\\/:*?"<>|]/g, '_')}-${groupSuffix}.md`;
    return { filename: safeEmpty, markdown: lines.join('\n') };
  }

  const appendPageContent = (item: DigestPageItem) => {
    const hasCards = item.cards && item.cards.length > 0;
    const hasFreeNote = item.note.trim().length > 0;

    if (hasCards) {
      for (const card of item.cards) {
        const pinBadge = card.pinNumber ? ` [框选 #${card.pinNumber}]` : '';
        lines.push(`#### Q${pinBadge}：${card.question.trim()}`);
        lines.push('');
        lines.push(card.answer.trim());
        lines.push('');
      }
    }

    if (hasFreeNote) {
      if (hasCards) {
        lines.push('#### 补充笔记');
        lines.push('');
      }
      lines.push(item.note.trim());
      lines.push('');
    }

    if (!hasCards && !hasFreeNote) {
      lines.push('_（本页已标记但暂未填写笔记）_');
      lines.push('');
    }

    if (options.includeQa && item.messages.length > 0) {
      lines.push('#### AI 问答摘录');
      lines.push('');
      for (const msg of item.messages) {
        if (msg.role === 'user') {
          const pinBadge = msg.pinNumber ? ` [框选 #${msg.pinNumber}]` : '';
          lines.push(`**Q${pinBadge}：** ${msg.content.trim()}`);
          lines.push('');
        } else {
          lines.push(`**A：**`);
          lines.push('');
          lines.push(cleanReasoningTag(msg.content));
          lines.push('');
        }
      }
    }
  };

  if (options.groupBy === 'course') {
    // Group: Course -> Chapter (Deck) -> Pages
    const courseGroups = new Map<
      string,
      { courseName: string; decks: Map<string, { deckTitle: string; items: DigestPageItem[] }> }
    >();

    for (const item of digest.items) {
      const cKey = item.courseId || '__unassigned__';
      if (!courseGroups.has(cKey)) {
        courseGroups.set(cKey, { courseName: item.courseName, decks: new Map() });
      }
      const cg = courseGroups.get(cKey)!;
      if (!cg.decks.has(item.deckId)) {
        cg.decks.set(item.deckId, { deckTitle: item.deckTitle, items: [] });
      }
      cg.decks.get(item.deckId)!.items.push(item);
    }

    // Table of Contents
    lines.push('## 目录');
    lines.push('');
    for (const cg of courseGroups.values()) {
      lines.push(`- **${cg.courseName}**`);
      for (const dg of cg.decks.values()) {
        lines.push(`  - ${dg.deckTitle}（${dg.items.length} 页笔记）`);
      }
    }
    lines.push('');

    for (const cg of courseGroups.values()) {
      lines.push('---');
      lines.push('');
      lines.push(`# ${cg.courseName}`);
      lines.push('');
      for (const dg of cg.decks.values()) {
        lines.push(`## ${dg.deckTitle}`);
        lines.push('');
        for (const item of dg.items) {
          const tag = MASTERY_LABELS[item.mastery] ? ` [${MASTERY_LABELS[item.mastery]}]` : '';
          lines.push(`### 第 ${item.pageNumber} 页${tag}`);
          lines.push('');
          appendPageContent(item);
        }
      }
    }
  } else {
    // Group by Mastery category: difficult -> review -> mastered -> none
    const buckets: Array<{ key: MasteryStatus; title: string; items: DigestPageItem[] }> = [
      { key: 'difficult', title: '🔥 重点难点', items: [] },
      { key: 'review', title: '🕒 待复习', items: [] },
      { key: 'mastered', title: '✅ 已掌握', items: [] },
      { key: 'none', title: '📝 常规学习笔记', items: [] },
    ];
    for (const item of digest.items) {
      const bucket = buckets.find((b) => b.key === item.mastery) || buckets[3];
      bucket.items.push(item);
    }

    lines.push('## 分类目录');
    lines.push('');
    for (const b of buckets) {
      if (b.items.length === 0) continue;
      lines.push(`- **${b.title}**（${b.items.length} 页）`);
    }
    lines.push('');

    for (const b of buckets) {
      if (b.items.length === 0) continue;
      lines.push('---');
      lines.push('');
      lines.push(`# ${b.title}`);
      lines.push('');
      for (const item of b.items) {
        lines.push(`## ${item.courseName} · ${item.deckTitle} · 第 ${item.pageNumber} 页`);
        lines.push('');
        appendPageContent(item);
      }
    }
  }

  const safeName = `${scopeTitle.replace(/[\\/:*?"<>|]/g, '_')}-${groupSuffix}.md`;
  return { filename: safeName, markdown: lines.join('\n') };
}

export interface SearchHit {
  pageNumber: number;
  source: 'note' | 'qa' | 'slide' | 'speaker';
  snippet: string;
}

export function searchDeck(deckId: string, query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const meta = getDeckMeta(deckId);
  if (!meta) return [];

  const hits: SearchHit[] = [];

  const makeSnippet = (text: string): string => {
    const idx = text.toLowerCase().indexOf(q);
    if (idx < 0) return text.slice(0, 90);
    const start = Math.max(0, idx - 28);
    const end = Math.min(text.length, idx + q.length + 52);
    const prefix = start > 0 ? '...' : '';
    const suffix = end < text.length ? '...' : '';
    return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ')}${suffix}`;
  };

  for (let p = 1; p <= meta.pageCount; p++) {
    const page = getPageData(deckId, p);
    const matchingCard = page.cards.find(
      (c) => c.question.toLowerCase().includes(q) || c.answer.toLowerCase().includes(q)
    );
    const matchingOverlay = page.overlays.find(
      (o) => o.type === 'text' && o.text && o.text.toLowerCase().includes(q)
    );
    if (matchingCard) {
      const targetText = matchingCard.question.toLowerCase().includes(q)
        ? matchingCard.question
        : matchingCard.answer;
      hits.push({ pageNumber: p, source: 'note', snippet: makeSnippet(targetText) });
    } else if (matchingOverlay?.text) {
      hits.push({ pageNumber: p, source: 'note', snippet: makeSnippet(matchingOverlay.text) });
    } else if (page.note && page.note.toLowerCase().includes(q)) {
      hits.push({ pageNumber: p, source: 'note', snippet: makeSnippet(page.note) });
    }
    for (const msg of page.messages) {
      if (msg.content.toLowerCase().includes(q)) {
        hits.push({ pageNumber: p, source: 'qa', snippet: makeSnippet(msg.content) });
        break;
      }
    }
    if (page.extractedText && page.extractedText.toLowerCase().includes(q)) {
      hits.push({ pageNumber: p, source: 'slide', snippet: makeSnippet(page.extractedText) });
    } else if (page.speakerNotes && page.speakerNotes.toLowerCase().includes(q)) {
      hits.push({ pageNumber: p, source: 'speaker', snippet: makeSnippet(page.speakerNotes) });
    }
  }

  return hits.slice(0, 60);
}
