import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import type {
  AppConfig,
  ArchiveQaPayload,
  ChatMessage,
  ChatRequestPayload,
  CourseColor,
  DeckMeta,
  MasteryStatus,
  ModelProfile,
  PinAnnotation,
  QaNoteCard,
  RegionRect,
  SummarizeNotesPayload,
} from '../../shared/types.js';
import {
  buildNotesDigest,
  createCourse,
  deleteCourse,
  deleteDeck,
  ensureDir,
  exportClassifiedMarkdown,
  exportDeckMarkdown,
  getAssetPath,
  getDataDir,
  getDeckDir,
  getDeckMeta,
  getDeckPdfPath,
  getNextChapterOrder,
  getPageData,
  getProjectRoot,
  insertDeckIntoSortedOrder,
  listCourses,
  listDecks,
  loadConfig,
  reorderCourseDecks,
  reorderDecks,
  saveConfig,
  saveDataUrlAsset,
  saveDeckMeta,
  savePageData,
  searchDeck,
  updateCourse,
} from './storage.js';
import {
  convertPresentationToPdf,
  extractPptxMetadata,
  getPdfPageCount,
} from './pptx.js';
import {
  buildOpenAIMessages,
  resolveModelProfile,
  streamChatCompletion,
  summarizeConversationToNote,
  testModelProfile,
} from './llm.js';

const app = express();
const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Blocked by StudyHelper localhost-only CORS policy'));
      }
    },
  })
);
app.use(express.json({ limit: '50mb' }));

// Serve PDF.js CMaps & standard fonts locally for crisp CJK/Chinese PDF rendering
const projectRoot = getProjectRoot();
const pdfjsRoot = path.join(projectRoot, 'node_modules', 'pdfjs-dist');
if (fs.existsSync(path.join(pdfjsRoot, 'cmaps'))) {
  app.use('/pdfjs/cmaps', express.static(path.join(pdfjsRoot, 'cmaps')));
}
if (fs.existsSync(path.join(pdfjsRoot, 'standard_fonts'))) {
  app.use('/pdfjs/standard_fonts', express.static(path.join(pdfjsRoot, 'standard_fonts')));
}

// Temporary upload staging directory
const uploadTmpDir = path.join(getDataDir(), 'tmp');
ensureDir(uploadTmpDir);
const upload = multer({
  dest: uploadTmpDir,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB max slide deck
});

/**
 * Fix Multer/Busboy UTF-8 filename mojibake (common for Chinese filenames).
 */
function decodeUploadedFilename(rawName: string): string {
  try {
    const decoded = Buffer.from(rawName, 'latin1').toString('utf8');
    // If decoded string contains valid non-replacement UTF-8 characters and differs, prefer it
    if (decoded && !decoded.includes('\uFFFD') && decoded !== rawName) {
      return decoded;
    }
  } catch {
    // ignore
  }
  return rawName;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dataDir: getDataDir() });
});

// ======================== Courses ========================

app.get('/api/courses', (_req, res) => {
  res.json({ courses: listCourses() });
});

app.post('/api/courses', (req, res) => {
  try {
    const { name, color, description } = req.body as {
      name?: string;
      color?: CourseColor;
      description?: string;
    };
    if (!name || !name.trim()) {
      res.status(400).json({ error: '请输入课程名称' });
      return;
    }
    const course = createCourse({ name, color, description });
    res.status(201).json({ course });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '创建课程失败' });
  }
});

app.patch('/api/courses/:courseId', (req, res) => {
  try {
    const { name, color, description } = req.body as {
      name?: string;
      color?: CourseColor;
      description?: string;
    };
    const updated = updateCourse(req.params.courseId, { name, color, description });
    if (!updated) {
      res.status(404).json({ error: '课程不存在' });
      return;
    }
    res.json({ course: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '更新课程失败' });
  }
});

