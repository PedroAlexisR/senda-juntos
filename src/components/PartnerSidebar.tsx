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
  Check,
  CheckCheck,
  CheckCircle2,
  Highlighter,
  MessageCircle,
  MessageSquarePlus,
  Send,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BIBLE_BOOKS, TOTAL_BIBLE_CHAPTERS } from '../data/bibleBooks';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  addDebateReply,
  sendChatMessage,
  toggleDebateStatus,
} from '../services/coupleStore';
import type {
  Annotation,
  ChatMessage,
  Debate,
  DebateReply,
  NudgeKind,
  Space,
  SpaceMember,
  TypingContext,
} from '../types';

export type SidebarTab = 'chat' | 'debates' | 'annotations' | 'progress';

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
  myProgressMap: Record<number, number[]>;
  partnerProgressMap: Record<number, number[]>;
  unreadChatCount: number;
  partnerTyping: TypingContext;
  onTypingActivity: (ctx: TypingContext) => void;
  onMarkChatSeen: () => void;
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
}

const NUDGES: Array<{ kind: Exclude<NudgeKind, ''>; emoji: string; label: string }> = [
  { kind: 'kiss', emoji: '💋', label: 'Beso' },
  { kind: 'hug', emoji: '🫂', label: 'Abrazo' },
  { kind: 'heart', emoji: '❤️', label: 'Te amo' },
  { kind: 'pray', emoji: '🙏', label: 'Orando' },
  { kind: 'amen', emoji: '✨', label: 'Amén' },
];

