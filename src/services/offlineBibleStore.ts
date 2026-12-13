import type { BibleVerse, TranslationCode } from '../types';

const DB_NAME = 'senda_bible_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'chapters';

interface CachedChapterRecord {
  key: string;
  translation: TranslationCode;
  bookId: number;
  chapter: number;
  verses: BibleVerse[];
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('translation', 'translation', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export function makeChapterCacheKey(
  translation: TranslationCode,
  bookId: number,
  chapter: number
): string {
  return `${translation}_${bookId}_${chapter}`;
}

export async function getCachedChapter(
  translation: TranslationCode,
  bookId: number,
  chapter: number
): Promise<BibleVerse[] | null> {
  const db = await openOfflineDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(makeChapterCacheKey(translation, bookId, chapter));
      req.onsuccess = () => {
        const rec = req.result as CachedChapterRecord | undefined;
        if (rec && Array.isArray(rec.verses) && rec.verses.length > 0) {
          resolve(rec.verses);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putCachedChapter(
  translation: TranslationCode,
  bookId: number,
  chapter: number,
  verses: BibleVerse[]
): Promise<void> {
  if (!Array.isArray(verses) || verses.length === 0) return;
  const db = await openOfflineDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedChapterRecord = {
        key: makeChapterCacheKey(translation, bookId, chapter),
        translation,
        bookId,
        chapter,
        verses,
        cachedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOfflineCoverage(
  translation: TranslationCode
): Promise<Record<number, number>> {
  const db = await openOfflineDb();
  if (!db) return {};

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index('translation');
      const req = idx.getAll(translation);
      req.onsuccess = () => {
        const records = (req.result as CachedChapterRecord[]) || [];
        const byBook = new Map<number, Set<number>>();
        for (const rec of records) {
          if (!byBook.has(rec.bookId)) {
            byBook.set(rec.bookId, new Set<number>());
          }
          byBook.get(rec.bookId)!.add(rec.chapter);
        }
        const coverage: Record<number, number> = {};
        byBook.forEach((chapters, bookId) => {
          coverage[bookId] = chapters.size;
        });
        resolve(coverage);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function getCachedChapterKeysForTranslation(
  translation: TranslationCode
): Promise<Set<string>> {
  const db = await openOfflineDb();
  if (!db) return new Set();

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index('translation');
      const req = idx.getAllKeys(translation);
      req.onsuccess = () => {
        const keys = (req.result as string[]) || [];
        resolve(new Set(keys));
      };
      req.onerror = () => resolve(new Set());
    } catch {
      resolve(new Set());
    }
  });
}

export async function clearTranslationCache(translation: TranslationCode): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index('translation');
      const req = idx.getAllKeys(translation);
      req.onsuccess = () => {
        const keys = (req.result as string[]) || [];
        for (const key of keys) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