app.delete('/api/courses/:courseId', (req, res) => {
  const ok = deleteCourse(req.params.courseId);
  if (!ok) {
    res.status(404).json({ error: '课程不存在' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/courses/:courseId/reorder', (req, res) => {
  try {
    const { deckIds } = req.body as { deckIds?: string[] };
    if (!Array.isArray(deckIds)) {
      res.status(400).json({ error: '无效的排序列表' });
      return;
    }
    const decks = reorderCourseDecks(req.params.courseId, deckIds);
    res.json({ decks });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '章节排序失败' });
  }
});

// ======================== Pure Notes Digest & Classified Export ========================

app.get('/api/notes/digest', (req, res) => {
  try {
    const courseId = typeof req.query.courseId === 'string' && req.query.courseId ? req.query.courseId : undefined;
    const deckId = typeof req.query.deckId === 'string' && req.query.deckId ? req.query.deckId : undefined;
    const mastery =
      typeof req.query.mastery === 'string' &&
      ['all', 'none', 'difficult', 'review', 'mastered'].includes(req.query.mastery)
        ? (req.query.mastery as MasteryStatus | 'all')
        : 'all';
    const includeQaOnly = req.query.includeQa === '1';

    const digest = buildNotesDigest({ courseId, deckId, mastery, includeQaOnly });
    res.json(digest);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '读取笔记汇总失败' });
  }
});

app.get('/api/notes/export', (req, res) => {
  try {
    const courseId = typeof req.query.courseId === 'string' && req.query.courseId ? req.query.courseId : undefined;
    const deckId = typeof req.query.deckId === 'string' && req.query.deckId ? req.query.deckId : undefined;
    const groupBy = req.query.groupBy === 'mastery' ? 'mastery' : 'course';
    const mastery =
      typeof req.query.mastery === 'string' &&
      ['all', 'none', 'difficult', 'review', 'mastered'].includes(req.query.mastery)
        ? (req.query.mastery as MasteryStatus | 'all')
        : 'all';
    const includeQa = req.query.includeQa === '1';

    const { filename, markdown } = exportClassifiedMarkdown({
      courseId,
      deckId,
      groupBy,
      mastery,
      includeQa,
    });

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
    );
    res.send(markdown);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '分类导出笔记失败' });
  }
});

// ======================== Config & AI Models ========================

app.get('/api/config', (_req, res) => {
  res.json(loadConfig());
});

