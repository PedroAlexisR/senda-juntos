import {
  Check,
  CloudOff,
  Download,
  HardDrive,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BIBLE_BOOKS, TOTAL_BIBLE_CHAPTERS } from '../data/bibleBooks';
import {
  downloadOfflineChapters,
  type OfflineDownloadProgress,
} from '../services/bibleApi';
import {
  clearTranslationCache,
  getOfflineCoverage,
} from '../services/offlineBibleStore';
import { BIBLE_TRANSLATIONS, type TranslationCode } from '../types';

interface OfflineDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTranslation: TranslationCode;
  onCoverageUpdated: () => void;
}

export function OfflineDownloadModal({
  isOpen,
  onClose,
  activeTranslation,
  onCoverageUpdated,
}: OfflineDownloadModalProps) {
  const [selectedTranslation, setSelectedTranslation] =
    useState<TranslationCode>(activeTranslation);
  const [coverage, setCoverage] = useState<Record<number, number>>({});
  const [loadingCoverage, setLoadingCoverage] = useState(false);
  const [testament, setTestament] = useState<'ALL' | 'AT' | 'NT'>('ALL');
  const [filterText, setFilterText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const [downloadingLabel, setDownloadingLabel] = useState('');
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedTranslation(activeTranslation);
      setConfirmClear(false);
      setStatusMessage('');
    }
  }, [isOpen, activeTranslation]);

  const refreshCoverage = useCallback(async (tr: TranslationCode) => {
    setLoadingCoverage(true);
    try {
      const map = await getOfflineCoverage(tr);
      setCoverage(map);
    } finally {
      setLoadingCoverage(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void refreshCoverage(selectedTranslation);
  }, [isOpen, selectedTranslation, refreshCoverage]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const totalCached = useMemo(
    () => Object.values(coverage).reduce((sum, n) => sum + n, 0),
    [coverage]
  );

  const filteredBooks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return BIBLE_BOOKS.filter((b) => {
      if (testament !== 'ALL' && b.testament !== testament) return false;
      if (q && !b.name.toLowerCase().includes(q) && !b.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [testament, filterText]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isDownloading = Boolean(downloadingLabel);
  const shortLabel =
    BIBLE_TRANSLATIONS.find((t) => t.code === selectedTranslation)?.shortLabel ??
    selectedTranslation;

  const runDownload = async (
    label: string,
    targets: Array<{ bookId: number; chapter: number }>
  ) => {
    if (isDownloading) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloadingLabel(label);
    setStatusMessage('');
    setConfirmClear(false);

    try {
      const result = await downloadOfflineChapters(
        selectedTranslation,
        targets,
        (prog) => setProgress(prog),
        controller.signal
      );
      await refreshCoverage(selectedTranslation);
      onCoverageUpdated();
      if (controller.signal.aborted) {
        setStatusMessage('Descarga pausada. Los capítulos completados quedaron guardados.');
      } else if (result.failed > 0) {
        setStatusMessage(
          `Se guardaron ${result.completed} de ${result.total} capítulos (${result.failed} no pudieron descargarse).`
        );
      } else {
        setStatusMessage(`¡Listo! ${label} disponible sin conexión.`);
      }
    } finally {
      setDownloadingLabel('');
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleDownloadBook = (bookId: number) => {
    const book = BIBLE_BOOKS.find((b) => b.bookId === bookId);
    if (!book) return;
    const targets = Array.from({ length: book.chapters }, (_, i) => ({
      bookId: book.bookId,
      chapter: i + 1,
    }));
    void runDownload(book.name, targets);
  };

  const handleDownloadGospels = () => {
    const targets: Array<{ bookId: number; chapter: number }> = [];
    for (const b of BIBLE_BOOKS.filter((item) => item.bookId >= 40 && item.bookId <= 43)) {
      for (let c = 1; c <= b.chapters; c++) {
        targets.push({ bookId: b.bookId, chapter: c });
      }
    }
    void runDownload('Evangelios', targets);
  };

  const handleDownloadNT = () => {
    const targets: Array<{ bookId: number; chapter: number }> = [];
    for (const b of BIBLE_BOOKS.filter((item) => item.testament === 'NT')) {
      for (let c = 1; c <= b.chapters; c++) {
        targets.push({ bookId: b.bookId, chapter: c });
      }
    }
    void runDownload('Nuevo Testamento', targets);
  };

  const handleDownloadWholeBible = () => {
    const targets: Array<{ bookId: number; chapter: number }> = [];
    for (const b of BIBLE_BOOKS) {
      for (let c = 1; c <= b.chapters; c++) {
        targets.push({ bookId: b.bookId, chapter: c });
      }
    }
    void runDownload('Biblia completa', targets);
  };

  const handleClearCache = async () => {
    await clearTranslationCache(selectedTranslation);
    await refreshCoverage(selectedTranslation);
    onCoverageUpdated();
    setConfirmClear(false);
    setStatusMessage(`Se liberó la memoria sin conexión de ${shortLabel}.`);
  };

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : Math.round((totalCached / TOTAL_BIBLE_CHAPTERS) * 100);

  return createPortal(
    <div
      className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Descarga bíblica sin internet"
      onClick={() => {
        if (!isDownloading) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] rounded-2xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#191613] text-[#1C1917] dark:text-[#EAE5DC] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E5DFD3] dark:border-[#2E2924] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1E3A8A]/10 dark:bg-[#93C5FD]/15 text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-semibold leading-tight truncate">
                Lectura sin internet
              </h2>
              <p className="text-xs text-[#6B655E] dark:text-[#A8A095] truncate">
                Guarda libros completos en este dispositivo para leer sin conexión
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDownloading}
            onClick={onClose}
            aria-label="Cerrar descargas"
            className="p-2 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 border-b border-[#E5DFD3] dark:border-[#2E2924] space-y-4 shrink-0">
          {/* Translation selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {BIBLE_TRANSLATIONS.map((tr) => {
                const active = selectedTranslation === tr.code;
                return (
                  <button
                    key={tr.code}
                    type="button"
                    disabled={isDownloading}
                    onClick={() => {
                      setSelectedTranslation(tr.code);
                      setConfirmClear(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                        : 'bg-white dark:bg-[#141210] border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                    }`}
                  >
                    {tr.shortLabel}
                  </button>
                );
              })}
            </div>

            {totalCached > 0 && !isDownloading && (
              confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleClearCache()}
                    className="px-2.5 py-1 rounded-lg bg-[#9F1239] text-white text-xs font-medium cursor-pointer"
                  >
                    Confirmar borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1 rounded-lg text-xs text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpiar {shortLabel}
                </button>
              )
            )}
          </div>

          {/* Storage / Download progress */}
          <div className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#1C1917] dark:text-[#EAE5DC]">
                {isDownloading
                  ? `Descargando ${downloadingLabel}...`
                  : `${shortLabel} guardada sin conexión`}
              </span>
              <span className="tabular-nums font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                {isDownloading && progress
                  ? `${progress.completed}/${progress.total} cap.`
                  : loadingCoverage
                    ? 'Calculando...'
                    : `${totalCached}/${TOTAL_BIBLE_CHAPTERS} cap.`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#F3EFE6] dark:bg-[#24201C] overflow-hidden">
              <div
                className="h-full bg-[#1E3A8A] dark:bg-[#60A5FA] transition-all duration-300"
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
            {isDownloading && progress && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                <span className="truncate">
                  {progress.currentBookName
                    ? `Leyendo ${progress.currentBookName} ${progress.currentChapter}...`
                    : 'Preparando descarga...'}
                </span>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="text-[#9F1239] dark:text-[#FDA4AF] font-medium hover:underline shrink-0 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
            {statusMessage && !isDownloading && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                {statusMessage}
              </p>
            )}
          </div>

          {/* Quick Packs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadGospels}
              className="px-3 py-2 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
              <span>Evangelios (89)</span>
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadNT}
              className="px-3 py-2 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
              <span>Nuevo Test. (260)</span>
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadWholeBible}
              className="px-3 py-2 rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Biblia completa (1189)</span>
            </button>
          </div>
        </div>

        {/* Per-Book List */}
        <div className="px-5 py-3 border-b border-[#E5DFD3] dark:border-[#2E2924] flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#6B655E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Buscar libro para descargar..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3EFE6] dark:bg-[#24201C]">
            {(['ALL', 'AT', 'NT'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTestament(t)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  testament === t
                    ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                    : 'text-[#6B655E] dark:text-[#A8A095]'
                }`}
              >
                {t === 'ALL' ? 'Todos' : t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5DFD3]/70 dark:divide-[#2E2924]/70 px-5">
          {filteredBooks.map((book) => {
            const cached = coverage[book.bookId] ?? 0;
            const complete = cached >= book.chapters;
            return (
              <div
                key={book.bookId}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{book.name}</p>
                  <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                    {cached > 0
                      ? `${cached} de ${book.chapters} capítulos guardados`
                      : `${book.chapters} capítulos · solo en línea`}
                  </p>
                </div>

                {complete ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 shrink-0">
                    <Check className="w-3.5 h-3.5" />
                    Disponible
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => handleDownloadBook(book.bookId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] text-xs font-medium cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    {cached > 0 ? (
                      <CloudOff className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    )}
                    <span>{cached > 0 ? 'Completar' : 'Descargar'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
