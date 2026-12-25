/**
 * Smart Clipboard Parser for Gemini / ChatGPT / DeepSeek / Kimi Web:
 *
 * When a user drag-selects "Question + AI Answer" on Gemini Web and presses Ctrl+C,
 * the browser puts BOTH `text/html` and `text/plain` on the clipboard:
 * - `text/plain` duplicates KaTeX mathml + katex-html across dozens of broken lines (`X\n(\nz\n)\n=`, `N N`).
 * - `text/html` preserves the exact original LaTeX source (`data-math` or `<annotation encoding="application/x-tex">`),
 *   clean tables/headings/bold/lists, AND exact DOM boundaries between User Query and Model Response!
 *
 * This module prefers `text/html` to recover 100% crisp Markdown + LaTeX, strips UI attachment noise
 * (like `image_ebf5fb.png` / `PNG`), and automatically splits pasted content into structured
 * `{ question, answer }[]` Q&A Note Cards.
 */

export interface ParsedQaPair {
  question: string;
  answer: string;
}

const IMAGE_CHIP_RE = /^(?:image_[a-z0-9_-]+\.(?:png|jpe?g|webp|gif)(?:\s*\+\s*\d+)?|PNG|JPG|JPEG|WEBP|PDF)$/i;
const GEMINI_NOISE_RE = /^(?:Gemini\s*是一款\s*AI\s*工具.*|Gemini can make mistakes.*|Show thinking|显示思路|复制代码|Copy code)$/i;

function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  return IMAGE_CHIP_RE.test(t) || GEMINI_NOISE_RE.test(t);
}

function cleanNoiseInline(text: string): string {
  return text
    .replace(/\s*\bimage_[a-z0-9_-]+\.(?:png|jpe?g|webp|gif)(?:\s*\+\s*\d+)?\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ');
}

function stripOuterMathDelimiters(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('$$') && s.endsWith('$$') && s.length > 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('$') && s.endsWith('$') && s.length > 2) {
    s = s.slice(1, -1).trim();
  } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length > 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length > 4) {
    s = s.slice(2, -2).trim();
  }
  return s;
}

function extractLatexFromMathElement(el: Element): { tex: string; display: boolean } | null {
  // 1. Gemini Web native `data-math` attribute (`<span class="math-inline" data-math="...">`, `<div class="math-block" data-math="...">`)
  const dataMath = el.getAttribute('data-math');
  if (dataMath && dataMath.trim()) {
    const cls = (el.getAttribute('class') || '').toLowerCase();
    const display =
      cls.includes('block') ||
      cls.includes('display') ||
      el.tagName === 'DIV' ||
      el.getAttribute('data-display') === 'block';
    return { tex: stripOuterMathDelimiters(dataMath), display };
  }

  // 2. KaTeX / MathML `<annotation encoding="application/x-tex">`
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const isKatex =
    cls.includes('katex') ||
    el.tagName.toLowerCase() === 'math' ||
    cls.includes('math-inline') ||
    cls.includes('math-block') ||
    cls.includes('mjx-container');

  if (isKatex) {
    const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation');
    const annText = ann?.textContent?.trim();
    if (annText) {
      const display =
        cls.includes('katex-display') ||
        cls.includes('math-block') ||
        el.getAttribute('display') === 'block' ||
        el.tagName === 'DIV' ||
        Boolean(el.querySelector('math[display="block"]'));
      return { tex: stripOuterMathDelimiters(annText), display };
    }
    const alt = el.getAttribute('alttext')?.trim();
    if (alt) {
      const display = el.getAttribute('display') === 'block' || cls.includes('display');
      return { tex: stripOuterMathDelimiters(alt), display };
    }
  }

  return null;
}

function shouldSkipElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (['script', 'style', 'noscript', 'svg', 'button', 'mat-icon', 'path'].includes(tag)) {
    return true;
  }
  const cls = (el.getAttribute('class') || '').toLowerCase();
  // Skip KaTeX visual duplicate layer when encountered directly
  if (cls.includes('katex-html') || cls.includes('sr-only') || cls.includes('visually-hidden')) {
    return true;
  }
  // Skip Gemini attachment chips / citation pills / feedback toolbars
  if (
    cls.includes('attachment') ||
    cls.includes('file-chip') ||
    cls.includes('response-footer') ||
    cls.includes('feedback') ||
    cls.includes('action-buttons') ||
    cls.includes('citation') ||
    cls.includes('source-chip') ||
    cls.includes('disclaimer')
  ) {
    return true;
  }
  const text = (el.textContent || '').trim();
  if (text && text.length < 40 && isNoiseLine(text)) {
    return true;
  }
  return false;
}

