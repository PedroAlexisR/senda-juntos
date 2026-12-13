import {
  BellRing,
  Bookmark,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Highlighter,
  Link2,
  MessageCircle,
  MessageSquarePlus,
  Send,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { getBookById } from '../data/bibleBooks';
import {
  createDebate,
  deleteAnnotation,
  saveAnnotation,
  sendChatMessage,
  sendVerseAlert,
  updateBookmark,
} from '../services/coupleStore';
import {
  BIBLE_TRANSLATIONS,
  type Annotation,
  type BibleVerse,
  type Debate,
  type HighlightColor,
  type Space,
  type SpaceMember,
  type TranslationCode,
  type TypingContext,
  type VerseAlert,
} from '../types';

interface BibleReaderProps {
  space: Space;
  me: SpaceMember;
  partner: SpaceMember | null;
  bookId: number;
  chapter: number;
  focusVerse: number | null;
  verses: BibleVerse[];
  loadingVerses: boolean;
  versesError: string;
  compareTranslation: TranslationCode | '';
  compareVerses: BibleVerse[];
  loadingCompare: boolean;
  onChangeCompareTranslation: (t: TranslationCode | '') => void;
  syncFollowActive: boolean;
  onToggleSyncFollow: () => void;
  dailySummarySlot?: ReactNode;
  dailySummaryOpen?: boolean;
  onToggleDailySummary?: () => void;
  isChapterRead: boolean;
  fontScale: 'sm' | 'md' | 'lg';
  onFontScaleChange: (scale: 'sm' | 'md' | 'lg') => void;
  annotations: Annotation[];
  debates: Debate[];
  latestSentAlert: VerseAlert | null;
  partnerTyping: TypingContext;
  onTypingActivity: (ctx: TypingContext) => void;
  onNavigate: (bookId: number, chapter: number, verse?: number) => void;
  onVerseFocus: (verse: number) => void;
  onToggleChapterRead: () => void;
  onOpenBookNavigator: () => void;
  onOpenDebateInSidebar: (debateId: string) => void;
  onOpenChatSidebar: () => void;
}

type VerseToolMode = 'annotate' | 'debate' | 'alert' | null;

const HIGHLIGHT_CLASSES: Record<HighlightColor, string> = {
  amber: 'bg-amber-200/45 dark:bg-amber-400/15',
  emerald: 'bg-emerald-200/40 dark:bg-emerald-400/15',
  sky: 'bg-sky-200/45 dark:bg-sky-400/15',
  rose: 'bg-rose-200/45 dark:bg-rose-400/15',
};

const COLOR_DOTS: Array<{ id: HighlightColor; label: string; swatch: string }> = [
  { id: 'amber', label: 'Ámbar', swatch: 'bg-amber-400' },
  { id: 'emerald', label: 'Oliva', swatch: 'bg-emerald-500' },
  { id: 'sky', label: 'Cielo', swatch: 'bg-sky-500' },
  { id: 'rose', label: 'Rosa', swatch: 'bg-rose-500' },
];

export function BibleReader({
  space,
  me,
  partner,
  bookId,
  chapter,
  focusVerse,
  verses,
  loadingVerses,
  versesError,
  compareTranslation,
  compareVerses,
  loadingCompare,
  onChangeCompareTranslation,
  syncFollowActive,
  onToggleSyncFollow,
  dailySummarySlot,
  dailySummaryOpen,
  onToggleDailySummary,
  isChapterRead,
  fontScale,
  onFontScaleChange,
  annotations,
  debates,
  latestSentAlert,
  partnerTyping,
  onTypingActivity,
  onNavigate,
  onVerseFocus,
  onToggleChapterRead,
  onOpenBookNavigator,
  onOpenDebateInSidebar,
  onOpenChatSidebar,
}: BibleReaderProps) {
  const book = getBookById(bookId);
  const activeTranslationShort =
    BIBLE_TRANSLATIONS.find((t) => t.code === me.translation)?.shortLabel ?? 'RV60';
  const compareTranslationShort =
    BIBLE_TRANSLATIONS.find((t) => t.code === compareTranslation)?.shortLabel ?? '';
  const [selectedVerse, setSelectedVerse] = useState<number | null>(focusVerse);
  const [toolMode, setToolMode] = useState<VerseToolMode>(null);
  const [compareBarOpen, setCompareBarOpen] = useState(false);

  const [noteDraft, setNoteDraft] = useState('');
  const [colorDraft, setColorDraft] = useState<HighlightColor>('amber');
  const [editingAnnId, setEditingAnnId] = useState<string | undefined>(undefined);

  const [debateTopic, setDebateTopic] = useState('');
  const [alertNote, setAlertNote] = useState('¡Mira este versículo importante!');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [dismissedSentAlertId, setDismissedSentAlertId] = useState<string | null>(null);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const compareVerseMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const cv of compareVerses) {
      map.set(cv.verse, cv.text);
    }
    return map;
  }, [compareVerses]);

  useEffect(() => {
    if (focusVerse && verses.length > 0) {
      setSelectedVerse(focusVerse);
      const el = verseRefs.current[focusVerse];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [focusVerse, bookId, chapter, verses.length]);

  useEffect(() => {
    if (!feedbackToast) return;
    const timer = window.setTimeout(() => setFeedbackToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [feedbackToast]);

  const chapterAnnotations = annotations.filter(
    (a) => a.bookId === bookId && a.chapter === chapter
  );
  const chapterDebates = debates.filter((d) => d.bookId === bookId && d.chapter === chapter);

  const partnerIsInThisChapter =
    partner && partner.currentBookId === bookId && partner.currentChapter === chapter;

  const isPartnerRecentlyActive = partner?.lastActiveAt
    ? Date.now() - partner.lastActiveAt.toMillis() < 120_000 && partner.isOnline
    : false;

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?unirse=${encodeURIComponent(space.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2400);
    } catch {
      setFeedbackToast(`Comparte este código: ${space.inviteCode}`);
    }
  };

  const handlePrevChapter = () => {
    if (chapter > 1) {
      onNavigate(bookId, chapter - 1, 1);
    } else if (bookId > 1) {
      const prevBook = getBookById(bookId - 1);
      onNavigate(prevBook.bookId, prevBook.chapters, 1);
    }
  };

  const handleNextChapter = () => {
    if (chapter < book.chapters) {
      onNavigate(bookId, chapter + 1, 1);
    } else if (bookId < 66) {
      onNavigate(bookId + 1, 1, 1);
    }
  };

  const openAnnotationTool = (v: BibleVerse) => {
    const existingMine = chapterAnnotations.find(
      (a) => a.verse === v.verse && a.authorId === me.uid
    );
    setEditingAnnId(existingMine?.id);
    setNoteDraft(existingMine?.note ?? '');
    setColorDraft(existingMine?.highlightColor ?? 'amber');
    setToolMode('annotate');
  };

  const handleSaveAnnotation = async (v: BibleVerse) => {
    setActionBusy(true);
    try {
      await saveAnnotation({
        spaceId: space.id,
        authorId: me.uid,
        authorName: me.displayName,
        bookId,
        chapter,
        verse: v.verse,
        verseText: v.text,
        note: noteDraft,
        highlightColor: colorDraft,
        existingId: editingAnnId,
      });
      setToolMode(null);
      onTypingActivity('');
      setFeedbackToast('Anotación guardada para ambos');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetBookmark = async (verseNum: number) => {
    setActionBusy(true);
    try {
      await updateBookmark(space.id, me.uid, bookId, chapter, verseNum);
      setFeedbackToast(`Marcador guardado en ${book.name} ${chapter}:${verseNum}`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateDebate = async (v: BibleVerse) => {
    if (!debateTopic.trim()) return;
    setActionBusy(true);
    try {
      const id = await createDebate({
        spaceId: space.id,
        creatorId: me.uid,
        creatorName: me.displayName,
        bookId,
        chapter,
        verse: v.verse,
        verseText: v.text,
        topic: debateTopic,
      });
      setDebateTopic('');
      setToolMode(null);
      onTypingActivity('');
      setFeedbackToast('Debate abierto sobre el versículo');
      onOpenDebateInSidebar(id);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendAlert = async (v: BibleVerse) => {
    setActionBusy(true);
    try {
      await sendVerseAlert({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        bookId,
        chapter,
        verse: v.verse,
        verseText: v.text,
        note: alertNote,
      });
      setToolMode(null);
      setFeedbackToast('Aviso enviado a tu pareja');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuoteInChat = async (v: BibleVerse) => {
    setActionBusy(true);
    try {
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'verse_ref',
        text: v.text,
        refBookId: bookId,
        refChapter: chapter,
        refVerse: v.verse,
      });
      setFeedbackToast('Versículo compartido en el chat');
      onOpenChatSidebar();
    } finally {
      setActionBusy(false);
    }
  };

  const proseSizeClass =
    fontScale === 'sm'
      ? 'text-[16px] leading-[1.75]'
      : fontScale === 'lg'
        ? 'text-[20px] leading-[1.85]'
        : 'text-[18px] leading-[1.8]';

  return (
    <div className="flex-1 min-w-0 flex flex-col min-h-0">
      {/* Partner Live Presence & Bookmark Strip */}
      <div className="border-b border-[#E5DFD3] dark:border-[#2E2924] bg-[#F3EFE6]/60 dark:bg-[#1B1815] px-4 sm:px-8 py-3">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {partner ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <div className="flex items-center gap-2">
                {partner.photoURL ? (
                  <img
                    src={partner.photoURL}
                    alt={partner.displayName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-[#E5DFD3] dark:border-[#2E2924]"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[#9F1239] text-white text-[11px] font-semibold flex items-center justify-center">
                    {partner.displayName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                  {partner.displayName}
                </span>
                <span aria-hidden="true" className="text-[#6B655E]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#6B655E] dark:text-[#A8A095]">
                  {isPartnerRecentlyActive && (
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-600"
                      title="Conectado en tiempo real"
                    />
                  )}
                  {isPartnerRecentlyActive ? 'Leyendo ahora en' : 'Última lectura en'}{' '}
                  <strong className="font-medium text-[#9F1239] dark:text-[#FDA4AF] tabular-nums">
                    {partner.currentBookName} {partner.currentChapter}:{partner.currentVerse}
                  </strong>
                </span>
              </div>

              <span className="text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                Se quedó en{' '}
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      partner.bookmarkBookId,
                      partner.bookmarkChapter,
                      partner.bookmarkVerse
                    )
                  }
                  className="underline decoration-[#E5DFD3] hover:decoration-[#9F1239] text-[#1C1917] dark:text-[#EAE5DC] cursor-pointer"
                >
                  {partner.bookmarkBookName} {partner.bookmarkChapter}:{partner.bookmarkVerse}
                </button>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-[#6B655E] dark:text-[#A8A095]">
                Esperando a tu pareja · Código de invitación:{' '}
                <strong className="font-mono text-[#1C1917] dark:text-[#EAE5DC] tracking-wider">
                  {space.inviteCode}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer"
              >
                {copiedInvite ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedInvite ? 'Enlace copiado' : 'Copiar invitación'}
              </button>
            </div>
          )}

          {partner && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {partnerTyping && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF] animate-ping" />
                  {partnerTyping === 'chat'
                    ? 'Escribiendo en el chat...'
                    : partnerTyping === 'debate'
                      ? 'Escribiendo en debate...'
                      : 'Escribiendo una nota...'}
                </span>
              )}
              <button
                type="button"
                onClick={onToggleSyncFollow}
                aria-pressed={syncFollowActive}
                title={
                  syncFollowActive
                    ? 'Dejar de seguir capítulos en vivo'
                    : 'Seguir automáticamente los capítulos que lea tu pareja'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  syncFollowActive
                    ? 'bg-[#9F1239] text-white shadow-xs'
                    : 'border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                {syncFollowActive ? 'Siguiendo en vivo' : 'Leer juntos'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigate(partner.currentBookId, partner.currentChapter, partner.currentVerse)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#9F1239]/10 text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Ir con {partner.displayName.split(' ')[0]}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sent Verse Alert Live Delivery Status */}
      {latestSentAlert && latestSentAlert.id !== dismissedSentAlertId && (
        <div className="border-b border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] px-4 sm:px-8 py-2">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {latestSentAlert.acknowledged ? (
                <CheckCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <BellRing className="w-4 h-4 text-[#9F1239] dark:text-[#FDA4AF] shrink-0" />
              )}
              <p className="truncate text-[#1C1917] dark:text-[#EAE5DC]">
                {latestSentAlert.acknowledged ? (
                  <>
                    <strong className="font-semibold">
                      {partner?.displayName.split(' ')[0] || 'Tu pareja'}
                    </strong>{' '}
                    ya vio tu aviso de{' '}
                    <span className="font-semibold tabular-nums">
                      {latestSentAlert.bookName} {latestSentAlert.chapter}:{latestSentAlert.verse}
                    </span>
                  </>
                ) : (
                  <>
                    Aviso de{' '}
                    <span className="font-semibold tabular-nums">
                      {latestSentAlert.bookName} {latestSentAlert.chapter}:{latestSentAlert.verse}
                    </span>{' '}
                    ·{' '}
                    <span className="text-[#6B655E] dark:text-[#A8A095]">
                      {isPartnerRecentlyActive
                        ? 'Entregado en pantalla, esperando que lo abra'
                        : 'Enviado, lo verá cuando entre'}
                    </span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedSentAlertId(latestSentAlert.id)}
              aria-label="Ocultar estado del aviso"
              className="p-1 rounded text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Reading Sheet */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 sm:py-8">
        <article className="max-w-2xl mx-auto">
          {dailySummarySlot}

          {/* Chapter Editorial Header */}
          <header className="pb-6 border-b border-[#E5DFD3] dark:border-[#2E2924]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs uppercase tracking-[0.16em] text-[#6B655E] dark:text-[#A8A095]">
                <span>{book.testament === 'AT' ? 'Antiguo Testamento' : 'Nuevo Testamento'}</span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span>{book.category}</span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span>
                  {activeTranslationShort}
                  {compareTranslationShort ? ` / ${compareTranslationShort}` : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onToggleDailySummary && (
                  <button
                    type="button"
                    onClick={onToggleDailySummary}
                    aria-pressed={dailySummaryOpen}
                    title="Resumen de nuestro día"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dailySummaryOpen
                        ? 'border-[#1E3A8A] bg-[#1E3A8A]/10 text-[#1E3A8A] dark:border-[#93C5FD]/60 dark:text-[#93C5FD]'
                        : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span className="hidden sm:inline">Nuestro día</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCompareBarOpen((v) => !v)}
                  aria-pressed={Boolean(compareTranslation)}
                  title="Comparar versículos con otra traducción"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    compareTranslation || compareBarOpen
                      ? 'border-[#1E3A8A] bg-[#1E3A8A]/10 text-[#1E3A8A] dark:border-[#93C5FD]/60 dark:text-[#93C5FD]'
                      : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>{compareTranslationShort ? `vs ${compareTranslationShort}` : 'Comparar'}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenBookNavigator}
                  aria-label="Elegir libro, capítulo o buscar en la Biblia"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>
                    {book.shortName} {chapter}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </button>

                <div className="flex items-center border border-[#E5DFD3] dark:border-[#2E2924] rounded-lg overflow-hidden bg-white dark:bg-[#1E1B18]">
                  <button
                    type="button"
                    onClick={() =>
                      onFontScaleChange(fontScale === 'lg' ? 'md' : 'sm')
                    }
                    className="px-2.5 py-1.5 text-xs font-medium hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                    title="Reducir letra"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onFontScaleChange(fontScale === 'sm' ? 'md' : 'lg')
                    }
                    className="px-2.5 py-1.5 text-xs font-medium border-l border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                    title="Aumentar letra"
                  >
                    A+
                  </button>
                </div>
              </div>
            </div>

            {compareBarOpen && (
              <div className="mt-3 p-2.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6B655E] dark:text-[#A8A095]">
                  Comparar debajo de cada versículo:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCompareTranslation('');
                      setCompareBarOpen(false);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      compareTranslation === ''
                        ? 'bg-[#1C1917] text-white dark:bg-[#EAE5DC] dark:text-[#141210]'
                        : 'text-[#6B655E] dark:text-[#A8A095] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                    }`}
                  >
                    Ninguna
                  </button>
                  {BIBLE_TRANSLATIONS.filter((t) => t.code !== me.translation).map((t) => (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => {
                        onChangeCompareTranslation(t.code);
                        setCompareBarOpen(false);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        compareTranslation === t.code
                          ? 'bg-[#1E3A8A] text-white'
                          : 'border border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                      }`}
                    >
                      {t.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
              <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-balance">
                {book.name} <span className="tabular-nums font-normal">{chapter}</span>
              </h1>

              <button
                type="button"
                onClick={() =>
                  onNavigate(me.bookmarkBookId, me.bookmarkChapter, me.bookmarkVerse)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors whitespace-nowrap cursor-pointer"
                title="Volver a donde guardaste tu marcador"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                Mi marcador ({getBookById(me.bookmarkBookId).shortName} {me.bookmarkChapter}:
                {me.bookmarkVerse})
              </button>
            </div>

            {partnerIsInThisChapter && (
              <p className="mt-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
                {partner.displayName} también está en este capítulo (versículo{' '}
                <span className="tabular-nums font-semibold">{partner.currentVerse}</span>).
              </p>
            )}
          </header>

          {feedbackToast && (
            <div
              role="status"
              className="mt-4 px-4 py-2.5 rounded-lg bg-[#1C1917] dark:bg-[#EAE5DC] text-white dark:text-[#141210] text-xs font-medium flex items-center justify-between"
            >
              <span>{feedbackToast}</span>
              <Check className="w-3.5 h-3.5" />
            </div>
          )}

          {/* Bible Verses */}
          <div className="mt-8 space-y-2">
            {loadingVerses ? (
              <div className="space-y-4 py-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="h-5 rounded bg-[#E5DFD3]/60 dark:bg-[#2E2924]/60 animate-pulse"
                    style={{ width: `${80 + ((i * 7) % 20)}%` }}
                  />
                ))}
              </div>
            ) : versesError ? (
              <div className="p-6 rounded-xl border border-[#9F1239]/30 bg-[#9F1239]/5 text-sm">
                <p className="text-[#9F1239] dark:text-[#FDA4AF] font-medium">{versesError}</p>
                <button
                  type="button"
                  onClick={() => onNavigate(bookId, chapter, 1)}
                  className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white cursor-pointer"
                >
                  Reintentar carga
                </button>
              </div>
            ) : (
              verses.map((v, idx) => {
                const verseAnnotations = chapterAnnotations.filter((a) => a.verse === v.verse);
                const verseDebates = chapterDebates.filter((d) => d.verse === v.verse);
                const isSelected = selectedVerse === v.verse;
                const isMyBookmark =
                  me.bookmarkBookId === bookId &&
                  me.bookmarkChapter === chapter &&
                  me.bookmarkVerse === v.verse;
                const isPartnerReadingHere =
                  partner &&
                  partner.currentBookId === bookId &&
                  partner.currentChapter === chapter &&
                  partner.currentVerse === v.verse;
                const isPartnerBookmark =
                  partner &&
                  partner.bookmarkBookId === bookId &&
                  partner.bookmarkChapter === chapter &&
                  partner.bookmarkVerse === v.verse;

                const primaryHighlight = verseAnnotations[0]?.highlightColor;
                const highlightBg = primaryHighlight ? HIGHLIGHT_CLASSES[primaryHighlight] : '';

                return (
                  <div
                    key={v.verse}
                    ref={(el) => {
                      verseRefs.current[v.verse] = el;
                    }}
                    className={`rounded-lg px-3 py-2 -mx-3 transition-colors ${
                      isSelected
                        ? 'bg-[#F3EFE6] dark:bg-[#24201C] ring-1 ring-[#1E3A8A]/25 dark:ring-[#93C5FD]/25'
                        : highlightBg || 'hover:bg-[#F3EFE6]/55 dark:hover:bg-[#1E1B18]/60'
                    }`}
                  >
                    <div
                      onClick={() => {
                        const next = isSelected ? null : v.verse;
                        setSelectedVerse(next);
                        setToolMode(null);
                        if (next !== null) {
                          onVerseFocus(v.verse);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <p
                        className={`font-serif ${proseSizeClass} text-[#1C1917] dark:text-[#EAE5DC] ${
                          idx === 0
                            ? 'first-letter:font-display first-letter:text-5xl first-letter:font-semibold first-letter:float-left first-letter:mr-3 first-letter:leading-[0.85] first-letter:mt-1'
                            : ''
                        }`}
                      >
                        <sup className="font-sans text-[11px] font-semibold tabular-nums text-[#6B655E] dark:text-[#A8A095] mr-1.5 select-none">
                          {v.verse}
                        </sup>
                        {v.text}
                      </p>

                      {compareTranslation &&
                        compareTranslation !== me.translation &&
                        (compareVerseMap.get(v.verse) || loadingCompare) && (
                          <p className="mt-1.5 pl-3 border-l border-[#E5DFD3] dark:border-[#2E2924] font-serif text-sm leading-relaxed text-[#6B655E] dark:text-[#A8A095]">
                            <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD] mr-1.5 select-none">
                              {compareTranslationShort}
                            </span>
                            {compareVerseMap.get(v.verse) || 'Cargando comparación...'}
                          </p>
                        )}

                      {/* Quiet Inline Cooperative Markers */}
                      {(isMyBookmark || isPartnerReadingHere || isPartnerBookmark) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium">
                          {isMyBookmark && (
                            <span className="text-[#1E3A8A] dark:text-[#93C5FD]">
                              Tu marcador (te quedaste aquí)
                            </span>
                          )}
                          {isPartnerReadingHere && (
                            <span className="text-[#9F1239] dark:text-[#FDA4AF]">
                              {partner.displayName.split(' ')[0]} está leyendo este versículo
                            </span>
                          )}
                          {isPartnerBookmark && (
                            <span className="text-[#9F1239] dark:text-[#FDA4AF]">
                              Marcador de {partner.displayName.split(' ')[0]}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Existing Annotations for this verse */}
                    {verseAnnotations.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        {verseAnnotations.map((ann) => (
                          <div
                            key={ann.id}
                            className="rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white/80 dark:bg-[#141210]/80 px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                                Nota de {ann.authorName}
                              </span>
                              {ann.authorId === me.uid && (
                                <button
                                  type="button"
                                  onClick={() => void deleteAnnotation(space.id, ann.id)}
                                  aria-label="Eliminar anotación"
                                  className="text-[#6B655E] hover:text-[#9F1239] p-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            {ann.note && (
                              <p className="mt-1 text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                                {ann.note}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Open/Resolved Debates linked to this verse */}
                    {verseDebates.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-3">
                        {verseDebates.map((deb) => (
                          <button
                            key={deb.id}
                            type="button"
                            onClick={() => onOpenDebateInSidebar(deb.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Debate ({deb.status === 'open' ? 'abierto' : 'cerrado'} ·{' '}
                            <span className="tabular-nums">{deb.replyCount}</span> resp.): «
                            {deb.topic.slice(0, 48)}
                            {deb.topic.length > 48 ? '...' : ''}»
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Interactive Verse Toolbar when selected */}
                    {isSelected && (
                      <div className="mt-3 pt-3 border-t border-[#E5DFD3] dark:border-[#2E2924]">
                        <div
                          role="toolbar"
                          aria-label="Acciones del versículo"
                          className="grid grid-cols-5 gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              toolMode === 'annotate'
                                ? setToolMode(null)
                                : openAnnotationTool(v)
                            }
                            title="Subrayar / Anotar"
                            aria-label="Subrayar / Anotar"
                            aria-pressed={toolMode === 'annotate'}
                            className={`h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
                              toolMode === 'annotate'
                                ? 'bg-[#1E3A8A] text-white shadow-xs'
                                : 'bg-white dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                            }`}
                          >
                            <Highlighter className="w-5 h-5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleSetBookmark(v.verse)}
                            disabled={actionBusy}
                            title="Aquí me quedé (guardar marcador)"
                            aria-label="Aquí me quedé (guardar marcador)"
                            className={`h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
                              isMyBookmark
                                ? 'bg-[#1E3A8A]/10 border border-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD]'
                                : 'bg-white dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                            }`}
                          >
                            <Bookmark className="w-5 h-5" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setToolMode((m) => (m === 'debate' ? null : 'debate'))
                            }
                            title="Abrir debate"
                            aria-label="Abrir debate"
                            aria-pressed={toolMode === 'debate'}
                            className={`h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
                              toolMode === 'debate'
                                ? 'bg-[#1E3A8A] text-white shadow-xs'
                                : 'bg-white dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
                            }`}
                          >
                            <MessageSquarePlus className="w-5 h-5" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setToolMode((m) => (m === 'alert' ? null : 'alert'))
                            }
                            title="Avisar a mi pareja"
                            aria-label="Avisar a mi pareja"
                            aria-pressed={toolMode === 'alert'}
                            className={`h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9F1239]/40 ${
                              toolMode === 'alert'
                                ? 'bg-[#9F1239] text-white shadow-xs'
                                : 'bg-white dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/10'
                            }`}
                          >
                            <BellRing className="w-5 h-5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleQuoteInChat(v)}
                            disabled={actionBusy}
                            title="Citar en chat"
                            aria-label="Citar en chat"
                            className="h-11 rounded-xl flex items-center justify-center bg-white dark:bg-[#1E1B18] border border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40"
                          >
                            <MessageCircle className="w-5 h-5" />
                          </button>
                        </div>

                        {toolMode === 'annotate' && (
                          <div className="mt-3 p-3.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[#6B655E] dark:text-[#A8A095]">
                                Color de subrayado
                              </span>
                              <div className="flex items-center gap-2">
                                {COLOR_DOTS.map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setColorDraft(c.id)}
                                    title={c.label}
                                    className={`w-6 h-6 rounded-full ${c.swatch} cursor-pointer transition-transform ${
                                      colorDraft === c.id
                                        ? 'ring-2 ring-offset-2 ring-[#1C1917] dark:ring-[#EAE5DC] scale-110'
                                        : 'opacity-70 hover:opacity-100'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              maxLength={1500}
                              value={noteDraft}
                              onChange={(e) => {
                                const next = e.target.value;
                                setNoteDraft(next);
                                onTypingActivity(next.trim() ? 'note' : '');
                              }}
                              onBlur={() => onTypingActivity('')}
                              placeholder="Escribe una reflexión o nota para compartir con tu pareja (opcional)..."
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setToolMode(null);
                                  onTypingActivity('');
                                }}
                                className="px-3 py-1.5 text-xs rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => void handleSaveAnnotation(v)}
                                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 cursor-pointer disabled:opacity-60"
                              >
                                {actionBusy ? 'Guardando...' : 'Guardar anotación'}
                              </button>
                            </div>
                          </div>
                        )}

                        {toolMode === 'debate' && (
                          <div className="mt-3 p-3.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] space-y-3">
                            <p className="text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC]">
                              Abrir debate sobre {book.name} {chapter}:{v.verse}
                            </p>
                            <input
                              type="text"
                              maxLength={500}
                              value={debateTopic}
                              onChange={(e) => {
                                const next = e.target.value;
                                setDebateTopic(next);
                                onTypingActivity(next.trim() ? 'debate' : '');
                              }}
                              onBlur={() => onTypingActivity('')}
                              placeholder="Ej. ¿Cómo aplicamos esto hoy en nuestra relación?"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setToolMode(null);
                                  onTypingActivity('');
                                }}
                                className="px-3 py-1.5 text-xs rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={actionBusy || !debateTopic.trim()}
                                onClick={() => void handleCreateDebate(v)}
                                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 cursor-pointer disabled:opacity-60"
                              >
                                Iniciar debate ahora
                              </button>
                            </div>
                          </div>
                        )}

                        {toolMode === 'alert' && (
                          <div className="mt-3 p-3.5 rounded-lg border border-[#9F1239]/30 bg-white dark:bg-[#1E1B18] space-y-3">
                            <p className="text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF]">
                              Enviar aviso rápido a {partner?.displayName || 'tu pareja'} para que
                              venga a ver este versículo
                            </p>
                            <div className="flex flex-wrap sm:flex-nowrap gap-2">
                              <input
                                type="text"
                                maxLength={300}
                                value={alertNote}
                                onChange={(e) => setAlertNote(e.target.value)}
                                placeholder="Nota breve (ej. ¡Lee esto ya amor!)"
                                className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#9F1239]/35"
                              />
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => void handleSendAlert(v)}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#9F1239] text-white hover:bg-[#9F1239]/90 cursor-pointer disabled:opacity-60 shrink-0"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Avisar ahora
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

        </article>
      </div>

      {/* Fixed Bottom Chapter Navigation & Read Toggle Bar */}
      <div className="shrink-0 border-t border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5]/95 dark:bg-[#141210]/95 backdrop-blur-md px-4 sm:px-8 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handlePrevChapter}
            disabled={bookId === 1 && chapter === 1}
            aria-label="Capítulo anterior"
            title="Capítulo anterior"
            className="inline-flex items-center justify-center w-12 h-10 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleChapterRead}
            aria-label={isChapterRead ? 'Capítulo leído (desmarcar)' : 'Marcar capítulo como leído'}
            aria-pressed={isChapterRead}
            title={isChapterRead ? 'Capítulo leído' : 'Marcar como leído'}
            className={`inline-flex items-center justify-center w-14 h-10 rounded-lg border transition-colors cursor-pointer ${
              isChapterRead
                ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F]'
            }`}
          >
            <CheckCheck className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleNextChapter}
            disabled={bookId === 66 && chapter === 22}
            aria-label="Siguiente capítulo"
            title="Siguiente capítulo"
            className="inline-flex items-center justify-center w-12 h-10 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
