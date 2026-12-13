import {
  ArrowRight,
  Ban,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Mic,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  Smile,
  SmilePlus,
  Square,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  deleteChatMessage,
  editChatMessage,
  sendChatMessage,
  toggleMessagePin,
  toggleMessageReaction,
  toggleMessageStar,
} from '../services/coupleStore';
import type { ChatMessage, NudgeKind, Space, SpaceMember, TypingContext } from '../types';
import { getViewportClampedPopoverStyle } from '../utils/popoverPosition';
import { AudioMessagePlayer } from './AudioMessagePlayer';

interface CoupleChatProps {
  space: Space;
  me: SpaceMember;
  partner: SpaceMember | null;
  messages: ChatMessage[];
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

const QUICK_REACTIONS = ['❤️', '👍', '🙏', '😂', '😮', '😢'];

const COMPOSER_EMOJIS = [
  '❤️',
  '🥰',
  '😘',
  '🫂',
  '🙏',
  '✨',
  '😊',
  '😂',
  '🥹',
  '😭',
  '🤗',
  '🔥',
  '👏',
  '🙌',
  '💡',
  '📖',
  '🕊️',
  '🌹',
];

function formatTime(ts?: { toDate?: () => Date }): string {
  if (!ts?.toDate) return '';
  return ts.toDate().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function getDayKey(ts?: { toDate?: () => Date }): string {
  if (!ts?.toDate) return 'hoy';
  const d = ts.toDate();
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDayLabel(ts?: { toDate?: () => Date }): string {
  if (!ts?.toDate) return 'Hoy';
  const d = ts.toDate();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86_400_000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function formatAudioClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getReplySnippet(msg: ChatMessage): string {
  if (msg.isDeleted) return 'Mensaje eliminado';
  if (msg.type === 'audio') {
    return `🎙️ Nota de voz (${formatAudioClock(msg.audioDurationSec ?? 0)})`;
  }
  if (msg.type === 'verse_ref') {
    return `${msg.refBookName} ${msg.refChapter}:${msg.refVerse} — ${msg.text}`.slice(0, 140);
  }
  if (msg.type === 'nudge') {
    const emoji = NUDGE_EMOJI_MAP[msg.nudgeKind] || '❤️';
    const label = NUDGES.find((n) => n.kind === msg.nudgeKind)?.label || 'Cariño';
    return msg.text ? `${emoji} ${label}: ${msg.text}`.slice(0, 140) : `${emoji} ${label}`;
  }
  return msg.text.slice(0, 140);
}

function renderHighlightedText(text: string, queryText: string) {
  const q = queryText.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={idx}
        className="bg-amber-300/70 dark:bg-amber-400/40 text-inherit rounded px-0.5"
      >
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  );
}

export function CoupleChat({
  space,
  me,
  partner,
  messages,
  unreadChatCount,
  partnerTyping,
  onTypingActivity,
  onMarkChatSeen,
  onNavigateToVerse,
}: CoupleChatProps) {
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // WhatsApp chat features state
  const [replyTo, setReplyTo] = useState<{
    id: string;
    senderName: string;
    text: string;
  } | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<'all' | 'starred'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);

  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Voice note recording state (<= 45s)
  const MAX_AUDIO_SECONDS = 45;
  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'preview'>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState('');
  const [recordError, setRecordError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const emojiTriggerRef = useRef<HTMLButtonElement | null>(null);
  const isNearBottomRef = useRef(true);
  const highlightTimerRef = useRef<number | null>(null);

  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [emojiPickerStyle, setEmojiPickerStyle] = useState<CSSProperties>({});

  const partnerLastSeenMs = partner?.lastSeenChatAt?.toMillis?.() ?? 0;
  const isPartnerOnlineNow = partner?.lastActiveAt
    ? Date.now() - partner.lastActiveAt.toMillis() < 120_000 && partner.isOnline
    : false;

  const pinnedMessage = useMemo(
    () => [...messages].reverse().find((m) => m.pinned && !m.isDeleted) ?? null,
    [messages]
  );

  const starredCount = useMemo(
    () => messages.filter((m) => !m.isDeleted && (m.starredBy ?? []).includes(me.uid)).length,
    [messages, me.uid]
  );

  const displayedMessages = useMemo(() => {
    if (filterMode === 'starred') {
      return messages.filter((m) => !m.isDeleted && (m.starredBy ?? []).includes(me.uid));
    }
    return messages;
  }, [messages, filterMode, me.uid]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as string[];
    return displayedMessages
      .filter((m) => {
        if (m.isDeleted) return false;
        const haystack = `${m.text} ${m.refBookName} ${m.refChapter}:${m.refVerse}`.toLowerCase();
        return haystack.includes(q);
      })
      .map((m) => m.id);
  }, [displayedMessages, searchQuery]);

  // Mark seen and auto-scroll only if user is near bottom
  useEffect(() => {
    onMarkChatSeen();
    if (isNearBottomRef.current && filterMode === 'all') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, onMarkChatSeen, filterMode]);

  const activeMenuMessage = useMemo(
    () => (activeMenuId ? messages.find((m) => m.id === activeMenuId) ?? null : null),
    [activeMenuId, messages]
  );

  const updatePopoverPositions = useCallback(() => {
    if (activeMenuId && activeMenuMessage) {
      const triggerEl = menuTriggerRefs.current[activeMenuId] ?? null;
      setMenuStyle(
        getViewportClampedPopoverStyle(triggerEl, {
          preferredWidth: 228,
          preferredMaxHeight: 360,
          align: activeMenuMessage.senderId === me.uid ? 'right' : 'left',
          offset: 6,
          margin: 12,
        })
      );
    }
    if (emojiPickerOpen) {
      setEmojiPickerStyle(
        getViewportClampedPopoverStyle(emojiTriggerRef.current, {
          preferredWidth: 236,
          preferredMaxHeight: 220,
          align: 'left',
          offset: 8,
          margin: 12,
        })
      );
    }
  }, [activeMenuId, activeMenuMessage, emojiPickerOpen, me.uid]);

  useEffect(() => {
    if (!activeMenuId && !emojiPickerOpen) return;
    updatePopoverPositions();

    const handleDocPointer = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-chat-popover="true"]')) return;
      setActiveMenuId(null);
      setConfirmDeleteId(null);
      setEmojiPickerOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveMenuId(null);
        setConfirmDeleteId(null);
        setEmojiPickerOpen(false);
      }
    };

    window.addEventListener('resize', updatePopoverPositions);
    document.addEventListener('pointerdown', handleDocPointer);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePopoverPositions);
      document.removeEventListener('pointerdown', handleDocPointer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenuId, emojiPickerOpen, updatePopoverPositions]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [chatText]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 120;
    isNearBottomRef.current = near;
    setShowScrollBottom(!near && el.scrollHeight > el.clientHeight + 80);
    if (activeMenuId) {
      setActiveMenuId(null);
      setConfirmDeleteId(null);
    }
  }, [activeMenuId]);

  const jumpToMessage = useCallback(
    (msgId: string) => {
      if (filterMode === 'starred') {
        setFilterMode('all');
      }
      window.setTimeout(() => {
        const target = messageRefs.current[msgId];
        if (!target) return;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedId(msgId);
        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedId(null);
        }, 1800);
      }, 40);
    },
    [filterMode]
  );

  // Jump to search match when searchIndex changes
  useEffect(() => {
    if (searchMatches.length === 0) {
      setSearchIndex(0);
      return;
    }
    const safeIdx = Math.max(0, Math.min(searchIndex, searchMatches.length - 1));
    if (safeIdx !== searchIndex) {
      setSearchIndex(safeIdx);
      return;
    }
    jumpToMessage(searchMatches[safeIdx]);
  }, [searchMatches, searchIndex, jumpToMessage]);

  const scrollToBottom = () => {
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || sendingChat) return;
    setSendingChat(true);
    const activeReply = replyTo;
    try {
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'text',
        text: trimmed,
        replyTo: activeReply,
      });
      setChatText('');
      setReplyTo(null);
      setEmojiPickerOpen(false);
      onTypingActivity('');
      isNearBottomRef.current = true;
      window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendNudge = async (kind: Exclude<NudgeKind, ''>) => {
    if (sendingChat) return;
    setSendingChat(true);
    const note = chatText.trim();
    const activeReply = replyTo;
    try {
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'nudge',
        text: note,
        nudgeKind: kind,
        replyTo: activeReply,
      });
      if (note) {
        setChatText('');
        onTypingActivity('');
      }
      setReplyTo(null);
      isNearBottomRef.current = true;
      window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } finally {
      setSendingChat(false);
    }
  };

  const handleStartReply = (msg: ChatMessage) => {
    setReplyTo({
      id: msg.id,
      senderName: msg.senderName,
      text: getReplySnippet(msg),
    });
    setActiveMenuId(null);
    setConfirmDeleteId(null);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const handleCopy = async (msg: ChatMessage) => {
    const content =
      msg.type === 'verse_ref'
        ? `${msg.refBookName} ${msg.refChapter}:${msg.refVerse} — "${msg.text}"`
        : msg.text;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500);
    } catch {
      // Clipboard fallback ignored
    }
    setActiveMenuId(null);
  };

  const handleSaveEdit = async (msgId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed || savingEdit) return;
    setSavingEdit(true);
    try {
      await editChatMessage(space.id, msgId, trimmed);
      setEditingId(null);
      setEditingText('');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    if (!el) {
      setChatText((prev) => `${prev}${emoji}`);
      return;
    }
    const start = el.selectionStart ?? chatText.length;
    const end = el.selectionEnd ?? chatText.length;
    const next = chatText.slice(0, start) + emoji + chatText.slice(end);
    setChatText(next);
    onTypingActivity(next.trim() ? 'chat' : '');
    window.setTimeout(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    }, 10);
  };

  const cleanupMediaTracks = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cleanupMediaTracks();
    };
  }, [cleanupMediaTracks]);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupMediaTracks();
    }
  }, [cleanupMediaTracks]);

  const cancelRecording = useCallback(() => {
    audioChunksRef.current = [];
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    cleanupMediaTracks();
    setRecordingState('idle');
    setRecordSeconds(0);
    setRecordedBlob(null);
    setRecordedUrl('');
    setRecordError('');
  }, [cleanupMediaTracks]);

  const startRecording = async () => {
    setRecordError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecordError('Tu navegador no permite grabar notas de voz aquí.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime = candidates.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = new MediaRecorder(stream, {
        ...(supportedMime ? { mimeType: supportedMime } : {}),
        audioBitsPerSecond: 16000,
      });

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        cleanupMediaTracks();
        const blob = new Blob(audioChunksRef.current, {
          type: supportedMime || recorder.mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];
        if (blob.size < 400) {
          setRecordingState('idle');
          setRecordError('La grabación fue demasiado corta.');
          return;
        }
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl(url);
        setRecordingState('preview');
      };

      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      setRecordingState('recording');
      recorder.start(250);

      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_AUDIO_SECONDS) {
            stopRecording();
            return MAX_AUDIO_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch {
      cleanupMediaTracks();
      setRecordingState('idle');
      setRecordError('Activa el permiso del micrófono para enviar audios.');
    }
  };

  const handleSendVoiceNote = async () => {
    if (!recordedBlob || sendingChat) return;
    setSendingChat(true);
    setRecordError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('No se pudo procesar el audio.'));
        reader.readAsDataURL(recordedBlob);
      });

      if (!dataUrl || dataUrl.length > 320000) {
        setRecordError('La nota de voz es muy pesada. Prueba grabando unos segundos menos.');
        return;
      }

      const activeReply = replyTo;
      await sendChatMessage({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        type: 'audio',
        text: 'Nota de voz',
        audioData: dataUrl,
        audioDurationSec: Math.max(1, Math.min(MAX_AUDIO_SECONDS, recordSeconds)),
        replyTo: activeReply,
      });

      setReplyTo(null);
      setRecordingState('idle');
      setRecordSeconds(0);
      setRecordedBlob(null);
      setRecordedUrl('');
      isNearBottomRef.current = true;
      window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : 'No se pudo enviar el audio.');
    } finally {
      setSendingChat(false);
    }
  };

  const renderReceipt = (msg: ChatMessage) => {
    if (msg.senderId !== me.uid) return null;
    const createdMs = msg.createdAt?.toMillis?.() ?? 0;
    if (!createdMs) {
      return <span className="ml-1 text-[10px] opacity-70">Enviando...</span>;
    }
    if (partnerLastSeenMs >= createdMs) {
      return (
        <span
          className="ml-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#1E3A8A] dark:text-[#93C5FD]"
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
          className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-[#6B655E] dark:text-[#A8A095]"
          title="Entregado en su pantalla"
        >
          <CheckCheck className="w-3 h-3" />
          Entregado
        </span>
      );
    }
    return (
      <span
        className="ml-1 inline-flex items-center gap-0.5 text-[10px] text-[#6B655E] dark:text-[#A8A095]"
        title="Enviado a la nube"
      >
        <Check className="w-3 h-3" />
        Enviado
      </span>
    );
  };

  const renderReactionsRow = (msg: ChatMessage, isMine: boolean) => {
    if (msg.isDeleted || !msg.reactions) return null;
    const entries = Object.entries(msg.reactions).filter(([, em]) => Boolean(em));
    if (entries.length === 0) return null;

    // Group identical emojis
    const grouped: Record<string, { emoji: string; count: number; mine: boolean; names: string[] }> =
      {};
    for (const [uidKey, emoji] of entries) {
      if (!grouped[emoji]) {
        grouped[emoji] = { emoji, count: 0, mine: false, names: [] };
      }
      grouped[emoji].count += 1;
      if (uidKey === me.uid) {
        grouped[emoji].mine = true;
        grouped[emoji].names.push('Tú');
      } else {
        grouped[emoji].names.push(partner?.displayName?.split(' ')[0] || 'Pareja');
      }
    }

    return (
      <div
        className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}
      >
        {Object.values(grouped).map((item) => (
          <button
            key={item.emoji}
            type="button"
            onClick={() =>
              void toggleMessageReaction(
                space.id,
                msg.id,
                me.uid,
                msg.reactions?.[me.uid],
                item.emoji
              )
            }
            title={item.names.join(', ')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs border transition-colors cursor-pointer ${
              item.mine
                ? 'border-[#1E3A8A]/40 bg-[#1E3A8A]/10 text-[#1E3A8A] dark:border-[#93C5FD]/40 dark:bg-[#93C5FD]/15 dark:text-[#93C5FD]'
                : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC]'
            }`}
          >
            <span>{item.emoji}</span>
            {item.count > 1 && <span className="text-[10px] font-medium tabular-nums">{item.count}</span>}
          </button>
        ))}
      </div>
    );
  };

  const renderActionTrigger = (msg: ChatMessage) => {
    if (msg.isDeleted) return null;
    const isOpen = activeMenuId === msg.id;

    return (
      <div
        data-chat-popover="true"
        className={`relative shrink-0 flex items-center gap-0.5 ${
          isOpen
            ? 'opacity-100'
            : 'opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100'
        } transition-opacity`}
      >
        <button
          ref={(el) => {
            menuTriggerRefs.current[msg.id] = el;
          }}
          type="button"
          onClick={() => {
            setConfirmDeleteId(null);
            setEmojiPickerOpen(false);
            setActiveMenuId(isOpen ? null : msg.id);
          }}
          aria-label="Opciones del mensaje"
          aria-expanded={isOpen}
          title="Responder, reaccionar o más opciones"
          className="p-1.5 rounded-lg text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
        >
          <SmilePlus className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const renderActiveMessageMenuPortal = () => {
    if (!activeMenuMessage || activeMenuMessage.isDeleted || typeof document === 'undefined') {
      return null;
    }
    const msg = activeMenuMessage;
    const isMine = msg.senderId === me.uid;
    const isStarred = (msg.starredBy ?? []).includes(me.uid);
    const myReaction = msg.reactions?.[me.uid];

    return createPortal(
      <div
        data-chat-popover="true"
        style={menuStyle}
        className="z-[70] rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-xl p-1.5 overflow-y-auto"
      >
        {/* Quick Emoji Reactions Row */}
        <div className="flex items-center justify-between px-1 py-1 border-b border-[#E5DFD3]/70 dark:border-[#2E2924]/70 mb-1">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                void toggleMessageReaction(space.id, msg.id, me.uid, myReaction, emoji);
                setActiveMenuId(null);
              }}
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-base hover:scale-110 transition-transform cursor-pointer ${
                myReaction === emoji
                  ? 'bg-[#1E3A8A]/15 dark:bg-[#93C5FD]/20'
                  : 'hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520]'
              }`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => handleStartReply(msg)}
          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] flex items-center gap-2 cursor-pointer"
        >
          <Reply className="w-3.5 h-3.5 text-[#6B655E]" />
          Responder
        </button>

        {msg.type !== 'audio' && (msg.text || msg.type === 'verse_ref') && (
          <button
            type="button"
            onClick={() => void handleCopy(msg)}
            className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#6B655E]" />
            {copiedId === msg.id ? 'Copiado' : 'Copiar texto'}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            void toggleMessageStar(space.id, msg.id, me.uid, isStarred);
            setActiveMenuId(null);
          }}
          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] flex items-center gap-2 cursor-pointer"
        >
          <Star
            className={`w-3.5 h-3.5 ${
              isStarred ? 'fill-amber-400 text-amber-500' : 'text-[#6B655E]'
            }`}
          />
          {isStarred ? 'Quitar destacado' : 'Destacar mensaje'}
        </button>

        <button
          type="button"
          onClick={() => {
            void toggleMessagePin(
              space.id,
              msg.id,
              !msg.pinned,
              pinnedMessage?.id ?? null
            );
            setActiveMenuId(null);
          }}
          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] flex items-center gap-2 cursor-pointer"
        >
          {msg.pinned ? (
            <>
              <PinOff className="w-3.5 h-3.5 text-[#6B655E]" />
              Desfijar del chat
            </>
          ) : (
            <>
              <Pin className="w-3.5 h-3.5 text-[#6B655E]" />
              Fijar en el chat
            </>
          )}
        </button>

        {isMine && msg.type === 'text' && (
          <button
            type="button"
            onClick={() => {
              setEditingId(msg.id);
              setEditingText(msg.text);
              setActiveMenuId(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] flex items-center gap-2 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#6B655E]" />
            Editar mensaje
          </button>
        )}

        {isMine && (
          <>
            {confirmDeleteId === msg.id ? (
              <button
                type="button"
                onClick={() => {
                  void deleteChatMessage(space.id, msg.id);
                  setConfirmDeleteId(null);
                  setActiveMenuId(null);
                }}
                className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold bg-[#9F1239] text-white hover:bg-[#9F1239]/90 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Confirmar eliminar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(msg.id)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/10 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar para todos
              </button>
            )}
          </>
        )}
      </div>,
      document.body
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Chat Utility Sub-header: All / Starred + Search */}
      <div className="px-3 py-2 border-b border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5]/80 dark:bg-[#141210]/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              filterMode === 'all'
                ? 'bg-[#1C1917] text-white dark:bg-[#EAE5DC] dark:text-[#141210]'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('starred')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors ${
              filterMode === 'starred'
                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                : 'text-[#6B655E] dark:text-[#A8A095] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
            }`}
          >
            <Star className="w-3 h-3" />
            Destacados
            {starredCount > 0 && <span className="tabular-nums">({starredCount})</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setSearchOpen((prev) => !prev);
            if (searchOpen) {
              setSearchQuery('');
              setSearchIndex(0);
            }
          }}
          aria-label="Buscar en el chat"
          title="Buscar mensajes"
          className={`p-1.5 rounded-lg text-xs inline-flex items-center gap-1 cursor-pointer transition-colors ${
            searchOpen
              ? 'bg-[#1E3A8A]/10 text-[#1E3A8A] dark:bg-[#93C5FD]/15 dark:text-[#93C5FD]'
              : 'text-[#6B655E] dark:text-[#A8A095] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="text-[11px] font-medium">Buscar</span>
        </button>
      </div>

      {/* In-chat Search Bar */}
      {searchOpen && (
        <div className="px-3 py-2 border-b border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#191613] flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-[#6B655E] shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchIndex(0);
            }}
            placeholder="Buscar palabra o versículo..."
            className="flex-1 text-xs bg-transparent focus:outline-none text-[#1C1917] dark:text-[#EAE5DC]"
          />
          {searchQuery.trim() && (
            <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums shrink-0">
              {searchMatches.length > 0
                ? `${searchIndex + 1}/${searchMatches.length}`
                : '0/0'}
            </span>
          )}
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() =>
              setSearchIndex((i) => (i - 1 + searchMatches.length) % searchMatches.length)
            }
            aria-label="Resultado anterior"
            className="p-1 rounded hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] disabled:opacity-30 cursor-pointer"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => setSearchIndex((i) => (i + 1) % searchMatches.length)}
            aria-label="Siguiente resultado"
            className="p-1 rounded hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] disabled:opacity-30 cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              setSearchIndex(0);
            }}
            aria-label="Cerrar búsqueda"
            className="p-1 rounded hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pinned Message Banner */}
      {pinnedMessage && (
        <div className="px-3 py-2 border-b border-[#E5DFD3] dark:border-[#2E2924] bg-[#1E3A8A]/5 dark:bg-[#93C5FD]/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => jumpToMessage(pinnedMessage.id)}
            className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD] shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD]">
                Mensaje fijado · {pinnedMessage.senderName.split(' ')[0]}
              </p>
              <p className="text-xs text-[#1C1917] dark:text-[#EAE5DC] truncate">
                {getReplySnippet(pinnedMessage)}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void toggleMessagePin(space.id, pinnedMessage.id, false)}
            aria-label="Desfijar mensaje"
            title="Desfijar mensaje"
            className="p-1 rounded hover:bg-[#1E3A8A]/10 text-[#6B655E] dark:text-[#A8A095] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Message List */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-4"
      >
        {displayedMessages.length === 0 ? (
          <div className="py-12 text-center px-4">
            <p className="font-display text-xl text-[#1C1917] dark:text-[#EAE5DC]">
              {filterMode === 'starred' ? 'Sin mensajes destacados' : 'Su chat de lectura'}
            </p>
            <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
              {filterMode === 'starred'
                ? 'Toca la estrella en cualquier mensaje especial para guardarlo aquí.'
                : 'Responde mensajes, reacciona, fija notas importantes o mándale un beso o abrazo mientras leen juntos.'}
            </p>
          </div>
        ) : (
          displayedMessages.map((msg, idx) => {
            const isMine = msg.senderId === me.uid;
            const prevMsg = idx > 0 ? displayedMessages[idx - 1] : null;
            const dayKey = getDayKey(msg.createdAt);
            const prevDayKey = prevMsg ? getDayKey(prevMsg.createdAt) : '';
            const showDateSeparator = idx === 0 || dayKey !== prevDayKey;

            const isGroupedWithPrev =
              !showDateSeparator &&
              prevMsg &&
              prevMsg.senderId === msg.senderId &&
              prevMsg.type !== 'nudge' &&
              msg.type !== 'nudge' &&
              Math.abs(
                (msg.createdAt?.toMillis?.() ?? 0) - (prevMsg.createdAt?.toMillis?.() ?? 0)
              ) < 180_000;

            const isHighlighted = highlightedId === msg.id;
            const isStarred = (msg.starredBy ?? []).includes(me.uid);

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  messageRefs.current[msg.id] = el;
                }}
                className={`${idx === 0 ? '' : isGroupedWithPrev ? 'mt-1.5' : 'mt-3.5'} rounded-xl transition-colors duration-500 ${
                  isHighlighted ? 'bg-amber-400/20 dark:bg-amber-400/15 -mx-1.5 px-1.5 py-1' : ''
                }`}
              >
                {showDateSeparator && (
                  <div className="my-3 flex items-center justify-center">
                    <span className="px-3 py-0.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                      {formatDayLabel(msg.createdAt)}
                    </span>
                  </div>
                )}

                {/* SOFT DELETED MESSAGE */}
                {msg.isDeleted ? (
                  <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div className="max-w-[85%] rounded-xl px-3.5 py-2 text-xs italic border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] text-[#6B655E] dark:text-[#A8A095] inline-flex items-center gap-1.5">
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isMine ? 'Eliminaste este mensaje' : 'Este mensaje fue eliminado'}
                      </span>
                    </div>
                  </div>
                ) : msg.type === 'nudge' ? (
                  /* NUDGE MESSAGE */
                  <div className="group flex items-start gap-1">
                    <div className="flex-1 py-2 px-3.5 rounded-xl border border-[#9F1239]/20 bg-[#9F1239]/5 dark:bg-[#9F1239]/10 text-center">
                      {msg.replyToId && msg.replyToText && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage(msg.replyToId!)}
                          className="mb-1.5 w-full text-left px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#141210]/70 border border-[#9F1239]/20 text-[11px] cursor-pointer"
                        >
                          <span className="font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                            {msg.replyToSender}
                          </span>
                          <p className="truncate text-[#6B655E] dark:text-[#A8A095]">
                            {msg.replyToText}
                          </p>
                        </button>
                      )}
                      <span className="text-xl">{NUDGE_EMOJI_MAP[msg.nudgeKind] || '❤️'}</span>
                      <p className="text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] mt-0.5">
                        {msg.senderName} envió un{' '}
                        <strong>
                          {(NUDGES.find((n) => n.kind === msg.nudgeKind)?.label || 'cariño').toLowerCase()}
                        </strong>
                        {msg.createdAt ? (
                          <span className="text-[#6B655E] dark:text-[#A8A095] font-normal ml-1.5 tabular-nums">
                            {formatTime(msg.createdAt)}
                          </span>
                        ) : null}
                      </p>
                      {msg.text && (
                        <p className="mt-1 text-xs text-[#6B655E] dark:text-[#A8A095] italic">
                          «{renderHighlightedText(msg.text, searchQuery)}»
                        </p>
                      )}
                      <div className="mt-1 flex items-center justify-center gap-1.5">
                        {msg.pinned && <Pin className="w-3 h-3 text-[#1E3A8A] dark:text-[#93C5FD]" />}
                        {isStarred && <Star className="w-3 h-3 fill-amber-400 text-amber-500" />}
                        {isMine && renderReceipt(msg)}
                      </div>
                      {renderReactionsRow(msg, false)}
                    </div>
                    {renderActionTrigger(msg)}
                  </div>
                ) : msg.type === 'verse_ref' ? (
                  /* VERSE REFERENCE MESSAGE */
                  <div className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`flex items-start gap-1 max-w-[92%] ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToVerse(msg.refBookId, msg.refChapter, msg.refVerse)
                        }
                        className="text-left rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] p-3 hover:border-[#1E3A8A]/40 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
                          <span className="tabular-nums">
                            {msg.refBookName} {msg.refChapter}:{msg.refVerse}
                          </span>
                          <ArrowRight className="w-3 h-3" />
                        </div>
                        <p className="mt-1 font-serif text-xs text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                          «{renderHighlightedText(msg.text, searchQuery)}»
                        </p>
                        <p className="mt-1.5 text-[10px] text-[#6B655E] dark:text-[#A8A095] tabular-nums flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1">
                            {msg.pinned && (
                              <Pin className="w-2.5 h-2.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                            )}
                            {isStarred && (
                              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                            )}
                            {msg.senderName} · {formatTime(msg.createdAt)}
                          </span>
                          {renderReceipt(msg)}
                        </p>
                      </button>
                      {renderActionTrigger(msg)}
                    </div>
                    {renderReactionsRow(msg, isMine)}
                  </div>
                ) : (
                  /* STANDARD TEXT MESSAGE */
                  <div className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`flex items-start gap-1 max-w-[92%] ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          isMine
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-[#F3EFE6] dark:bg-[#24201C] text-[#1C1917] dark:text-[#EAE5DC]'
                        }`}
                      >
                        {/* Quoted Reply Block inside Bubble */}
                        {msg.replyToId && msg.replyToText && (
                          <button
                            type="button"
                            onClick={() => jumpToMessage(msg.replyToId!)}
                            className={`mb-2 w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                              isMine
                                ? 'bg-white/15 hover:bg-white/20 text-white'
                                : 'bg-white/80 dark:bg-[#191613] hover:bg-white dark:hover:bg-[#141210] border border-[#E5DFD3] dark:border-[#2E2924]'
                            }`}
                          >
                            <p
                              className={`text-[10px] font-semibold ${
                                isMine ? 'text-[#BFDBFE]' : 'text-[#1E3A8A] dark:text-[#93C5FD]'
                              }`}
                            >
                              {msg.replyToSender}
                            </p>
                            <p className="truncate opacity-85">{msg.replyToText}</p>
                          </button>
                        )}

                        {editingId === msg.id ? (
                          <div className="space-y-2 min-w-[200px]">
                            <textarea
                              rows={2}
                              maxLength={1000}
                              autoFocus
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSaveEdit(msg.id);
                                } else if (e.key === 'Escape') {
                                  setEditingId(null);
                                }
                              }}
                              className="w-full rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#1C1917] focus:outline-none resize-none"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2 py-1 rounded text-[11px] bg-white/15 hover:bg-white/25 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={savingEdit || !editingText.trim()}
                                onClick={() => void handleSaveEdit(msg.id)}
                                className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white text-[#1E3A8A] hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        ) : msg.type === 'audio' ? (
                          <AudioMessagePlayer
                            src={msg.audioData || ''}
                            durationSec={msg.audioDurationSec}
                            isMine={isMine}
                          />
                        ) : (
                          <p className="whitespace-pre-wrap break-words">
                            {renderHighlightedText(msg.text, searchQuery)}
                          </p>
                        )}
                      </div>

                      {editingId !== msg.id && renderActionTrigger(msg)}
                    </div>

                    {renderReactionsRow(msg, isMine)}

                    <span className="mt-1 text-[10px] text-[#6B655E] dark:text-[#A8A095] tabular-nums inline-flex items-center gap-1">
                      {msg.pinned && (
                        <Pin className="w-2.5 h-2.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                      )}
                      {isStarred && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />}
                      {msg.senderName.split(' ')[0]} · {formatTime(msg.createdAt)}
                      {msg.isEdited && <span className="italic opacity-80">· editado</span>}
                      {renderReceipt(msg)}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Scroll-to-Bottom Floating Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Bajar al final del chat"
          className="absolute right-4 bottom-36 z-20 px-2.5 py-2 rounded-full border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-lg text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] flex items-center gap-1 cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
          {unreadChatCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums">
              {unreadChatCount}
            </span>
          )}
        </button>
      )}

      {/* Live Typing Indicator */}
      {partner && partnerTyping === 'chat' && (
        <div className="px-4 py-1.5 border-t border-[#E5DFD3]/60 dark:border-[#2E2924]/60 bg-[#FBF9F5]/80 dark:bg-[#141210]/80 flex items-center gap-2 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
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

      {/* Composer Area */}
      <div className="p-3 border-t border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-2 relative">
        {/* Reply Preview Strip */}
        {replyTo && (
          <div className="px-3 py-2 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD] flex items-center gap-1">
                <Reply className="w-3 h-3" />
                Respondiendo a {replyTo.senderName.split(' ')[0]}
              </p>
              <p className="text-xs text-[#6B655E] dark:text-[#A8A095] truncate">{replyTo.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancelar respuesta"
              className="p-1 rounded hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] text-[#6B655E] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Affectionate Nudges */}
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

        {/* Emoji Picker Portal */}
        {emojiPickerOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              data-chat-popover="true"
              style={emojiPickerStyle}
              className="z-[70] p-2 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-xl grid grid-cols-6 gap-1 overflow-y-auto"
            >
              {COMPOSER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleInsertEmoji(emoji)}
                  className="w-8 h-8 rounded-lg text-lg flex items-center justify-center hover:bg-[#F3EFE6] dark:hover:bg-[#2A2520] cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>,
            document.body
          )}

        {renderActiveMessageMenuPortal()}

        {recordError && (
          <div className="px-3 py-1.5 rounded-lg bg-[#9F1239]/10 text-[#9F1239] dark:text-[#FDA4AF] text-xs flex items-center justify-between gap-2">
            <span>{recordError}</span>
            <button
              type="button"
              onClick={() => setRecordError('')}
              className="p-0.5 hover:opacity-75 cursor-pointer"
              aria-label="Cerrar error de audio"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer: Voice Recording / Preview OR Textarea + Mic / Send */}
        {recordingState === 'recording' ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#9F1239]/40 bg-white dark:bg-[#1E1B18] px-3 py-2">
            <button
              type="button"
              onClick={cancelRecording}
              aria-label="Cancelar nota de voz"
              className="p-2 rounded-lg text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/10 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-xs font-medium tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#9F1239] animate-pulse" />
              <span>Grabando</span>
              <span className="text-[#6B655E] dark:text-[#A8A095]">
                {formatAudioClock(recordSeconds)} / {formatAudioClock(MAX_AUDIO_SECONDS)}
              </span>
            </div>

            <button
              type="button"
              onClick={stopRecording}
              aria-label="Detener grabación"
              className="px-3 py-2 rounded-lg bg-[#9F1239] text-white text-xs font-medium hover:bg-[#9F1239]/90 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Listo</span>
            </button>
          </div>
        ) : recordingState === 'preview' ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] px-2.5 py-2">
            <button
              type="button"
              onClick={cancelRecording}
              aria-label="Descartar nota de voz"
              className="p-2 rounded-lg text-[#6B655E] hover:text-[#9F1239] hover:bg-[#9F1239]/10 cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0 text-[#1C1917] dark:text-[#EAE5DC]">
              <AudioMessagePlayer
                src={recordedUrl}
                durationSec={recordSeconds}
                isMine={false}
              />
            </div>

            <button
              type="button"
              disabled={sendingChat}
              onClick={() => void handleSendVoiceNote()}
              aria-label="Enviar nota de voz"
              className="p-2.5 rounded-xl bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSendText(e)} className="flex items-end gap-2">
            <div className="flex-1 flex items-end gap-1 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] px-2 py-1.5 focus-within:ring-2 focus-within:ring-[#1E3A8A]/35">
              <button
                ref={emojiTriggerRef}
                type="button"
                data-chat-popover="true"
                onClick={() => {
                  setActiveMenuId(null);
                  setEmojiPickerOpen((prev) => !prev);
                }}
                aria-label="Insertar emoji"
                aria-expanded={emojiPickerOpen}
                title="Insertar emoji"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                  emojiPickerOpen
                    ? 'text-[#1E3A8A] dark:text-[#93C5FD] bg-[#1E3A8A]/10'
                    : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>
              <textarea
                ref={textareaRef}
                rows={1}
                maxLength={1000}
                value={chatText}
                onChange={(e) => {
                  const next = e.target.value;
                  setChatText(next);
                  onTypingActivity(next.trim() ? 'chat' : '');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendText();
                  }
                }}
                onBlur={() => onTypingActivity('')}
                placeholder="Escribe un mensaje o graba audio..."
                className="flex-1 bg-transparent text-sm py-1 px-1 focus:outline-none resize-none max-h-28 leading-snug"
              />
            </div>

            {chatText.trim() ? (
              <button
                type="submit"
                disabled={sendingChat}
                aria-label="Enviar mensaje"
                className="p-2.5 rounded-xl bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={sendingChat}
                onClick={() => void startRecording()}
                aria-label="Grabar nota de voz"
                title="Grabar nota de voz (máx. 45s)"
                className="p-2.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
