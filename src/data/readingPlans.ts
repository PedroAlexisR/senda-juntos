import { BIBLE_BOOKS, getBookById } from './bibleBooks';

export interface ReadingPlanPreset {
  id: string;
  title: string;
  description: string;
  totalDays: number;
  dailyTarget: number;
  bookIds: number[];
}

export interface PlanChapterRef {
  bookId: number;
  bookName: string;
  shortName: string;
  chapter: number;
}

export const READING_PLAN_PRESETS: ReadingPlanPreset[] = [
  {
    id: 'gospels-30',
    title: 'Evangelios en 30 días',
    description: 'Recorre la vida y enseñanzas de Jesús en Mateo, Marcos, Lucas y Juan.',
    totalDays: 30,
    dailyTarget: 3,
    bookIds: [40, 41, 42, 43],
  },
  {
    id: 'psalms-proverbs-31',
    title: 'Salmos y Proverbios (31 días)',
    description: 'Oración, adoración y sabiduría práctica para cada día del mes.',
    totalDays: 31,
    dailyTarget: 6,
    bookIds: [19, 20],
  },
  {
    id: 'paul-21',
    title: 'Cartas de Pablo en 21 días',
    description: 'De Romanos a Filemón: fe, gracia y vida en comunidad.',
    totalDays: 21,
    dailyTarget: 4,
    bookIds: [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57],
  },
  {
    id: 'nt-90',
    title: 'Nuevo Testamento en 90 días',
    description: 'Todo el Nuevo Testamento en un trimestre leyendo ~3 capítulos diarios.',
    totalDays: 90,
    dailyTarget: 3,
    bookIds: BIBLE_BOOKS.filter((b) => b.testament === 'NT').map((b) => b.bookId),
  },
];

export function getPresetById(presetId: string): ReadingPlanPreset {
  return READING_PLAN_PRESETS.find((p) => p.id === presetId) ?? READING_PLAN_PRESETS[0];
}

function expandPresetChapters(preset: ReadingPlanPreset): PlanChapterRef[] {
  if (preset.id === 'psalms-proverbs-31') {
    const out: PlanChapterRef[] = [];
    const psalms = getBookById(19);
    const proverbs = getBookById(20);
    for (let day = 1; day <= 31; day++) {
      const startPsalm = (day - 1) * 5 + 1;
      const endPsalm = Math.min(150, day * 5);
      for (let p = startPsalm; p <= endPsalm; p++) {
        out.push({
          bookId: 19,
          bookName: psalms.name,
          shortName: psalms.shortName,
          chapter: p,
        });
      }
      if (day <= 31) {
        out.push({
          bookId: 20,
          bookName: proverbs.name,
          shortName: proverbs.shortName,
          chapter: day,
        });
      }
    }
    return out;
  }

  const out: PlanChapterRef[] = [];
  for (const bookId of preset.bookIds) {
    const book = getBookById(bookId);
    for (let c = 1; c <= book.chapters; c++) {
      out.push({
        bookId: book.bookId,
        bookName: book.name,
        shortName: book.shortName,
        chapter: c,
      });
    }
  }
  return out;
}

export function getPlanDayReadings(presetId: string, dayNumber: number): PlanChapterRef[] {
  const preset = getPresetById(presetId);
  const clampedDay = Math.max(1, Math.min(preset.totalDays, dayNumber));

  if (preset.id === 'psalms-proverbs-31') {
    const psalms = getBookById(19);
    const proverbs = getBookById(20);
    const out: PlanChapterRef[] = [];
    const startPsalm = (clampedDay - 1) * 5 + 1;
    const endPsalm = Math.min(150, clampedDay * 5);
    for (let p = startPsalm; p <= endPsalm; p++) {
      out.push({ bookId: 19, bookName: psalms.name, shortName: psalms.shortName, chapter: p });
    }
    out.push({
      bookId: 20,
      bookName: proverbs.name,
      shortName: proverbs.shortName,
      chapter: clampedDay,
    });
    return out;
  }

  const allChapters = expandPresetChapters(preset);
  const startIdx = Math.floor(((clampedDay - 1) * allChapters.length) / preset.totalDays);
  const endIdx = Math.floor((clampedDay * allChapters.length) / preset.totalDays);
  return allChapters.slice(startIdx, Math.max(startIdx + 1, endIdx));
}

export function formatPlanReadingsLabel(readings: PlanChapterRef[]): string {
  if (readings.length === 0) return '';
  const groups: Array<{ name: string; start: number; end: number }> = [];
  for (const r of readings) {
    const last = groups[groups.length - 1];
    if (last && last.name === r.bookName && last.end + 1 === r.chapter) {
      last.end = r.chapter;
    } else {
      groups.push({ name: r.bookName, start: r.chapter, end: r.chapter });
    }
  }
  return groups
    .map((g) => (g.start === g.end ? `${g.name} ${g.start}` : `${g.name} ${g.start}–${g.end}`))
    .join(' · ');
}

export function getPlanCurrentDayIndex(startDateStr: string, totalDays: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDateStr);
  if (!match) return 1;
  const start = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((today.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.max(1, Math.min(totalDays, diffDays));
}
