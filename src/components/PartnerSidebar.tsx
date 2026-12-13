import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  HandHeart,
  Highlighter,
  MessageCircle,
  MessageSquarePlus,
  Send,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BIBLE_BOOKS, TOTAL_BIBLE_CHAPTERS } from '../data/bibleBooks';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  addDebateReply,
  toggleDebateStatus,
} from '../services/coupleStore';
import type {
  AlmanacEntry,
  Annotation,
  ChatMessage,
  CoupleRequest,
  Debate,
  DebateReply,
  ReadingMilestone,
  ReadingPlan,
  Space,
  SpaceMember,
  TranslationCode,
  TypingContext,
} from '../types';
import {
  computeCoupleStreak,
  computeStreakFromDates,
  formatReadingDuration,
  formatRelativeTimeEs,
} from '../utils/readingStats';
import { AlmanacPanel } from './AlmanacPanel';
import { CoupleChat } from './CoupleChat';
import { ReadingPlansPanel } from './ReadingPlansPanel';
import { RequestsPanel } from './RequestsPanel';

export type SidebarTab =
  | 'chat'
  | 'debates'
  | 'annotations'
  | 'progress'
  | 'almanac'
  | 'requests';

interface PartnerSidebarProps {
  space: Space;
  me: SpaceMember;
  partner: SpaceMember | null;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  selectedDebateId: string | null;
  onSelectDebate: (id: string | null) => void;
  messages: ChatMessage[];
  annotations: Annotation[];
  debates: Debate[];
  almanacEntries: AlmanacEntry[];
  requests: CoupleRequest[];
  milestones: ReadingMilestone[];
  plans: ReadingPlan[];
  myProgressMap: Record<number, number[]>;
  partnerProgressMap: Record<number, number[]>;
  unreadChatCount: number;
  currentBookId: number;
  currentChapter: number;
  translation: TranslationCode;
  liveSessionSeconds: number;
  partnerTyping: TypingContext;
  onTypingActivity: (ctx: TypingContext) => void;
  onMarkChatSeen: () => void;
  onOpenBookNavigator: () => void;
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
}