function convertTableToMarkdown(tableEl: Element): string {
  const rows: string[][] = [];
  const trList = Array.from(tableEl.querySelectorAll('tr'));
  for (const tr of trList) {
    const cells = Array.from(tr.children)
      .filter((c) => c.tagName === 'TH' || c.tagName === 'TD')
      .map((cell) =>
        domNodeToMarkdown(cell, true)
          .replace(/\n+/g, ' ')
          .replace(/(?<!\$)\$([^$\n]+)\$(?!\$)/g, (_m, expr: string) => {
            return `$${expr.replace(/(?<!\\)\|/g, '\\vert ')}$`;
          })
          .replace(/\|/g, '\\|')
          .trim()
      );
    if (cells.length > 0) rows.push(cells);
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const padRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };
  const header = padRow(rows[0]);
  const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = rows.slice(1).map(padRow);
  return `\n\n${[header, sep, ...body].join('\n')}\n\n`;
}

function domNodeToMarkdown(node: Node, inlineContext = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent || '';
    if (!raw.trim()) {
      return raw.includes('\n') ? ' ' : raw;
    }
    return cleanNoiseInline(raw.replace(/\u00a0/g, ' '));
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;

  // Check math BEFORE skipping (in case a math element has nested aria-hidden spans)
  const math = extractLatexFromMathElement(el);
  if (math) {
    if (math.display && !inlineContext) {
      return `\n\n$$\n${math.tex}\n$$\n\n`;
    }
    return `$${math.tex}$`;
  }

  if (shouldSkipElement(el)) return '';

  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '\n';
  if (tag === 'hr') return '\n\n---\n\n';

  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    const codeText = (codeEl?.textContent || el.textContent || '').replace(/\n+$/, '');
    const langMatch = (codeEl?.className || '').match(/language-([a-z0-9_-]+)/i);
    const lang = langMatch ? langMatch[1] : '';
    return `\n\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
  }

  if (tag === 'code') {
    const txt = (el.textContent || '').trim();
    return txt ? `\`${txt}\`` : '';
  }

  if (tag === 'table') {
    return convertTableToMarkdown(el);
  }

  const childrenMd = Array.from(el.childNodes)
    .map((c) => domNodeToMarkdown(c, inlineContext))
    .join('');

  if (tag === 'strong' || tag === 'b') {
    const inner = childrenMd.trim();
    return inner ? `**${inner}**` : '';
  }

  if (tag === 'em' || tag === 'i') {
    const inner = childrenMd.trim();
    return inner ? `*${inner}*` : '';
  }

  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
    const level = tag === 'h1' ? '##' : tag === 'h2' ? '###' : '####';
    const inner = childrenMd.replace(/\n+/g, ' ').trim();
    return inner ? `\n\n${level} ${inner}\n\n` : '';
  }

  if (tag === 'blockquote') {
    const inner = childrenMd.trim();
    if (!inner) return '';
    const quoted = inner
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n');
    return `\n\n${quoted}\n\n`;
  }

  if (tag === 'ul' || tag === 'ol') {
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
        const content = Array.from(li.childNodes)
          .map((c) => domNodeToMarkdown(c, false))
          .join('')
          .trim()
          .replace(/\n{3,}/g, '\n\n');
        return content ? `${prefix}${content}` : '';
      })
      .filter(Boolean);
    return items.length ? `\n\n${items.join('\n')}\n\n` : '';
  }

  if (tag === 'p') {
    const inner = childrenMd.trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }

  if (tag === 'div' || tag === 'section' || tag === 'article') {
    const inner = childrenMd.trim();
    if (!inner) return '';
    return `\n\n${inner}\n\n`;
  }

  return childrenMd;
}

function polishMarkdown(md: string): string {
  const lines = md
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !isNoiseLine(line));

  return lines
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Fallback cleaner for broken KaTeX plain text (when clipboard ONLY contains `text/plain`,
 * e.g., copied from Notepad or a browser that stripped `text/html`).
 */