app.put('/api/config', (req, res) => {
  try {
    const body = req.body as AppConfig;
    if (!body || !Array.isArray(body.profiles)) {
      res.status(400).json({ error: '无效的配置格式' });
      return;
    }
    const saved = saveConfig(body);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/config/test', async (req, res) => {
  try {
    const profile = req.body as ModelProfile;
    const result = await testModelProfile(profile);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      latencyMs: 0,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// ======================== Decks ========================

app.get('/api/decks', (_req, res) => {
  res.json({ decks: listDecks() });
});

app.post('/api/decks/reorder', (req, res) => {
  try {
    const { deckIds } = req.body as { deckIds?: string[] };
    if (!Array.isArray(deckIds)) {
      res.status(400).json({ error: '无效的排序列表' });
      return;
    }
    const decks = reorderDecks(deckIds);
    res.json({ decks });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '课件排序失败' });
  }
});

app.post('/api/decks/import', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: '未收到上传的课件文件' });
    return;
  }

  const originalName = decodeUploadedFilename(file.originalname || 'slides.pdf');
  const ext = path.extname(originalName).toLowerCase();

  if (!['.pdf', '.pptx', '.ppt'].includes(ext)) {
    fs.rmSync(file.path, { force: true });
    res.status(400).json({ error: '仅支持导入 .pdf、.pptx 或 .ppt 格式的课件' });
    return;
  }

  const deckId = `deck-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const deckDir = getDeckDir(deckId);
  ensureDir(deckDir);
  const pdfDestPath = getDeckPdfPath(deckId);

  try {
    let sourceType: 'pdf' | 'pptx' | 'ppt' = 'pdf';
    let extractedSlides: Array<{ pageNumber: number; text: string; speakerNotes: string }> = [];
    let converterUsed: string | undefined;

    if (ext === '.pdf') {
      sourceType = 'pdf';
      fs.renameSync(file.path, pdfDestPath);
    } else {
      sourceType = ext === '.pptx' ? 'pptx' : 'ppt';
      const sourceSavePath = path.join(deckDir, `source${ext}`);
      fs.renameSync(file.path, sourceSavePath);

      if (ext === '.pptx') {
        extractedSlides = extractPptxMetadata(sourceSavePath);
      }

      const conv = await convertPresentationToPdf(sourceSavePath, pdfDestPath);
      converterUsed = conv.converter;
    }

    const pdfPageCount = await getPdfPageCount(pdfDestPath);
    const pageCount = Math.max(pdfPageCount, extractedSlides.length, 1);
    const now = new Date().toISOString();
    const title = path.basename(originalName, ext) || '未命名课件';
    const rawCourseId = typeof req.body?.courseId === 'string' ? req.body.courseId.trim() : '';
    const courseId = rawCourseId && rawCourseId !== '__unassigned__' ? rawCourseId : null;
    const chapterOrder = courseId ? getNextChapterOrder(courseId) : undefined;

    const meta: DeckMeta = {
      id: deckId,
      title,
      originalFileName: originalName,
      sourceType,
      pageCount,
      lastViewedPage: 1,
      courseId,
      chapterOrder,
      createdAt: now,
      updatedAt: now,
      pageSummaries: {},
    };
    saveDeckMeta(meta);
    meta.chapterOrder = insertDeckIntoSortedOrder(deckId, courseId);

    // Pre-populate slide text and speaker notes from PPTX XML
    for (const slideInfo of extractedSlides) {
      if (slideInfo.text || slideInfo.speakerNotes) {
        const page = getPageData(deckId, slideInfo.pageNumber);
        page.extractedText = slideInfo.text;
        page.speakerNotes = slideInfo.speakerNotes;
        savePageData(deckId, page);
      }
    }

    const finalMeta = getDeckMeta(deckId) || meta;
    res.status(201).json({ deck: finalMeta, converterUsed });
  } catch (err) {
    fs.rmSync(file.path, { force: true });
    fs.rmSync(deckDir, { recursive: true, force: true });
    res.status(500).json({
      error: err instanceof Error ? err.message : '课件导入失败',
    });
  }
});

app.get('/api/decks/:deckId', (req, res) => {
  const meta = getDeckMeta(req.params.deckId);
  if (!meta) {
    res.status(404).json({ error: '课件不存在' });
    return;
  }
  res.json({ deck: meta });
});

app.patch('/api/decks/:deckId', (req, res) => {
  const meta = getDeckMeta(req.params.deckId);
  if (!meta) {
    res.status(404).json({ error: '课件不存在' });
    return;
  }
  const { title, lastViewedPage, pageCount, slideTexts, courseId, chapterOrder } = req.body as {
    title?: string;
    lastViewedPage?: number;
    pageCount?: number;
    slideTexts?: Record<string, string>;
    courseId?: string | null;
    chapterOrder?: number;
  };

  if (typeof title === 'string' && title.trim()) {
    meta.title = title.trim();
  }
  let movedToCourse: string | null | undefined;
  if (courseId !== undefined) {
    const nextCourseId = courseId && courseId !== '__unassigned__' ? courseId : null;
    if (nextCourseId !== meta.courseId) {
      meta.courseId = nextCourseId;
      meta.chapterOrder = nextCourseId ? getNextChapterOrder(nextCourseId) : undefined;
      movedToCourse = nextCourseId;
    }
  }
  if (typeof chapterOrder === 'number' && Number.isFinite(chapterOrder)) {
    meta.chapterOrder = chapterOrder;
  }
  if (typeof pageCount === 'number' && Number.isInteger(pageCount) && pageCount >= 1) {
    meta.pageCount = pageCount;
  }
  if (
    typeof lastViewedPage === 'number' &&
    Number.isInteger(lastViewedPage) &&
    lastViewedPage >= 1
  ) {
    meta.lastViewedPage = Math.min(lastViewedPage, meta.pageCount);
  }
  meta.updatedAt = new Date().toISOString();
  saveDeckMeta(meta);
  if (movedToCourse !== undefined && typeof chapterOrder !== 'number') {
    insertDeckIntoSortedOrder(meta.id, movedToCourse);
  }

  // Optionally bulk-cache extracted PDF texts from frontend pdf.js
  if (slideTexts && typeof slideTexts === 'object') {
    for (const [pageStr, txt] of Object.entries(slideTexts)) {
      const pNum = parseInt(pageStr, 10);
      if (Number.isInteger(pNum) && pNum >= 1 && pNum <= meta.pageCount && typeof txt === 'string') {
        const page = getPageData(meta.id, pNum);
        if (!page.extractedText.trim() && txt.trim()) {
          page.extractedText = txt;
          savePageData(meta.id, page);
        }
      }
    }
  }

  res.json({ deck: getDeckMeta(meta.id) || meta });
});

app.delete('/api/decks/:deckId', (req, res) => {
  const ok = deleteDeck(req.params.deckId);
  if (!ok) {
    res.status(404).json({ error: '课件不存在' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/decks/:deckId/pdf', (req, res) => {
  try {
    const pdfPath = getDeckPdfPath(req.params.deckId);
    if (!fs.existsSync(pdfPath)) {
      res.status(404).json({ error: 'PDF 文件不存在' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.sendFile(pdfPath, { dotfiles: 'allow' });
  } catch {
    res.status(400).json({ error: '无效的课件 ID' });
  }
});

app.get('/api/decks/:deckId/assets/:filename', (req, res) => {
  try {
    const filePath = getAssetPath(req.params.deckId, req.params.filename);
    if (!filePath) {
      res.status(404).json({ error: '图片不存在' });
      return;
    }
    res.sendFile(filePath, { dotfiles: 'allow' });
  } catch {
    res.status(400).json({ error: '无效路径' });
  }
});

app.post('/api/decks/:deckId/assets', (req, res) => {
  try {
    const { deckId } = req.params;
    if (!getDeckMeta(deckId)) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }
    const { dataUrl, prefix } = req.body as { dataUrl?: string; prefix?: string };
    if (!dataUrl) {
      res.status(400).json({ error: '缺少图片数据' });
      return;
    }
    const saved = saveDataUrlAsset(deckId, prefix || 'snip', dataUrl);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存图片失败' });
  }
});

app.get('/api/decks/:deckId/search', (req, res) => {
  try {
    const q = String(req.query.q || '');
    const hits = searchDeck(req.params.deckId, q);
    res.json({ hits });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '搜索失败' });
  }
});

app.get('/api/decks/:deckId/export', (req, res) => {
  try {
    const meta = getDeckMeta(req.params.deckId);
    if (!meta) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }
    const includeQa = req.query.includeQa !== '0';
    const md = exportDeckMarkdown(meta.id, includeQa);
    const safeFileName = `${meta.title.replace(/[\\/:*?"<>|]/g, '_')}-学习笔记.md`;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName)}`
    );
    res.send(md);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '导出失败' });
  }
});