function formatTime(ts?: { toDate?: () => Date }): string {
  if (!ts?.toDate) return '';
  const d = ts.toDate();
  return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export function PartnerSidebar({
  space,
  me,
  partner,
  activeTab,
  onTabChange,
  selectedDebateId,
  onSelectDebate,
  messages,
  annotations,
  debates,
  almanacEntries,
  requests,
  milestones,
  plans,
  myProgressMap,
  partnerProgressMap,
  unreadChatCount,
  currentBookId,
  currentChapter,
  translation,
  liveSessionSeconds,
  partnerTyping,
  onTypingActivity,
  onMarkChatSeen,
  onOpenBookNavigator,
  onNavigateToVerse,
}: PartnerSidebarProps) {
  const [annFilter, setAnnFilter] = useState<'all' | 'mine' | 'partner'>('all');
  const [progressView, setProgressView] = useState<'stats' | 'plans'>('stats');

  const [replies, setReplies] = useState<DebateReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Subscribe to replies of currently opened debate
  useEffect(() => {
    if (!selectedDebateId) {
      setReplies([]);
      return;
    }
    const path = `spaces/${space.id}/debates/${selectedDebateId}/replies`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReplies(snap.docs.map((d) => d.data() as DebateReply));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [space.id, selectedDebateId]);

  const activeDebate = useMemo(
    () => debates.find((d) => d.id === selectedDebateId) ?? null,
    [debates, selectedDebateId]
  );

  const filteredAnnotations = useMemo(() => {
    if (annFilter === 'mine') return annotations.filter((a) => a.authorId === me.uid);
    if (annFilter === 'partner') return annotations.filter((a) => a.authorId !== me.uid);
    return annotations;
  }, [annotations, annFilter, me.uid]);

  const progressStats = useMemo(() => {
    let myAT = 0;
    let myNT = 0;
    let partnerAT = 0;
    let partnerNT = 0;
    const totalAT = BIBLE_BOOKS.filter((b) => b.testament === 'AT').reduce(
      (sum, b) => sum + b.chapters,
      0
    );
    const totalNT = TOTAL_BIBLE_CHAPTERS - totalAT;

    const startedBooks: Array<{
      bookId: number;
      name: string;
      total: number;
      mine: number;
      theirs: number;
    }> = [];

    for (const book of BIBLE_BOOKS) {
      const mCount = (myProgressMap[book.bookId] ?? []).length;
      const pCount = (partnerProgressMap[book.bookId] ?? []).length;
      if (book.testament === 'AT') {
        myAT += mCount;
        partnerAT += pCount;
      } else {
        myNT += mCount;
        partnerNT += pCount;
      }
      if (mCount > 0 || pCount > 0) {
        startedBooks.push({
          bookId: book.bookId,
          name: book.name,
          total: book.chapters,
          mine: mCount,
          theirs: pCount,
        });
      }
    }

    const myTotal = myAT + myNT;
    const partnerTotal = partnerAT + partnerNT;

    return {
      myTotal,
      partnerTotal,
      myPercent: ((myTotal / TOTAL_BIBLE_CHAPTERS) * 100).toFixed(1),
      partnerPercent: ((partnerTotal / TOTAL_BIBLE_CHAPTERS) * 100).toFixed(1),
      myAT,
      myNT,
      partnerAT,
      partnerNT,
      totalAT,
      totalNT,
      startedBooks,
    };
  }, [myProgressMap, partnerProgressMap]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDebate || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await addDebateReply({
        spaceId: space.id,
        debateId: activeDebate.id,
        authorId: me.uid,
        authorName: me.displayName,
        text: replyText.trim(),
      });
      setReplyText('');
      onTypingActivity('');
    } finally {
      setSendingReply(false);
    }
  };

  const openDebatesCount = debates.filter((d) => d.status === 'open').length;
  const pendingRequestsCount = requests.filter(
    (r) => r.senderId !== me.uid && r.status === 'pending'
  ).length;

  const myStreak = Math.max(
    computeStreakFromDates(me.recentReadDates),
    me.streakDays ?? 0
  );
  const partnerStreak = partner
    ? Math.max(computeStreakFromDates(partner.recentReadDates), partner.streakDays ?? 0)
    : 0;
  const coupleStreak = partner
    ? computeCoupleStreak(me.recentReadDates, partner.recentReadDates)
    : 0;
  const myReadingTotalSeconds = (me.readingSeconds ?? 0) + liveSessionSeconds;
  const partnerReadingTotalSeconds = partner?.readingSeconds ?? 0;
  const myCompletedBooks = useMemo(
    () =>
      BIBLE_BOOKS.filter(
        (b) => (myProgressMap[b.bookId] ?? []).length >= b.chapters
      ).length,
    [myProgressMap]
  );

  return (
    <aside className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#191613] flex flex-col min-h-0 h-full">
      {/* Single-Row Icon-Only Navigation Bar */}
      <div className="p-2.5 border-b border-[#E5DFD3] dark:border-[#2E2924] shrink-0">
        <nav
          aria-label="Secciones de pareja"
          className="grid grid-cols-6 gap-1.5 p-1.5 bg-[#F3EFE6] dark:bg-[#24201C] rounded-xl"
        >
          <button
            type="button"
            onClick={() => onTabChange('chat')}
            title={unreadChatCount > 0 ? `Chat (${unreadChatCount})` : 'Chat'}
            aria-label={unreadChatCount > 0 ? `Chat (${unreadChatCount} sin leer)` : 'Chat'}
            aria-current={activeTab === 'chat' ? 'page' : undefined}
            className={`relative h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            {unreadChatCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('debates')}
            title={openDebatesCount > 0 ? `Debates (${openDebatesCount} abiertos)` : 'Debates'}
            aria-label={openDebatesCount > 0 ? `Debates (${openDebatesCount} abiertos)` : 'Debates'}
            aria-current={activeTab === 'debates' ? 'page' : undefined}
            className={`relative h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'debates'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <MessageSquarePlus className="w-5 h-5 shrink-0" />
            {openDebatesCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#1E3A8A] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                {openDebatesCount > 9 ? '9+' : openDebatesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('annotations')}
            title="Notas"
            aria-label="Notas"
            aria-current={activeTab === 'annotations' ? 'page' : undefined}
            className={`h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'annotations'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <Highlighter className="w-5 h-5 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onTabChange('progress')}
            title="Progreso"
            aria-label="Progreso"
            aria-current={activeTab === 'progress' ? 'page' : undefined}
            className={`h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'progress'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <TrendingUp className="w-5 h-5 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onTabChange('almanac')}
            title="Almanaque"
            aria-label="Almanaque"
            aria-current={activeTab === 'almanac' ? 'page' : undefined}
            className={`h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'almanac'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <CalendarDays className="w-5 h-5 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onTabChange('requests')}
            title={pendingRequestsCount > 0 ? `Peticiones (${pendingRequestsCount} pendientes)` : 'Peticiones'}
            aria-label={pendingRequestsCount > 0 ? `Peticiones (${pendingRequestsCount} pendientes)` : 'Peticiones'}
            aria-current={activeTab === 'requests' ? 'page' : undefined}
            className={`relative h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]/40 ${
              activeTab === 'requests'
                ? 'bg-white dark:bg-[#141210] text-[#1E3A8A] dark:text-[#93C5FD] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-white/40 dark:hover:bg-[#141210]/40'
            }`}
          >
            <HandHeart className="w-5 h-5 shrink-0" />
            {pendingRequestsCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                {pendingRequestsCount > 9 ? '9+' : pendingRequestsCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* TAB 1: CHAT & AFFECTIONATE NUDGES */}
      {activeTab === 'chat' && (
        <CoupleChat
          space={space}
          me={me}
          partner={partner}
          messages={messages}
          unreadChatCount={unreadChatCount}
          partnerTyping={partnerTyping}
          onTypingActivity={onTypingActivity}
          onMarkChatSeen={onMarkChatSeen}
          onNavigateToVerse={onNavigateToVerse}
        />
      )}

      {/* TAB 2: VERSE DEBATES */}
      {activeTab === 'debates' && (
        <div className="flex-1 flex flex-col min-h-0">
          {activeDebate ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="p-4 border-b border-[#E5DFD3] dark:border-[#2E2924] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectDebate(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B655E] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Todos los debates
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void toggleDebateStatus(
                        space.id,
                        activeDebate.id,
                        activeDebate.status === 'open' ? 'resolved' : 'open'
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {activeDebate.status === 'open' ? 'Marcar resuelto' : 'Reabrir debate'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onNavigateToVerse(
                      activeDebate.bookId,
                      activeDebate.chapter,
                      activeDebate.verse
                    )
                  }
                  className="text-left block w-full p-3 rounded-lg bg-[#F3EFE6]/70 dark:bg-[#24201C] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                    {activeDebate.bookName} {activeDebate.chapter}:{activeDebate.verse}
                  </p>
                  <p className="mt-1 font-serif text-xs italic text-[#6B655E] dark:text-[#A8A095] line-clamp-3">
                    «{activeDebate.verseText}»
                  </p>
                </button>

                <div>
                  <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                    {activeDebate.topic}
                  </h3>
                  <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] mt-0.5">
                    Abierto por {activeDebate.creatorName} ·{' '}
                    {activeDebate.status === 'open' ? 'Debate abierto' : 'Resuelto'}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {replies.length === 0 ? (
                  <p className="text-xs text-[#6B655E] dark:text-[#A8A095] text-center py-8">
                    Aún no hay respuestas. Escribe la primera reflexión sobre este versículo.
                  </p>
                ) : (
                  replies.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] p-3 text-sm"
                    >
                      <div className="flex items-center justify-between text-xs text-[#6B655E] dark:text-[#A8A095]">
                        <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                          {r.authorName}
                        </span>
                        <span className="tabular-nums">{formatTime(r.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 text-xs sm:text-sm text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                        {r.text}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {activeDebate.status === 'open' ? (
                <div className="border-t border-[#E5DFD3] dark:border-[#2E2924]">
                  {partner && partnerTyping === 'debate' && (
                    <div className="px-4 py-1.5 text-[11px] font-medium text-[#9F1239] dark:text-[#FDA4AF] bg-[#FBF9F5] dark:bg-[#141210] border-b border-[#E5DFD3]/60 dark:border-[#2E2924]/60">
                      {partner.displayName.split(' ')[0]} está escribiendo en el debate...
                    </div>
                  )}
                  <form
                    onSubmit={(e) => void handleSendReply(e)}
                    className="p-3 flex gap-2"
                  >
                    <input
                      type="text"
                      maxLength={1200}
                      value={replyText}
                      onChange={(e) => {
                        const next = e.target.value;
                        setReplyText(next);
                        onTypingActivity(next.trim() ? 'debate' : '');
                      }}
                      onBlur={() => onTypingActivity('')}
                      placeholder="Responder al debate..."
                      className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              ) : (
                <div className="p-3 border-t border-[#E5DFD3] dark:border-[#2E2924] text-center text-xs text-[#6B655E]">
                  Este debate está marcado como resuelto. Reábrelo arriba para seguir comentando.
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-[#E5DFD3] dark:divide-[#2E2924]">
              {debates.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <p className="font-display text-xl">Debates por versículo</p>
                  <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
                    Toca cualquier versículo de la Biblia y elige <strong>«Abrir debate»</strong>{' '}
                    para dialogar juntos sobre su significado.
                  </p>
                </div>
              ) : (
                debates.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDebate(d.id)}
                    className="w-full p-4 text-left hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6B655E] dark:text-[#A8A095]">
                      <span className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                        {d.bookName} {d.chapter}:{d.verse}
                      </span>
                      <span className="tabular-nums">
                        {d.status === 'open' ? 'Abierto' : 'Resuelto'} · {d.replyCount} resp.
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#1C1917] dark:text-[#EAE5DC]">
                      {d.topic}
                    </p>
                    <p className="mt-1 text-xs text-[#6B655E] dark:text-[#A8A095]">
                      Iniciado por {d.creatorName}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SHARED ANNOTATIONS */}
      {activeTab === 'annotations' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-3 border-b border-[#E5DFD3] dark:border-[#2E2924] flex items-center gap-1">
            {(['all', 'mine', 'partner'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setAnnFilter(f)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  annFilter === f
                    ? 'bg-[#F3EFE6] dark:bg-[#24201C] text-[#1C1917] dark:text-[#EAE5DC]'
                    : 'text-[#6B655E] dark:text-[#A8A095]'
                }`}
              >
                {f === 'all'
                  ? 'Todas'
                  : f === 'mine'
                    ? 'Mías'
                    : partner?.displayName.split(' ')[0] || 'Pareja'}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E5DFD3] dark:divide-[#2E2924]">
            {filteredAnnotations.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <p className="font-display text-xl">Anotaciones compartidas</p>
                <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
                  Toca cualquier versículo para subrayarlo o escribir una reflexión. Ambos verán
                  sus notas al instante.
                </p>
              </div>
            ) : (
              filteredAnnotations.map((ann) => (
                <button
                  key={ann.id}
                  type="button"
                  onClick={() => onNavigateToVerse(ann.bookId, ann.chapter, ann.verse)}
                  className="w-full p-4 text-left hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                      {ann.bookName} {ann.chapter}:{ann.verse}
                    </span>
                    <span className="text-[#6B655E] dark:text-[#A8A095]">{ann.authorName}</span>
                  </div>
                  {ann.note && (
                    <p className="mt-1.5 text-sm text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                      {ann.note}
                    </p>
                  )}
                  <p className="mt-1 font-serif text-xs italic text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                    «{ann.verseText}»
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: COOPERATIVE READING PROGRESS, STATS & SHARED PLANS */}
      {activeTab === 'progress' && (
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F3EFE6] dark:bg-[#24201C]">
            <button
              type="button"
              onClick={() => setProgressView('stats')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                progressView === 'stats'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                  : 'text-[#6B655E] dark:text-[#A8A095]'
              }`}
            >
              Estadísticas
            </button>
            <button
              type="button"
              onClick={() => setProgressView('plans')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                progressView === 'plans'
                  ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                  : 'text-[#6B655E] dark:text-[#A8A095]'
              }`}
            >
              Planes ({plans.filter((p) => p.status === 'active').length})
            </button>
          </div>

          {progressView === 'plans' ? (
            <ReadingPlansPanel
              space={space}
              me={me}
              partner={partner}
              plans={plans}
              onNavigateToVerse={onNavigateToVerse}
            />
          ) : (
            <div className="space-y-6">
              {/* Streaks & Reading Time Zone */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-2xl font-semibold">Estadísticas y progreso</h3>
                  <button
                    type="button"
                    onClick={onOpenBookNavigator}
                    className="text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer shrink-0"
                  >
                    Marcar libro
                  </button>
                </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210]">
                <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                  Racha individual
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#1C1917] dark:text-[#EAE5DC]">
                  {myStreak} {myStreak === 1 ? 'día' : 'días'}
                </p>
                <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                  Mejor: {Math.max(me.bestStreakDays ?? 0, myStreak)} d
                  {partner ? ` · ${partner.displayName.split(' ')[0]}: ${partnerStreak} d` : ''}
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210]">
                <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
                  Racha conjunta
                </p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#9F1239] dark:text-[#FDA4AF]">
                  {coupleStreak} {coupleStreak === 1 ? 'día' : 'días'}
                </p>
                <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                  Días seguidos ambos leyendo
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                  Tiempo leyendo la Biblia
                </span>
                <span className="text-xs font-semibold tabular-nums text-[#1C1917] dark:text-[#EAE5DC]">
                  Juntos: {formatReadingDuration(myReadingTotalSeconds + partnerReadingTotalSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                <span>
                  Tú:{' '}
                  <strong className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                    {formatReadingDuration(myReadingTotalSeconds)}
                  </strong>
                </span>
                {partner && (
                  <span>
                    {partner.displayName.split(' ')[0]}:{' '}
                    <strong className="font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                      {formatReadingDuration(partnerReadingTotalSeconds)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Overall Comparison */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h4 className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
                Avance bíblico
              </h4>
              <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                {myCompletedBooks}/66 libros completos
              </span>
            </div>

            <div className="p-4 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                  {me.displayName} (Tú)
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {progressStats.myPercent}% · {progressStats.myTotal}/{TOTAL_BIBLE_CHAPTERS} cap.
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#F3EFE6] dark:bg-[#24201C] overflow-hidden">
                <div
                  className="h-full bg-[#1E3A8A] transition-all"
                  style={{ width: `${Math.min(100, Number(progressStats.myPercent))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                <span>
                  Antiguo Test.: {progressStats.myAT}/{progressStats.totalAT}
                </span>
                <span>
                  Nuevo Test.: {progressStats.myNT}/{progressStats.totalNT}
                </span>
              </div>
            </div>

            {partner ? (
              <div className="p-4 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                    {partner.displayName}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    {progressStats.partnerPercent}% · {progressStats.partnerTotal}/
                    {TOTAL_BIBLE_CHAPTERS} cap.
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F3EFE6] dark:bg-[#24201C] overflow-hidden">
                  <div
                    className="h-full bg-[#9F1239] transition-all"
                    style={{ width: `${Math.min(100, Number(progressStats.partnerPercent))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                  <span>
                    Antiguo Test.: {progressStats.partnerAT}/{progressStats.totalAT}
                  </span>
                  <span>
                    Nuevo Test.: {progressStats.partnerNT}/{progressStats.totalNT}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#6B655E] dark:text-[#A8A095]">
                Cuando tu pareja se una con el código{' '}
                <strong className="font-mono">{space.inviteCode}</strong>, verás aquí su avance
                comparado al instante.
              </p>
            )}
          </div>

          {/* Recent Reading Milestones */}
          {milestones.length > 0 && (
            <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-2.5">
              <h4 className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Hitos recientes
              </h4>
              <div className="space-y-2">
                {milestones.slice(0, 5).map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] text-xs"
                  >
                    <p className="text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                      {m.message}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                      {m.actorName.split(' ')[0]} ·{' '}
                      {formatRelativeTimeEs(m.createdAt?.toMillis?.() ?? 0)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bookmarks ("Por qué parte se quedó cada uno") */}
          <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-3">
            <h4 className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
              Dónde se quedó cada uno
            </h4>

            <button
              type="button"
              onClick={() =>
                onNavigateToVerse(me.bookmarkBookId, me.bookmarkChapter, me.bookmarkVerse)
              }
              className="w-full p-3 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C] flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Bookmark className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                <div>
                  <p className="text-xs font-semibold">Tu marcador</p>
                  <p className="text-xs text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                    {me.bookmarkBookName} {me.bookmarkChapter}:{me.bookmarkVerse}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#6B655E]" />
            </button>

            {partner && (
              <button
                type="button"
                onClick={() =>
                  onNavigateToVerse(
                    partner.bookmarkBookId,
                    partner.bookmarkChapter,
                    partner.bookmarkVerse
                  )
                }
                className="w-full p-3 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C] flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Bookmark className="w-4 h-4 text-[#9F1239] dark:text-[#FDA4AF]" />
                  <div>
                    <p className="text-xs font-semibold">
                      Marcador de {partner.displayName.split(' ')[0]}
                    </p>
                    <p className="text-xs text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                      {partner.bookmarkBookName} {partner.bookmarkChapter}:{partner.bookmarkVerse}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#6B655E]" />
              </button>
            )}
          </div>

          {/* Started Books Breakdown */}
          <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
                Libros iniciados
              </h4>
              <button
                type="button"
                onClick={onOpenBookNavigator}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
              >
                <BookOpen className="w-3 h-3" />
                Elegir libro
              </button>
            </div>
            {progressStats.startedBooks.length === 0 ? (
              <p className="text-xs text-[#6B655E] dark:text-[#A8A095]">
                Marca un capítulo con ✓✓ o marca todo un libro como leído desde el navegador de
                libros.
              </p>
            ) : (
              <div className="divide-y divide-[#E5DFD3]/70 dark:divide-[#2E2924]/70">
                {progressStats.startedBooks.map((b) => (
                  <button
                    key={b.bookId}
                    type="button"
                    onClick={() => onNavigateToVerse(b.bookId, 1, 1)}
                    className="w-full py-2.5 flex items-center justify-between text-xs hover:bg-[#F3EFE6]/50 dark:hover:bg-[#24201C]/50 px-1 rounded cursor-pointer"
                  >
                    <span className="font-medium">{b.name}</span>
                    <span className="tabular-nums text-[#6B655E] dark:text-[#A8A095]">
                      <span className="text-[#1E3A8A] dark:text-[#93C5FD]">
                        Tú {b.mine}/{b.total}
                      </span>
                      {partner && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="text-[#9F1239] dark:text-[#FDA4AF]">
                            {partner.displayName.split(' ')[0]} {b.theirs}/{b.total}
                          </span>
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: COUPLE ALMANAC (CHURCH ATTENDANCE & DATES) */}
      {activeTab === 'almanac' && (
        <AlmanacPanel
          space={space}
          me={me}
          entries={almanacEntries}
          translation={translation}
          onNavigateToVerse={onNavigateToVerse}
        />
      )}

      {/* TAB 6: PRAYER & READING REQUESTS */}
      {activeTab === 'requests' && (
        <RequestsPanel
          space={space}
          me={me}
          partner={partner}
          requests={requests}
          currentBookId={currentBookId}
          currentChapter={currentChapter}
          onNavigateToVerse={onNavigateToVerse}
        />
      )}
    </aside>
  );
}
