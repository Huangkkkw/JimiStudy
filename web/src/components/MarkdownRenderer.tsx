import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { ChevronDown, ChevronRight, Brain } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

/**
 * Normalizes LaTeX & Markdown copied from Gemini / ChatGPT / DeepSeek Web so KaTeX & CommonMark
 * render equations and Chinese bold phrases cleanly:
 * - Converts \(...\) and \[...\] into $...$ and block $$...$$
 * - Promotes single-line $$...$$ into multiline block math so remark-math renders centered display equations
 * - Trims accidental spaces inside $ \cmd $
 * - Fixes CommonMark CJK punctuation flanking edge cases for **bold** (e.g. 是**“偶对称”**)
 */
export function normalizeMarkdownForDisplay(text: string): string {
  // Preserve fenced code blocks untouched
  const segments = text.split(/(```[\s\S]*?```)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;

      let out = seg;
      // \[ ... \] -> multiline display math
      out = out.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `\n$$\n${inner.trim()}\n$$\n`);
      // \( ... \) -> inline math
      out = out.replace(/\\\((.+?)\\\)/g, (_m, inner) => `$${inner.trim()}$`);

      // Single-line $$...$$ (very common from Gemini Web "Copy") -> multiline display math block
      out = out.replace(
        /\$\$([^\n$]+?)\$\$/g,
        (_m, inner) => `\n\n$$\n${inner.trim()}\n$$\n\n`
      );

      // Trim spaces inside inline LaTeX commands like `$ \sin $`
      out = out.replace(
        /(?<!\$)\$\s+([^\n$]*\\[^\n$]*?)\s+\$(?!\$)/g,
        (_m, inner) => `$${inner.trim()}$`
      );

      // Fix CommonMark CJK bold flanking edge case: CJK char + ** + opening punctuation/quote
      // e.g. 是**“偶对称”** or 是**（第一类）** -> add a thin space outside or ensure valid flanking
      out = out.replace(
        /([\u4e00-\u9fff])\*\*([“‘（(「『"'])/g,
        '$1 **$2'
      );
      out = out.replace(
        /([”’）)」』"'])\*\*([\u4e00-\u9fff])/g,
        '$1** $2'
      );

      // Inside GFM Markdown table rows, raw `|` inside `$...$` (like $|z|>r$ or $P(A|B)$)
      // splits the table column before remark-math parses it. Replace single `|` with `\vert`!
      out = out
        .split('\n')
        .map((line) => {
          if (!/^\s*\|/.test(line) || !line.includes('$')) return line;
          return line.replace(/(?<!\$)\$([^$\n]+)\$(?!\$)/g, (_m, expr: string) => {
            const safeExpr = expr.replace(/(?<!\\)\|/g, '\\vert ');
            return `$${safeExpr}$`;
          });
        })
        .join('\n');

      return out;
    })
    .join('');
}

function extractReasoningBlock(raw: string): { reasoning: string | null; body: string } {
  const match = raw.match(
    /^<details>\s*<summary>深度思考过程<\/summary>\s*([\s\S]*?)\s*<\/details>\s*([\s\S]*)$/
  );
  if (match) {
    return { reasoning: match[1].trim(), body: match[2].trim() };
  }
  return { reasoning: null, body: raw };
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className = '' }) => {
  const [showReasoning, setShowReasoning] = useState(false);
  const { reasoning, body } = extractReasoningBlock(content);
  const normalizedBody = normalizeMarkdownForDisplay(body);

  return (
    <div className={`study-markdown text-stone-800 dark:text-slate-200 ${className}`}>
      {reasoning && (
        <div className="mb-3 rounded-lg border border-stone-200 bg-stone-50/90 dark:border-slate-700/80 dark:bg-slate-800/50">
          <button
            type="button"
            onClick={() => setShowReasoning((v) => !v)}
            className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-xs font-medium text-stone-500 hover:text-stone-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <Brain className="h-3.5 w-3.5 text-indigo-500" />
            <span>深度思考过程</span>
            {showReasoning ? (
              <ChevronDown className="ml-auto h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="ml-auto h-3.5 w-3.5" />
            )}
          </button>
          {showReasoning && (
            <div className="border-t border-stone-200 px-3 py-2 text-xs leading-relaxed text-stone-600 dark:border-slate-700/70 dark:text-slate-300 whitespace-pre-wrap">
              {reasoning}
            </div>
          )}
        </div>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
      >
        {normalizedBody}
      </ReactMarkdown>
    </div>
  );
};
