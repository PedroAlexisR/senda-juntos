import { getBookById, OFFLINE_FALLBACK_CHAPTERS } from '../data/bibleBooks';
import type { BibleVerse, TranslationCode } from '../types';

const memoryCache = new Map<string, BibleVerse[]>();
const STORAGE_PREFIX = 'senda_bible_v1_';

function cleanVerseText(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/•\s*/g, '')
    .replace(/^['"]|['"]$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchChapter(
  translation: TranslationCode,
  bookId: number,
  chapter: number
): Promise<BibleVerse[]> {
  const key = `${translation}_${bookId}_${chapter}`;
  if (memoryCache.has(key)) {
    return memoryCache.get(key)!;
  }

  try {
    const cachedRaw = localStorage.getItem(STORAGE_PREFIX + key);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as BibleVerse[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage parse/quota errors
  }

  // Primary source: Bolls.life Spanish translations (RV1960, LBLA)
  try {
    const res = await fetch(`https://bolls.life/get-text/${translation}/${bookId}/${chapter}/`);
    if (res.ok) {
      const data = (await res.json()) as Array<{ verse: number; text: string }>;
      if (Array.isArray(data) && data.length > 0) {
        const verses: BibleVerse[] = data.map((item) => ({
          verse: Number(item.verse),
          text: cleanVerseText(item.text || ''),
        }));
        memoryCache.set(key, verses);
        try {
          localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(verses));
        } catch {
          // Ignore storage quota overflow
        }
        return verses;
      }
    }
  } catch {
    // Fall through to secondary API
  }

  // Secondary source: GetBible API (Reina Valera 1909)
  try {
    const res = await fetch(`https://api.getbible.net/v2/valera/${bookId}/${chapter}.json`);
    if (res.ok) {
      const data = (await res.json()) as {
        verses?: Array<{ verse: number; text: string }>;
      };
      if (Array.isArray(data.verses) && data.verses.length > 0) {
        const verses: BibleVerse[] = data.verses.map((v) => ({
          verse: Number(v.verse),
          text: cleanVerseText(v.text || ''),
        }));
        memoryCache.set(key, verses);
        return verses;
      }
    }
  } catch {
    // Fall through to offline fallback
  }

  const fallback = OFFLINE_FALLBACK_CHAPTERS[`${bookId}-${chapter}`];
  if (fallback) {
    return fallback;
  }

  throw new Error('No se pudo cargar el capítulo en este momento. Verifica tu conexión a internet.');
}

export interface BibleSearchHit {
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
}

export async function searchBibleVerses(
  translation: TranslationCode,
  queryText: string
): Promise<BibleSearchHit[]> {
  const trimmed = queryText.trim();
  if (trimmed.length < 3) return [];

  const res = await fetch(
    `https://bolls.life/v2/find/${translation}?search=${encodeURIComponent(trimmed)}&limit=25`
  );
  if (!res.ok) {
    throw new Error('No se pudo realizar la búsqueda bíblica.');
  }
  const json = (await res.json()) as {
    results?: Array<{ book: number; chapter: number; verse: number; text: string }>;
  };
  const items = Array.isArray(json.results) ? json.results : [];
  return items.slice(0, 25).map((item) => ({
    bookId: item.book,
    bookName: getBookById(item.book).name,
    chapter: item.chapter,
    verse: item.verse,
    text: cleanVerseText(item.text || ''),
  }));
}