const NUDGE_EMOJI_MAP: Record<string, string> = {
  kiss: '💋',
  hug: '🫂',
  heart: '❤️',
  pray: '🙏',
  amen: '✨',
};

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
  myProgressMap,
  partnerProgressMap,
  unreadChatCount,
  partnerTyping,
  onTypingActivity,
  onMarkChatSeen,
  onNavigateToVerse,
}: PartnerSidebarProps) {
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const [annFilter, setAnnFilter] = useState<'all' | 'mine' | 'partner'>('all');

  const [replies, setReplies] = useState<DebateReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      onMarkChatSeen();
    }
  }, [messages.length, activeTab, onMarkChatSeen]);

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

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || sendingChat) return;
    setSendingChat(true);
    try {
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'text',
        text: trimmed,
      });
      setChatText('');
      onTypingActivity('');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendNudge = async (kind: Exclude<NudgeKind, ''>) => {
    if (sendingChat) return;
    setSendingChat(true);
    const note = chatText.trim();
    try {
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'nudge',
        text: note,
        nudgeKind: kind,
      });
      if (note) {
        setChatText('');
        onTypingActivity('');
      }
    } finally {
      setSendingChat(false);
    }
  };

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
  const partnerLastSeenMs = partner?.lastSeenChatAt?.toMillis?.() ?? 0;
  const isPartnerOnlineNow = partner?.lastActiveAt
    ? Date.now() - partner.lastActiveAt.toMillis() < 120_000 && partner.isOnline
    : false;

  const renderReceipt = (msg: ChatMessage) => {
    if (msg.senderId !== me.uid) return null;
    const createdMs = msg.createdAt?.toMillis?.() ?? 0;
    if (!createdMs) {
      return <span className="ml-1.5 text-[10px] opacity-70">Enviando...</span>;
    }
    if (partnerLastSeenMs >= createdMs) {
      return (
        <span
          className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#1E3A8A] dark:text-[#93C5FD]"
          title={`Visto por ${partner?.displayName || 'tu pareja'}`}
        >
          <CheckCheck className="w-3 h-3" />
          Visto
        </span>
      );
    }
    if (isPartnerOnlineNow) {
      return (
        <span
          className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-[#6B655E] dark:text-[#A8A095]"
          title="Entregado en su pantalla"
        >
          <CheckCheck className="w-3 h-3" />
          Entregado
        </span>
      );
    }
    return (
      <span
        className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-[#6B655E] dark:text-[#A8A095]"
        title="Enviado a la nube"
      >
        <Check className="w-3 h-3" />
        Enviado
      </span>
    );
  };

  return (
    <aside className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#191613] flex flex-col min-h-0 h-full">
      {/* Segmented Navigation Tabs */}
      <div className="p-3 border-b border-[#E5DFD3] dark:border-[#2E2924]">
        <div className="grid grid-cols-4 gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201C] rounded-lg">
          <button
            type="button"
            onClick={() => onTabChange('chat')}
            className={`relative py-2 px-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Chat{unreadChatCount > 0 ? ` (${unreadChatCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('debates')}
            className={`py-2 px-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'debates'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Debates{openDebatesCount > 0 ? ` (${openDebatesCount})` : ''}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('annotations')}
            className={`py-2 px-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'annotations'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
            }`}
          >
            <Highlighter className="w-3.5 h-3.5" />
            Notas
          </button>

          <button
            type="button"
            onClick={() => onTabChange('progress')}
            className={`py-2 px-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'progress'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Progreso
          </button>
        </div>
      </div>

      {/* TAB 1: CHAT & AFFECTIONATE NUDGES */}
      {activeTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="py-12 text-center px-4">
                <p className="font-display text-xl text-[#1C1917] dark:text-[#EAE5DC]">
                  Su chat de lectura
                </p>
                <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
                  Envía una nota rápida, comparte un versículo o mándale un beso o abrazo mientras
                  leen juntos.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId === me.uid;
                if (msg.type === 'nudge') {
                  const emoji = NUDGE_EMOJI_MAP[msg.nudgeKind] || '❤️';
                  const label =
                    NUDGES.find((n) => n.kind === msg.nudgeKind)?.label || 'Cariño';
                  return (
                    <div
                      key={msg.id}
                      className="py-2 px-3.5 rounded-xl border border-[#9F1239]/20 bg-[#9F1239]/5 dark:bg-[#9F1239]/10 text-center"
                    >
                      <span className="text-xl">{emoji}</span>
                      <p className="text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] mt-0.5">
                        {msg.senderName} envió un <strong>{label.toLowerCase()}</strong>
                        {msg.createdAt ? (
                          <span className="text-[#6B655E] dark:text-[#A8A095] font-normal ml-1.5 tabular-nums">
                            {formatTime(msg.createdAt)}
                          </span>
                        ) : null}
                      </p>
                      {msg.text && (
                        <p className="mt-1 text-xs text-[#6B655E] dark:text-[#A8A095] italic">
                          «{msg.text}»
                        </p>
                      )}
                      {isMine && <div className="mt-1 flex justify-center">{renderReceipt(msg)}</div>}
                    </div>
                  );
                }

                if (msg.type === 'verse_ref') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToVerse(msg.refBookId, msg.refChapter, msg.refVerse)
                        }
                        className="max-w-[88%] text-left rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] p-3 hover:border-[#1E3A8A]/40 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                          <span className="tabular-nums">
                            {msg.refBookName} {msg.refChapter}:{msg.refVerse}
                          </span>
                          <ArrowRight className="w-3 h-3" />
                        </div>
                        <p className="mt-1 font-serif text-xs text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                          «{msg.text}»
                        </p>
                        <p className="mt-1.5 text-[10px] text-[#6B655E] dark:text-[#A8A095] tabular-nums flex items-center justify-between">
                          <span>
                            {msg.senderName} · {formatTime(msg.createdAt)}
                          </span>
                          {renderReceipt(msg)}
                        </p>
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        isMine
                          ? 'bg-[#1E3A8A] text-white'
                          : 'bg-[#F3EFE6] dark:bg-[#24201C] text-[#1C1917] dark:text-[#EAE5DC]'
                      }`}
                    >
                      <p>{msg.text}</p>
                    </div>
                    <span className="mt-1 text-[10px] text-[#6B655E] dark:text-[#A8A095] tabular-nums inline-flex items-center">
                      {msg.senderName.split(' ')[0]} · {formatTime(msg.createdAt)}
                      {renderReceipt(msg)}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Live Typing Indicator */}
          {partner && partnerTyping === 'chat' && (
            <div className="px-4 py-2 border-t border-[#E5DFD3]/60 dark:border-[#2E2924]/60 bg-[#FBF9F5]/80 dark:bg-[#141210]/80 flex items-center gap-2 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF] animate-bounce [animation-delay:-0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF] animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF] animate-bounce" />
              </span>
              <span className="font-medium">
                {partner.displayName.split(' ')[0]} está escribiendo...
              </span>
            </div>
          )}

          {/* Quick Affectionate Emoji Nudges + Composer */}
          <div className="p-3 border-t border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-2.5">
            <div className="flex items-center justify-between gap-1">
              {NUDGES.map((n) => (
                <button
                  key={n.kind}
                  type="button"
                  disabled={sendingChat}
                  onClick={() => void handleSendNudge(n.kind)}
                  title={`Enviar ${n.label.toLowerCase()} (opcional: escribe una nota primero)`}
                  className="flex-1 py-1.5 px-1 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] hover:bg-[#9F1239]/10 hover:border-[#9F1239]/30 transition-colors text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>{n.emoji}</span>
                  <span className="hidden sm:inline text-[11px] font-medium">{n.label}</span>
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSendText(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={1000}
                value={chatText}
                onChange={(e) => {
                  const next = e.target.value;
                  setChatText(next);
                  onTypingActivity(next.trim() ? 'chat' : '');
                }}
                onBlur={() => onTypingActivity('')}
                placeholder="Escribe una nota o mensaje..."
                className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatText.trim()}
                aria-label="Enviar mensaje"
                className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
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

      {/* TAB 4: COOPERATIVE READING PROGRESS */}
      {activeTab === 'progress' && (
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Overall Comparison */}
          <div className="space-y-4">
            <h3 className="font-display text-2xl font-semibold">Progreso de lectura</h3>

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
            <h4 className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
              Libros iniciados
            </h4>
            {progressStats.startedBooks.length === 0 ? (
              <p className="text-xs text-[#6B655E] dark:text-[#A8A095]">
                Marca un capítulo como leído en la parte superior del lector para ver tu avance por
                libro.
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
    </aside>
  );
}
