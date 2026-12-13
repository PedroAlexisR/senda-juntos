import { getBookById, OFFLINE_FALLBACK_CHAPTERS } from '../data/bibleBooks';
import type { BibleVerse, TranslationCode } from '../types';
import {
  getCachedChapter,
  getCachedChapterKeysForTranslation,
  makeChapterCacheKey,
  putCachedChapter,
} from './offlineBibleStore';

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
  chapter: number,
  signal?: AbortSignal
): Promise<BibleVerse[]> {
  const key = `${translation}_${bookId}_${chapter}`;
  if (memoryCache.has(key)) {
    return memoryCache.get(key)!;
  }

  // 1. IndexedDB offline library cache
  const idbCached = await getCachedChapter(translation, bookId, chapter);
  if (idbCached) {
    memoryCache.set(key, idbCached);
    return idbCached;
  }

  // 2. Legacy localStorage cache fallback
  try {
    const cachedRaw = localStorage.getItem(STORAGE_PREFIX + key);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as BibleVerse[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryCache.set(key, parsed);
        void putCachedChapter(translation, bookId, chapter, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage parse/quota errors
  }

  // 3. Primary source: Bolls.life Spanish translations (RV1960, LBLA, NTV, PDT)
  try {
    const res = await fetch(`https://bolls.life/get-text/${translation}/${bookId}/${chapter}/`, {
      signal,
    });
    if (res.ok) {
      const data = (await res.json()) as Array<{ verse: number; text: string }>;
      if (Array.isArray(data) && data.length > 0) {
        const verses: BibleVerse[] = data.map((item) => ({
          verse: Number(item.verse),
          text: cleanVerseText(item.text || ''),
        }));
        memoryCache.set(key, verses);
        void putCachedChapter(translation, bookId, chapter, verses);
        try {
          localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(verses));
        } catch {
          // Ignore storage quota overflow
        }
        return verses;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall through to secondary API
  }

  // 4. Secondary source: GetBible API (Reina Valera 1909 fallback)
  try {
    const res = await fetch(`https://api.getbible.net/v2/valera/${bookId}/${chapter}.json`, {
      signal,
    });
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
        void putCachedChapter(translation, bookId, chapter, verses);
        return verses;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall through to bundled offline fallback
  }

  const fallback = OFFLINE_FALLBACK_CHAPTERS[`${bookId}-${chapter}`];
  if (fallback) {
    return fallback;
  }

  throw new Error('No se pudo cargar el capítulo en este momento. Verifica tu conexión a internet.');
}

export interface OfflineDownloadProgress {
  completed: number;
  total: number;
  failed: number;
  currentBookName: string;
  currentChapter: number;
}

export async function downloadOfflineChapters(
  translation: TranslationCode,
  targets: Array<{ bookId: number; chapter: number }>,
  onProgress?: (progress: OfflineDownloadProgress) => void,
  signal?: AbortSignal
): Promise<OfflineDownloadProgress> {
  const existingKeys = await getCachedChapterKeysForTranslation(translation);
  const pending = targets.filter(
    (t) => !existingKeys.has(makeChapterCacheKey(translation, t.bookId, t.chapter))
  );

  const total = targets.length;
  let completed = total - pending.length;
  let failed = 0;

  onProgress?.({
    completed,
    total,
    failed,
    currentBookName: pending[0] ? getBookById(pending[0].bookId).name : '',
    currentChapter: pending[0]?.chapter ?? 0,
  });

  if (pending.length === 0) {
    return { completed, total, failed, currentBookName: '', currentChapter: 0 };
  }

  const CONCURRENCY = 3;
  let cursor = 0;

  async function worker() {
    while (cursor < pending.length) {
      if (signal?.aborted) break;
      const idx = cursor++;
      const target = pending[idx];
      if (!target) break;
      const book = getBookById(target.bookId);

      try {
        await fetchChapter(translation, target.bookId, target.chapter, signal);
        completed += 1;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          break;
        }
        failed += 1;
      }

      onProgress?.({
        completed,
        total,
        failed,
        currentBookName: book.name,
        currentChapter: target.chapter,
      });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, pending.length) }, () => worker())
  );

  return {
    completed,
    total,
    failed,
    currentBookName: '',
    currentChapter: 0,
  };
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