// ======================== Per-Slide Sub-Page ========================

app.get('/api/decks/:deckId/pages/:pageNumber', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    if (!getDeckMeta(deckId)) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }
    const page = getPageData(deckId, pageNumber);
    res.json({ page });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '读取页面失败' });
  }
});

app.patch('/api/decks/:deckId/pages/:pageNumber', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    if (!getDeckMeta(deckId)) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }
    const current = getPageData(deckId, pageNumber);
    const { note, mastery, extractedText, speakerNotes, pins, cards, overlays } = req.body as Partial<typeof current>;

    if (typeof note === 'string') current.note = note;
    if (mastery && ['none', 'difficult', 'review', 'mastered'].includes(mastery)) {
      current.mastery = mastery;
    }
    if (typeof extractedText === 'string') current.extractedText = extractedText;
    if (typeof speakerNotes === 'string') current.speakerNotes = speakerNotes;
    if (Array.isArray(pins)) current.pins = pins;
    if (Array.isArray(cards)) current.cards = cards;
    if (Array.isArray(overlays)) current.overlays = overlays;

    const result = savePageData(deckId, current);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '保存页面失败' });
  }
});

// Batch-add Q&A Note Cards (from Gemini paste or manual add), with optional slide Pin creation!
app.post('/api/decks/:deckId/pages/:pageNumber/cards', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    if (!getDeckMeta(deckId)) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }

    const body = req.body as {
      items?: Array<{ question: string; answer: string }>;
      sourceLabel?: string;
      cropImageDataUrl?: string;
      regionRect?: RegionRect;
    };

    const items = Array.isArray(body?.items)
      ? body.items.filter((i) => i && typeof i.answer === 'string' && i.answer.trim())
      : [];
    if (items.length === 0) {
      res.status(400).json({ error: '没有可保存的问答内容' });
      return;
    }

    const page = getPageData(deckId, pageNumber);
    const now = new Date().toISOString();

    let savedCropUrl: string | undefined;
    let createdPin: PinAnnotation | undefined;

    if (body.cropImageDataUrl) {
      try {
        const saved = saveDataUrlAsset(deckId, `p${pageNumber}-pin`, body.cropImageDataUrl);
        savedCropUrl = saved.url;
      } catch (e) {
        console.warn('[cards] Failed to save crop asset:', e);
      }
    }

    const createdCards: QaNoteCard[] = [];
    items.forEach((item, idx) => {
      const cardId = `card-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const question = (item.question || '').trim() || `第 ${pageNumber} 页学习问题`;
      const answer = item.answer.trim();

      // Attach region pin to the first card in the batch
      if (idx === 0 && body.regionRect) {
        const nextNum = page.pins.reduce((max, p) => Math.max(max, p.number), 0) + 1;
        createdPin = {
          id: `pin-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
          number: nextNum,
          rect: body.regionRect,
          label: question.slice(0, 40),
          messageId: cardId,
          cropImageUrl: savedCropUrl,
          createdAt: now,
        };
        page.pins.push(createdPin);
      }

      const card: QaNoteCard = {
        id: cardId,
        question,
        answer,
        sourceLabel: (body.sourceLabel || 'Gemini 网页版').trim(),
        pinId: idx === 0 ? createdPin?.id : undefined,
        pinNumber: idx === 0 ? createdPin?.number : undefined,
        cropImageUrl: idx === 0 ? savedCropUrl : undefined,
        createdAt: now,
        updatedAt: now,
      };
      page.cards.push(card);
      createdCards.push(card);
    });

    const result = savePageData(deckId, page);
    res.status(201).json({ ...result, createdCards, pin: createdPin });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '保存问答卡片失败' });
  }
});

