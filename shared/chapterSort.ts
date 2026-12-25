const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

/**
 * Parses Chinese numerals from 0 to 999 (e.g., 一->1, 十->10, 十一->11, 二十三->23, 一百零二->102).
 */
export function parseChineseNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);

  let total = 0;
  let current = 0;
  let seenValid = false;

  for (const ch of s) {
    if (ch in CN_DIGITS) {
      current = CN_DIGITS[ch];
      seenValid = true;
    } else if (ch === '十') {
      total += (current === 0 ? 1 : current) * 10;
      current = 0;
      seenValid = true;
    } else if (ch === '百') {
      total += (current === 0 ? 1 : current) * 100;
      current = 0;
      seenValid = true;
    } else {
      return null;
    }
  }

  return seenValid ? total + current : null;
}

/**
 * Extracts a numeric chapter rank from common Chinese & English courseware filenames/titles:
 * - 通信概论第一章 / 第十章 / 第12讲 / 第3节 -> 1, 10, 12, 3
 * - Chapter_01_wq / Ch08 / Lec 3 / Unit 2 -> 1, 8, 3, 2
 * - 01_绪论 / 02-信号 -> 1, 2
 * - 绪论 / 前言 / 导论 -> 0
 * - 复习 / 总复习 / 期末 -> 9998 (unless explicitly numbered)
 */
export function extractChapterNumber(title: string): number | null {
  const clean = title.replace(/\.(?:pdf|pptx|ppt)$/i, '').trim();

  // 1. 第[中文/阿拉伯数字][章节讲课篇回单元部分]
  const cnChapterMatch = clean.match(
    /第\s*([零〇一二两三四五六七八九十百\d]+)\s*(?:章|节|讲|课|篇|回|单元|部分|周)?/
  );
  if (cnChapterMatch) {
    const n = parseChineseNumber(cnChapterMatch[1]);
    if (n !== null) return n;
  }

  // 2. English Chapter / Ch / Lecture / Lec / Unit / Lesson / Part / Week
  const enChapterMatch = clean.match(
    /(?:chapter|chap|ch|lecture|lec|unit|lesson|part|week|section|sec)[\s._\-]*(\d+)/i
  );
  if (enChapterMatch) {
    return parseInt(enChapterMatch[1], 10);
  }

  // 3. Leading Arabic or Chinese number: "01_信号", "3. 傅里叶", "一、绪论"
  const leadingArabic = clean.match(/^(\d{1,3})[\s._\-、:：]/);
  if (leadingArabic) {
    return parseInt(leadingArabic[1], 10);
  }
  const leadingCn = clean.match(/^([一二三四五六七八九十]{1,3})[\s._\-、:：]/);
  if (leadingCn) {
    const n = parseChineseNumber(leadingCn[1]);
    if (n !== null) return n;
  }

  // 4. Special intro / review titles when unnumbered
  if (/^(?:绪论|导论|引言|前言|课程介绍|概述|目录|intro)/i.test(clean)) {
    return 0;
  }
  if (/(?:总复习|期末复习|复习总结|考前|习题汇总)/.test(clean)) {
    return 9998;
  }

  // 5. Fallback: any standalone number in the name
  const anyNum = clean.match(/(\d+)/);
  if (anyNum) {
    return parseInt(anyNum[1], 10);
  }

  return null;
}

export function compareChapterTitles(titleA: string, titleB: string): number {
  const numA = extractChapterNumber(titleA);
  const numB = extractChapterNumber(titleB);

  if (numA !== null && numB !== null && numA !== numB) {
    return numA - numB;
  }
  if (numA !== null && numB === null) return -1;
  if (numA === null && numB !== null) return 1;

  return titleA.localeCompare(titleB, 'zh-CN', { numeric: true });
}