export function cleanFallbackPlainText(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const cleaned: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (isNoiseLine(trimmed)) {
      i++;
      continue;
    }

    // Prevent standalone "=" or "-" line from turning the previous line into a giant Setext H1/H2!
    if (/^[=-]{1,2}$/.test(trimmed)) {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1].trim()) {
        cleaned[cleaned.length - 1] = `${cleaned[cleaned.length - 1].trimEnd()} ${trimmed}`;
      }
      i++;
      continue;
    }

    // Collapse vertical 1-2 char KaTeX plain-text fragments followed by a flattened copy
    if (trimmed.length > 0 && trimmed.length <= 4 && /^[a-zA-Z0-9()[\]{}|=+\-−·÷×∑∫∮∂∇πτωαβγλθ∞,….,<>≤≥]+$/.test(trimmed)) {
      let j = i;
      const frag: string[] = [];
      while (
        j < lines.length &&
        lines[j].trim().length <= 8 &&
        (lines[j].trim() === '' ||
          /^[a-zA-Z0-9()[\]{}|=+\-−·÷×∑∫∮∂∇πτωαβγλθ∞,….,<>≤≥/\s]+$/.test(lines[j].trim()))
      ) {
        if (lines[j].trim()) frag.push(lines[j].trim());
        j++;
      }
      // If a burst of >= 3 tiny vertical fragments occurred, collapse them cleanly onto one line
      if (frag.length >= 3) {
        const joined = frag.join('').replace(/\s+/g, ' ');
        // If the very next line already contains the flattened expression (KaTeX duplicate), skip the vertical burst!
        const nextLine = (lines[j] || '').trim();
        if (nextLine && nextLine.length >= Math.max(2, Math.floor(joined.length * 0.45))) {
          i = j;
          continue;
        }
        cleaned.push(joined);
        i = j;
        continue;
      }
    }

    cleaned.push(cleanNoiseInline(lines[i]));
    i++;
  }

  return cleaned
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Checks whether a standalone paragraph looks like a user's natural question
 * (as opposed to an AI Markdown heading `### ...` or bullet point).
 */
function looksLikeUserQuestionParagraph(para: string): boolean {
  const t = para.trim();
  if (!t || t.includes('\n')) return false;
  if (t.length < 3 || t.length > 110) return false;
  // Never treat Markdown headings, lists, blockquotes, tables, or math blocks as a user question divider
  if (/^(?:#{1,6}\s|[-*+]\s|\d+\.\s|>|\||\$\$|```)/.test(t)) return false;
  // Strong signal: ends with question mark ? or ？
  if (!/[?？]$/.test(t)) return false;
  // Avoid treating rhetorical mid-answer bold lines like "**怎么理解？**" as a brand new user turn
  if (/^\*\*.*\*\*$/.test(t)) return false;
  return true;
}

function deriveTitleFromAnswer(answer: string, pageNumber: number): string {
  const lines = answer
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const cleaned = line
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*+]\s*/, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/\$[^$]+\$/g, (m) => m.slice(1, -1))
      .trim();
    if (cleaned.length >= 4) {
      return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
    }
  }
  return `第 ${pageNumber} 页学习问答`;
}

/**
 * Splits a clean Markdown document into one or more { question, answer } Q&A cards.
 */
export function splitMarkdownIntoQaPairs(markdown: string, pageNumber: number): ParsedQaPair[] {
  const paragraphs = markdown
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const pairs: ParsedQaPair[] = [];
  let currentQuestion = '';
  let currentAnswerParts: string[] = [];

  for (let idx = 0; idx < paragraphs.length; idx++) {
    const para = paragraphs[idx];
    const hasNext = idx + 1 < paragraphs.length;

    if (looksLikeUserQuestionParagraph(para) && hasNext) {
      const accumulatedLen = currentAnswerParts.join('\n\n').length;
      // Start a new card if we haven't started yet OR we already accumulated a real answer (>= 80 chars)
      if (!currentQuestion && currentAnswerParts.length === 0) {
        currentQuestion = para;
        continue;
      }
      if (accumulatedLen >= 80) {
        pairs.push({
          question: currentQuestion || deriveTitleFromAnswer(currentAnswerParts.join('\n\n'), pageNumber),
          answer: currentAnswerParts.join('\n\n').trim(),
        });
        currentQuestion = para;
        currentAnswerParts = [];
        continue;
      }
    }

    currentAnswerParts.push(para);
  }

  const finalAnswer = currentAnswerParts.join('\n\n').trim();
  if (finalAnswer) {
    pairs.push({
      question: currentQuestion || deriveTitleFromAnswer(finalAnswer, pageNumber),
      answer: finalAnswer,
    });
  } else if (currentQuestion) {
    pairs.push({
      question: deriveTitleFromAnswer(currentQuestion, pageNumber),
      answer: currentQuestion,
    });
  }

  return pairs;
}

