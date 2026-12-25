import type { CourseColor } from '@shared/types';

export const COURSE_COLORS: Array<{
  value: CourseColor;
  label: string;
  dot: string;
  badge: string;
}> = [
  {
    value: 'indigo',
    label: '靛蓝',
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  },
  {
    value: 'emerald',
    label: '青翠',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  {
    value: 'amber',
    label: '琥珀',
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  {
    value: 'rose',
    label: '玫红',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
  {
    value: 'sky',
    label: '天蓝',
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  {
    value: 'violet',
    label: '紫罗兰',
    dot: 'bg-violet-500',
    badge: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  },
];

export function getCourseColorStyle(color?: CourseColor | 'stone') {
  const found = COURSE_COLORS.find((c) => c.value === color);
  if (found) return found;
  return {
    value: 'indigo' as CourseColor,
    label: '默认',
    dot: 'bg-stone-400',
    badge: 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}