app.patch('/api/decks/:deckId/pages/:pageNumber/cards/:cardId', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const cardId = req.params.cardId;
    const page = getPageData(deckId, pageNumber);
    const idx = page.cards.findIndex((c) => c.id === cardId);
    if (idx < 0) {
      res.status(404).json({ error: '问答卡片不存在' });
      return;
    }

    const { question, answer } = req.body as { question?: string; answer?: string };
    if (typeof question === 'string' && question.trim()) {
      page.cards[idx].question = question.trim();
      // Keep linked pin label synced
      if (page.cards[idx].pinId) {
        const pin = page.pins.find((p) => p.id === page.cards[idx].pinId);
        if (pin) pin.label = page.cards[idx].question.slice(0, 40);
      }
    }
    if (typeof answer === 'string') {
      page.cards[idx].answer = answer;
    }
    page.cards[idx].updatedAt = new Date().toISOString();

    const result = savePageData(deckId, page);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '更新卡片失败' });
  }
});

app.delete('/api/decks/:deckId/pages/:pageNumber/cards/:cardId', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const cardId = req.params.cardId;
    const page = getPageData(deckId, pageNumber);
    const target = page.cards.find((c) => c.id === cardId);
    page.cards = page.cards.filter((c) => c.id !== cardId);
    if (target?.pinId) {
      page.pins = page.pins.filter((p) => p.id !== target.pinId);
    }
    const result = savePageData(deckId, page);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '删除卡片失败' });
  }
});

app.delete('/api/decks/:deckId/pages/:pageNumber/messages/:messageId', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const messageId = req.params.messageId;
    const page = getPageData(deckId, pageNumber);
    const target = page.messages.find((m) => m.id === messageId);
    page.messages = page.messages.filter((m) => m.id !== messageId);
    if (target?.pinId) {
      page.pins = page.pins.filter((p) => p.id !== target.pinId);
    }
    const result = savePageData(deckId, page);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '删除消息失败' });
  }
});

app.delete('/api/decks/:deckId/pages/:pageNumber/messages', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const page = getPageData(deckId, pageNumber);
    page.messages = [];
    page.pins = [];
    const result = savePageData(deckId, page);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '清空对话失败' });
  }
});

app.delete('/api/decks/:deckId/pages/:pageNumber/pins/:pinId', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const pinId = req.params.pinId;
    const page = getPageData(deckId, pageNumber);
    page.pins = page.pins.filter((p) => p.id !== pinId);
    page.messages = page.messages.map((m) =>
      m.pinId === pinId ? { ...m, pinId: undefined, pinNumber: undefined } : m
    );
    const result = savePageData(deckId, page);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '删除标注失败' });
  }
});

// ======================== AI Streaming Chat & Summarization ========================