/**
 * Primary entry point: parses clipboard HTML (preferred!) + plain text fallback
 * into clean Q&A Note Cards with preserved LaTeX formulas.
 */
export function parseClipboardToQaPairs(args: {
  html?: string;
  plain?: string;
  pageNumber: number;
}): { pairs: ParsedQaPair[]; usedHtmlLatex: boolean } {
  const { html = '', plain = '', pageNumber } = args;

  const trimmedHtml = html.trim();
  const hasRichHtml =
    trimmedHtml.length > 0 &&
    (/data-math=|katex|<math\b|<table\b|<h[1-4]\b|user-query|model-response|message-content/i.test(
      trimmedHtml
    ));

  if (hasRichHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmedHtml, 'text/html');

    // 1. Check if Gemini / ChatGPT / DeepSeek explicit conversation turn nodes exist in HTML!
    const querySelectors = 'user-query, .user-query-container, .query-text, [data-message-author-role="user"]';
    const responseSelectors = 'model-response, response-container, message-content, [data-message-author-role="assistant"]';
    const turnNodes = Array.from(doc.body.querySelectorAll(`${querySelectors}, ${responseSelectors}`));

    // Keep only top-level turn nodes (avoid nested matches like `.query-text` inside `user-query`)
    const topTurns = turnNodes.filter(
      (node) => !turnNodes.some((other) => other !== node && other.contains(node))
    );

    if (topTurns.length >= 2) {
      const pairs: ParsedQaPair[] = [];
      let pendingQ = '';

      for (const node of topTurns) {
        const isQuery = node.matches(querySelectors);
        const md = polishMarkdown(domNodeToMarkdown(node));
        if (!md) continue;

        if (isQuery) {
          pendingQ = md.replace(/\n+/g, ' ').trim();
        } else {
          pairs.push({
            question: pendingQ || deriveTitleFromAnswer(md, pageNumber),
            answer: md,
          });
          pendingQ = '';
        }
      }

      if (pairs.length > 0) {
        return { pairs, usedHtmlLatex: true };
      }
    }

    // 2. General HTML -> clean Markdown + exact LaTeX conversion
    const markdown = polishMarkdown(domNodeToMarkdown(doc.body));
    if (markdown) {
      return {
        pairs: splitMarkdownIntoQaPairs(markdown, pageNumber),
        usedHtmlLatex: true,
      };
    }
  }

  // 3. Plain-text path (e.g. Gemini's built-in "Copy" button which outputs clean Markdown + LaTeX,
  //    or fallback plain text)
  const trimmedPlain = plain.trim();
  if (!trimmedPlain) {
    return { pairs: [], usedHtmlLatex: false };
  }

  // If plain text already contains LaTeX ($...$ or $$...$$), only strip noise lines without touching math
  const alreadyHasLatex = /(\$\$|(?<!\$)\$[^$\n]+\$(?!\$)|\\\(|\\\[)/.test(trimmedPlain);
  const cleanMd = alreadyHasLatex
    ? polishMarkdown(trimmedPlain)
    : cleanFallbackPlainText(trimmedPlain);

  return {
    pairs: splitMarkdownIntoQaPairs(cleanMd, pageNumber),
    usedHtmlLatex: false,
  };
}

/**
 * Reads BOTH `text/html` and `text/plain` from the OS clipboard using Chrome's Async Clipboard API,
 * falling back to `readText()` if `clipboard.read()` is unavailable.
 */
export async function readRichClipboard(): Promise<{ html: string; plain: string }> {
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      let html = '';
      let plain = '';
      for (const item of items) {
        if (!html && item.types.includes('text/html')) {
          const blob = await item.getType('text/html');
          html = await blob.text();
        }
        if (!plain && item.types.includes('text/plain')) {
          const blob = await item.getType('text/plain');
          plain = await blob.text();
        }
      }
      if (html || plain) return { html, plain };
    } catch {
      // Fall through to readText()
    }
  }

  if (navigator.clipboard?.readText) {
    const plain = await navigator.clipboard.readText();
    return { html: '', plain };
  }

  throw new Error('CLIPBOARD_UNSUPPORTED');
}
