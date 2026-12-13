import { ArrowRight, BookOpen, Check, CheckCheck, Download, HardDrive, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BIBLE_BOOKS } from '../data/bibleBooks';
import { searchBibleVerses, type BibleSearchHit } from '../services/bibleApi';
import { BIBLE_TRANSLATIONS, type BibleBook, type TranslationCode } from '../types';

interface BookNavigatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBookId: number;
  currentChapter: number;
  translation: TranslationCode;
  myProgressMap: Record<number, number[]>;
  partnerProgressMap: Record<number, number[]>;
  offlineCoverage: Record<number, number>;
  partnerName?: string;
  onSelectChapter: (bookId: number, chapter: number, verse?: number) => void;
  onToggleBookRead: (bookId: number) => Promise<void> | void;
  onDownloadBookOffline: (bookId: number) => Promise<void> | void;
  onOpenOfflineManager: () => void;
}

export function BookNavigatorModal({
  isOpen,
  onClose,
  currentBookId,
  currentChapter,
  translation,
  myProgressMap,
  partnerProgressMap,
  offlineCoverage,
  partnerName,
  onSelectChapter,
  onToggleBookRead,
  onDownloadBookOffline,
  onOpenOfflineManager,
}: BookNavigatorModalProps) {
  const [togglingBook, setTogglingBook] = useState(false);
  const [downloadingBookId, setDownloadingBookId] = useState<number | null>(null);
  const [tab, setTab] = useState<'books' | 'search'>('books');
  const [testament, setTestament] = useState<'ALL' | 'AT' | 'NT'>('ALL');
  const [bookFilter, setBookFilter] = useState('');
  const [selectedBook, setSelectedBook] = useState<BibleBook>(
    () => BIBLE_BOOKS.find((b) => b.bookId === currentBookId) ?? BIBLE_BOOKS[0]
  );

  useEffect(() => {
    if (isOpen) {
      const found = BIBLE_BOOKS.find((b) => b.bookId === currentBookId);
      if (found) setSelectedBook(found);
    }
  }, [isOpen, currentBookId]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BibleSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase();
    return BIBLE_BOOKS.filter((b) => {
      if (testament !== 'ALL' && b.testament !== testament) return false;
      if (q && !b.name.toLowerCase().includes(q) && !b.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [testament, bookFilter]);

  if (!isOpen) return null;

  const handleBibleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 3) {
      setSearchError('Escribe al menos 3 letras para buscar en toda la Biblia.');
      return;
    }
    setSearchError('');
    setSearching(true);
    try {
      const hits = await searchBibleVerses(translation, searchQuery);
      setSearchResults(hits);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Error al buscar.');
    } finally {
      setSearching(false);
    }
  };

  const myChapters = myProgressMap[selectedBook.bookId] ?? [];
  const partnerChapters = partnerProgressMap[selectedBook.bookId] ?? [];
  const selectedBookOfflineCount = offlineCoverage[selectedBook.bookId] ?? 0;
  const selectedBookIsOffline = selectedBookOfflineCount >= selectedBook.chapters;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Navegar libros y buscar en la Biblia"
    >
      <div className="bg-[#FBF9F5] dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] rounded-xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD3] dark:border-[#2E2924] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#29241F] rounded-lg min-w-0">
            <button
              type="button"
              onClick={() => setTab('books')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'books'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                  : 'text-[#6B655E] dark:text-[#A8A095]'
              }`}
            >
              Libros y capítulos
            </button>
            <button
              type="button"
              onClick={() => setTab('search')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'search'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                  : 'text-[#6B655E] dark:text-[#A8A095]'
              }`}
            >
              Buscar palabra en la Biblia
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOfflineManager();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
              Sin internet
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar navegador bíblico"
              className="p-2 rounded-lg text-[#6B655E] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {tab === 'books' ? (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0">
            <div className="md:col-span-6 border-b md:border-b-0 md:border-r border-[#E5DFD3] dark:border-[#2E2924] flex flex-col min-h-0">
              <div className="p-4 border-b border-[#E5DFD3] dark:border-[#2E2924] space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6B655E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bookFilter}
                    onChange={(e) => setBookFilter(e.target.value)}
                    placeholder="Filtrar libro (ej. Salmos, Romanos)..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#29241F] rounded-lg">
                  {(['ALL', 'AT', 'NT'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTestament(t)}
                      className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        testament === t
                          ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                          : 'text-[#6B655E] dark:text-[#A8A095]'
                      }`}
                    >
                      {t === 'ALL' ? 'Todos (66)' : t === 'AT' ? 'Antiguo Test.' : 'Nuevo Test.'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#E5DFD3]/60 dark:divide-[#2E2924]/60">
                {filteredBooks.map((book) => {
                  const mine = (myProgressMap[book.bookId] ?? []).length;
                  const theirs = (partnerProgressMap[book.bookId] ?? []).length;
                  const offlineCount = offlineCoverage[book.bookId] ?? 0;
                  const active = selectedBook.bookId === book.bookId;
                  return (
                    <button
                      key={book.bookId}
                      type="button"
                      onClick={() => setSelectedBook(book)}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1E3A8A]/8 dark:bg-[#93C5FD]/10'
                          : 'hover:bg-[#F3EFE6]/60 dark:hover:bg-[#29241F]/60'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-medium text-[#1C1917] dark:text-[#EAE5DC] flex items-center gap-1.5">
                          <span>{book.name}</span>
                          {offlineCount >= book.chapters && (
                            <HardDrive
                              className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-label="Disponible sin conexión"
                            />
                          )}
                        </p>
                        <p className="text-xs text-[#6B655E] dark:text-[#A8A095]">
                          {book.category} · {book.chapters} cap.
                        </p>
                      </div>
                      <div className="text-right text-xs tabular-nums text-[#6B655E] dark:text-[#A8A095]">
                        {mine > 0 && (
                          <span className="text-[#1E3A8A] dark:text-[#93C5FD] font-medium">
                            Tú {mine}/{book.chapters}
                          </span>
                        )}
                        {mine > 0 && theirs > 0 && <span className="mx-1">·</span>}
                        {theirs > 0 && (
                          <span className="text-[#9F1239] dark:text-[#FDA4AF] font-medium">
                            {partnerName?.split(' ')[0] || 'Pareja'} {theirs}/{book.chapters}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-6 p-5 overflow-y-auto">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E5DFD3] dark:border-[#2E2924]">
                <div>
                  <h3 className="font-display text-2xl font-semibold">{selectedBook.name}</h3>
                  <p className="text-xs text-[#6B655E] dark:text-[#A8A095] mt-0.5">
                    Elige un capítulo · <span className="text-[#1E3A8A] dark:text-[#93C5FD]">Azul: leído por ti</span>
                    {partnerName ? (
                      <>
                        {' '}
                        · <span className="text-[#9F1239] dark:text-[#FDA4AF]">Carmín: leído por {partnerName.split(' ')[0]}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingBookId === selectedBook.bookId || selectedBookIsOffline}
                    onClick={() => {
                      setDownloadingBookId(selectedBook.bookId);
                      Promise.resolve(onDownloadBookOffline(selectedBook.bookId)).finally(() =>
                        setDownloadingBookId(null)
                      );
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-65 ${
                      selectedBookIsOffline
                        ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                    }`}
                  >
                    {selectedBookIsOffline ? (
                      <>
                        <HardDrive className="w-3.5 h-3.5" />
                        Sin internet listo
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        {downloadingBookId === selectedBook.bookId
                          ? 'Descargando...'
                          : selectedBookOfflineCount > 0
                            ? `Descargar (${selectedBookOfflineCount}/${selectedBook.chapters})`
                            : 'Guardar sin internet'}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={togglingBook}
                    onClick={() => {
                      setTogglingBook(true);
                      Promise.resolve(onToggleBookRead(selectedBook.bookId)).finally(() =>
                        setTogglingBook(false)
                      );
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                      myChapters.length >= selectedBook.chapters
                        ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                        : 'border-[#1E3A8A]/35 bg-[#1E3A8A]/8 text-[#1E3A8A] dark:text-[#93C5FD] dark:border-[#93C5FD]/35 hover:bg-[#1E3A8A]/15'
                    }`}
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {myChapters.length >= selectedBook.chapters
                      ? 'Libro leído (desmarcar)'
                      : 'Marcar todo el libro'}
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-5 sm:grid-cols-6 gap-2">
                {Array.from({ length: selectedBook.chapters }, (_, i) => i + 1).map((ch) => {
                  const isCurrent =
                    selectedBook.bookId === currentBookId && ch === currentChapter;
                  const readByMe = myChapters.includes(ch);
                  const readByPartner = partnerChapters.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        onSelectChapter(selectedBook.bookId, ch, 1);
                        onClose();
                      }}
                      className={`relative h-11 rounded-lg border text-sm font-medium tabular-nums transition-colors cursor-pointer flex flex-col items-center justify-center ${
                        isCurrent
                          ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                          : readByMe
                            ? 'bg-[#1E3A8A]/10 text-[#1E3A8A] dark:text-[#93C5FD] border-[#1E3A8A]/30 hover:bg-[#1E3A8A]/15'
                            : 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                      }`}
                    >
                      <span>{ch}</span>
                      {(readByMe || readByPartner) && (
                        <span className="flex items-center gap-1 mt-0.5">
                          {readByMe && (
                            <Check className={`w-2.5 h-2.5 ${isCurrent ? 'text-white' : 'text-[#1E3A8A] dark:text-[#93C5FD]'}`} />
                          )}
                          {readByPartner && (
                            <span
                              aria-label="Leído por tu pareja"
                              className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF]"
                            />
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col p-6 min-h-0">
            <form onSubmit={(e) => void handleBibleSearch(e)} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Busca palabras o frases (ej. pastor, amor, paciencia)..."
                className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/40"
              />
              <button
                type="submit"
                disabled={searching}
                className="px-5 py-2.5 text-sm font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {searching ? 'Buscando...' : 'Buscar'}
              </button>
            </form>

            {searchError && (
              <p className="mt-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">{searchError}</p>
            )}

            <div className="mt-5 flex-1 overflow-y-auto divide-y divide-[#E5DFD3] dark:divide-[#2E2924]">
              {searchResults.length === 0 && !searching ? (
                <div className="py-12 text-center text-sm text-[#6B655E] dark:text-[#A8A095]">
                  <BookOpen className="w-6 h-6 mx-auto mb-2 opacity-60" />
                  Escribe una palabra clave para encontrar versículos en{' '}
                  {BIBLE_TRANSLATIONS.find((t) => t.code === translation)?.shortLabel ?? translation}.
                </div>
              ) : (
                searchResults.map((hit, idx) => (
                  <button
                    key={`${hit.bookId}-${hit.chapter}-${hit.verse}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectChapter(hit.bookId, hit.chapter, hit.verse);
                      onClose();
                    }}
                    className="w-full py-3.5 px-2 text-left hover:bg-[#F3EFE6]/70 dark:hover:bg-[#29241F]/60 transition-colors flex items-start justify-between gap-4 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                        {hit.bookName} {hit.chapter}:{hit.verse}
                      </p>
                      <p className="mt-1 font-serif text-sm text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                        {hit.text}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#6B655E] shrink-0 mt-1" />
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