app.post('/api/decks/:deckId/pages/:pageNumber/chat', async (req, res) => {
  const deckId = req.params.deckId;
  const pageNumber = parseInt(req.params.pageNumber, 10);
  const deck = getDeckMeta(deckId);
  if (!deck) {
    res.status(404).json({ error: '课件不存在' });
    return;
  }

  const body = req.body as ChatRequestPayload;
  const question = (body?.question || '').trim();
  if (!question) {
    res.status(400).json({ error: '请输入你想提问的内容' });
    return;
  }

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const config = loadConfig();
    const profile = resolveModelProfile(config, body.profileId);
    const page = getPageData(deckId, pageNumber);

    // Cache slide text if sent by frontend
    if (body.slideText?.trim() && !page.extractedText.trim()) {
      page.extractedText = body.slideText.trim();
    }

    // Gather neighbor texts if requested
    let prevText = body.neighborTexts?.prev || '';
    let nextText = body.neighborTexts?.next || '';
    if (body.includeNeighbors) {
      if (!prevText && pageNumber > 1) {
        const prevPage = getPageData(deckId, pageNumber - 1);
        prevText = [prevPage.extractedText, prevPage.speakerNotes].filter(Boolean).join('\n');
      }
      if (!nextText && pageNumber < deck.pageCount) {
        const nextPage = getPageData(deckId, pageNumber + 1);
        nextText = [nextPage.extractedText, nextPage.speakerNotes].filter(Boolean).join('\n');
      }
    }

    // Build OpenAI payload BEFORE appending current message to page.messages
    const { messages: openAIMessages, usedVision } = buildOpenAIMessages({
      config,
      profile,
      deck,
      page,
      question,
      slideImageDataUrl: body.slideImageDataUrl,
      cropImageDataUrl: body.cropImageDataUrl,
      slideText: body.slideText,
      includeNeighbors: body.includeNeighbors,
      prevText,
      nextText,
    });

    // Save cropped image & create pin if user selected a region
    let savedCropUrl: string | undefined;
    let createdPin: PinAnnotation | undefined;
    const userMessageId = `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

    if (body.cropImageDataUrl) {
      try {
        const saved = saveDataUrlAsset(deckId, `p${pageNumber}-pin`, body.cropImageDataUrl);
        savedCropUrl = saved.url;
      } catch (e) {
        console.warn('[chat] Failed to save crop asset:', e);
      }
    }

    if (body.regionRect) {
      const nextNum =
        page.pins.reduce((max, p) => Math.max(max, p.number), 0) + 1;
      createdPin = {
        id: `pin-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        number: nextNum,
        rect: body.regionRect,
        label: question.slice(0, 40),
        messageId: userMessageId,
        cropImageUrl: savedCropUrl,
        createdAt: new Date().toISOString(),
      };
      page.pins.push(createdPin);
    }

    const userMessage: ChatMessage = {
      id: userMessageId,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
      pinId: createdPin?.id,
      pinNumber: createdPin?.number,
      cropImageUrl: savedCropUrl,
      includeNeighbors: Boolean(body.includeNeighbors),
      usedVision,
    };

    // Persist user message immediately so it is never lost
    page.messages.push(userMessage);
    savePageData(deckId, page);

    const assistantMessageId = `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    sendEvent('meta', {
      userMessage,
      pin: createdPin,
      assistantMessageId,
      modelName: profile.name,
      usedVision,
    });

    const streamResult = await streamChatCompletion({
      profile,
      messages: openAIMessages,
      signal: abortController.signal,
      onDelta: (chunk) => {
        sendEvent('delta', chunk);
      },
    });

    const finalContent = streamResult.content.trim() || '（模型未返回文本内容）';
    const contentToStore = streamResult.reasoning.trim()
      ? `<details>\n<summary>深度思考过程</summary>\n\n${streamResult.reasoning.trim()}\n\n</details>\n\n${finalContent}`
      : finalContent;

    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: contentToStore,
      createdAt: new Date().toISOString(),
      pinId: createdPin?.id,
      pinNumber: createdPin?.number,
      modelName: profile.name,
      usedVision,
    };

    const latestPage = getPageData(deckId, pageNumber);
    latestPage.messages.push(assistantMessage);
    const { page: savedPage, summary } = savePageData(deckId, latestPage);

    sendEvent('done', {
      assistantMessage,
      page: savedPage,
      summary,
    });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      res.end();
      return;
    }
    const errorMsg = err instanceof Error ? err.message : 'AI 对话发生未知错误';
    sendEvent('error', { error: errorMsg });
    res.end();
  }
});

app.post('/api/decks/:deckId/pages/:pageNumber/archive-qa', (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    if (!getDeckMeta(deckId)) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }

    const body = (req.body || {}) as ArchiveQaPayload;
    const answer = (body.answer || '').trim();
    if (!answer) {
      res.status(400).json({ error: '请先粘贴或输入 AI 的回答内容' });
      return;
    }

    const page = getPageData(deckId, pageNumber);
    const now = new Date().toISOString();
    const userMessageId = `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const assistantMessageId = `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

    let savedCropUrl: string | undefined;
    let createdPin: PinAnnotation | undefined;

    if (body.cropImageDataUrl) {
      try {
        const saved = saveDataUrlAsset(deckId, `p${pageNumber}-pin`, body.cropImageDataUrl);
        savedCropUrl = saved.url;
      } catch (e) {
        console.warn('[archive-qa] Failed to save crop asset:', e);
      }
    }

    const defaultQuestion = body.regionRect
      ? `针对第 ${pageNumber} 页框选区域的提问`
      : `针对第 ${pageNumber} 页的提问`;
    const questionText = (body.question || '').trim() || defaultQuestion;

    if (body.regionRect) {
      const nextNum = page.pins.reduce((max, p) => Math.max(max, p.number), 0) + 1;
      createdPin = {
        id: `pin-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        number: nextNum,
        rect: body.regionRect,
        label: questionText.slice(0, 40),
        messageId: userMessageId,
        cropImageUrl: savedCropUrl,
        createdAt: now,
      };
      page.pins.push(createdPin);
    }

    const userMessage: ChatMessage = {
      id: userMessageId,
      role: 'user',
      content: questionText,
      createdAt: now,
      pinId: createdPin?.id,
      pinNumber: createdPin?.number,
      cropImageUrl: savedCropUrl,
      usedVision: true,
    };

    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: answer,
      createdAt: now,
      pinId: createdPin?.id,
      pinNumber: createdPin?.number,
      modelName: (body.sourceLabel || 'Gemini 网页版').trim(),
      usedVision: true,
    };

    page.messages.push(userMessage, assistantMessage);

    if (body.alsoAddToNote) {
      const block = `### Q: ${questionText.slice(0, 60)}\n\n${answer}`;
      page.note = page.note.trim() ? `${page.note.trim()}\n\n---\n\n${block}` : block;
    }

    const saved = savePageData(deckId, page);
    res.status(201).json({
      ...saved,
      pin: createdPin,
      userMessage,
      assistantMessage,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '归档问答失败',
    });
  }
});

app.post('/api/decks/:deckId/pages/:pageNumber/summarize', async (req, res) => {
  try {
    const deckId = req.params.deckId;
    const pageNumber = parseInt(req.params.pageNumber, 10);
    const deck = getDeckMeta(deckId);
    if (!deck) {
      res.status(404).json({ error: '课件不存在' });
      return;
    }

    const body = (req.body || {}) as SummarizeNotesPayload;
    const config = loadConfig();
    const profile = resolveModelProfile(config, body.profileId);
    const page = getPageData(deckId, pageNumber);

    const summaryText = await summarizeConversationToNote({
      profile,
      deckTitle: deck.title,
      pageNumber,
      slideText: [page.extractedText, page.speakerNotes].filter(Boolean).join('\n'),
      messages: page.messages,
    });

    if (body.mode === 'replace' || !page.note.trim()) {
      page.note = summaryText;
    } else {
      page.note = `${page.note.trim()}\n\n---\n\n### AI 对话要点提炼\n\n${summaryText}`;
    }

    const saved = savePageData(deckId, page);
    res.json({ ...saved, summaryText });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '提炼笔记失败',
    });
  }
});

// ======================== Static Frontend (Production) ========================

const distWebDir = path.join(projectRoot, 'dist', 'web');
if (fs.existsSync(distWebDir)) {
  app.use(express.static(distWebDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/pdfjs/')) {
      next();
      return;
    }
    res.sendFile(path.join(distWebDir, 'index.html'));
  });
}

const httpServer = app.listen(PORT, HOST, () => {
  console.log(`\n  StudyHelper 服务已启动: http://${HOST}:${PORT}`);
  console.log(`  本地数据目录: ${getDataDir()}\n`);
});

app.post('/api/shutdown', (_req, res) => {
  res.json({ ok: true, message: 'StudyHelper 后台服务正在关闭' });
  setTimeout(() => {
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500);
  }, 120);
});
