import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { BookOpen, LogOut, MessageCircle, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthOnboarding } from './components/AuthOnboarding';
import { BibleReader } from './components/BibleReader';
import { BookNavigatorModal } from './components/BookNavigatorModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  LiveOverlays,
  type ActiveNudge,
  type LiveToastItem,
} from './components/LiveOverlays';
import {
  NotificationMenu,
  type NotificationFeedItem,
} from './components/NotificationMenu';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PartnerSidebar, type SidebarTab } from './components/PartnerSidebar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { getBookById } from './data/bibleBooks';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signOutUser,
} from './firebase';
import { fetchChapter } from './services/bibleApi';
import {
  acknowledgeVerseAlert,
  ensureUserProfile,
  markChatAsSeen,
  sendPresenceHeartbeat,
  toggleChapterRead,
  updateReadingPosition,
  updateTypingState,
} from './services/coupleStore';
import type {
  Annotation,
  BibleVerse,
  BookProgress,
  ChatMessage,
  Debate,
  Space,
  SpaceMember,
  TypingContext,
  VerseAlert,
} from './types';
import { playGentleChime } from './utils/soundChime';

function formatShortTime(ts?: { toMillis?: () => number; toDate?: () => Date }): string {
  if (!ts?.toDate) return '';
  return ts.toDate().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeSpaceId, setActiveSpaceId] = useState<string>('');
  const [profileLoading, setProfileLoading] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('senda_dark') === '1';
    } catch {
      return false;
    }
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('senda_sound') !== '0';
    } catch {
      return true;
    }
  });

  const [browserNotifPermission, setBrowserNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('unirse') || '').toUpperCase().trim();
  }, []);

  // Space & cooperative state
  const [space, setSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [myProgressMap, setMyProgressMap] = useState<Record<number, number[]>>({});
  const [partnerProgressMap, setPartnerProgressMap] = useState<Record<number, number[]>>({});
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [debates, setDebates] = useState<Debate[]>([]);
  const [alerts, setAlerts] = useState<VerseAlert[]>([]);

  // Bible reader local view state
  const [bookId, setBookId] = useState<number>(19);
  const [chapter, setChapter] = useState<number>(23);
  const [focusVerse, setFocusVerse] = useState<number | null>(null);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [loadingVerses, setLoadingVerses] = useState<boolean>(false);
  const [versesError, setVersesError] = useState<string>('');
  const initializedFromMemberRef = useRef(false);

  // Navigation & Sidebar UI state
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('chat');
  const [selectedDebateId, setSelectedDebateId] = useState<string | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  // Ephemeral nudge, live toasts & notification read cursor
  const [activeNudge, setActiveNudge] = useState<ActiveNudge | null>(null);
  const [toasts, setToasts] = useState<LiveToastItem[]>([]);
  const [lastClearedNotifMs, setLastClearedNotifMs] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('senda_notif_seen') || '0');
    } catch {
      return 0;
    }
  });
  const [typingTick, setTypingTick] = useState<number>(0);

  const seenNudgesRef = useRef<Set<string>>(new Set());
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenAnnIdsRef = useRef<Set<string>>(new Set());
  const seenDebateIdsRef = useRef<Set<string>>(new Set());
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const ackedSentAlertsRef = useRef<Set<string>>(new Set());

  const initMsgDoneRef = useRef(false);
  const initAnnDoneRef = useRef(false);
  const initDebateDoneRef = useRef(false);
  const initAlertDoneRef = useRef(false);

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('senda_dark', darkMode ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem('senda_sound', soundEnabled ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [soundEnabled]);

  const pushToast = useCallback((toast: LiveToastItem) => {
    setToasts((prev) => [...prev.slice(-2), toast]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 6000);
  }, []);

  const fireBrowserNotification = useCallback((title: string, body: string) => {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted' &&
      document.hidden
    ) {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore platform restrictions
      }
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setActiveSpaceId('');
        setSpace(null);
        setMembers([]);
        initializedFromMemberRef.current = false;
        initMsgDoneRef.current = false;
        initAnnDoneRef.current = false;
        initDebateDoneRef.current = false;
        initAlertDoneRef.current = false;
        return;
      }
      setProfileLoading(true);
      try {
        const profile = await ensureUserProfile(nextUser);
        setActiveSpaceId(profile.activeSpaceId || '');
      } finally {
        setProfileLoading(false);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? '';
  const me = useMemo(() => members.find((m) => m.uid === uid) ?? null, [members, uid]);
  const partner = useMemo(() => members.find((m) => m.uid !== uid) ?? null, [members, uid]);

  // Subscribe to space document
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}`;
    const unsub = onSnapshot(
      doc(db, 'spaces', activeSpaceId),
      (snap) => {
        if (snap.exists()) {
          setSpace(snap.data() as Space);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Subscribe to space members
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/members`;
    const q = query(collection(db, path), limit(2));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SpaceMember);
        setMembers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Auto-expire partner typing indicator if older than 8s
  useEffect(() => {
    if (!partner?.typingState) return;
    const timer = window.setInterval(() => {
      setTypingTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [partner?.typingState]);

  const partnerTyping: TypingContext = useMemo(() => {
    void typingTick;
    if (!partner?.typingState) return '';
    const ts = partner.typingUpdatedAt?.toMillis?.() ?? 0;
    if (ts > 0 && Date.now() - ts > 8000) return '';
    return partner.typingState;
  }, [partner?.typingState, partner?.typingUpdatedAt, typingTick]);

  // Initialize reader position once from my saved Cloud reading position
  useEffect(() => {
    if (me && !initializedFromMemberRef.current) {
      initializedFromMemberRef.current = true;
      setBookId(me.currentBookId || 19);
      setChapter(me.currentChapter || 23);
      setFocusVerse(me.currentVerse || null);
    }
  }, [me]);

  // Subscribe to my progress & partner's progress
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/members/${uid}/progress`;
    const unsub = onSnapshot(
      query(collection(db, path), limit(66)),
      (snap) => {
        const map: Record<number, number[]> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as BookProgress;
          map[data.bookId] = data.chapters;
        });
        setMyProgressMap(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  const partnerUid = partner?.uid ?? '';
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId || !partnerUid) {
      setPartnerProgressMap({});
      return;
    }
    const path = `spaces/${activeSpaceId}/members/${partnerUid}/progress`;
    const unsub = onSnapshot(
      query(collection(db, path), limit(66)),
      (snap) => {
        const map: Record<number, number[]> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as BookProgress;
          map[data.bookId] = data.chapters;
        });
        setPartnerProgressMap(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, partnerUid]);

  // Live navigation ref for toast actions
  const navigateToastRef = useRef<(b: number, c: number, v?: number) => void>(() => {});
  const sidebarTabRef = useRef<SidebarTab>(sidebarTab);
  sidebarTabRef.current = sidebarTab;
  const mobilePanelRef = useRef<boolean>(mobilePanelOpen);
  mobilePanelRef.current = mobilePanelOpen;

  // Subscribe to shared annotations
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/annotations`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Annotation);
        setAnnotations(list);

        if (!initAnnDoneRef.current) {
          list.forEach((a) => seenAnnIdsRef.current.add(a.id));
          initAnnDoneRef.current = true;
          return;
        }

        for (const ann of list) {
          if (!seenAnnIdsRef.current.has(ann.id)) {
            seenAnnIdsRef.current.add(ann.id);
            if (ann.authorId !== uid) {
              if (soundEnabledRef.current) playGentleChime('message');
              const refLabel = `${ann.bookName} ${ann.chapter}:${ann.verse}`;
              pushToast({
                id: `ann_${ann.id}`,
                kind: 'annotation',
                title: `${ann.authorName} anotó ${refLabel}`,
                body: ann.note || 'Subrayó este versículo.',
                actionLabel: 'Ir al versículo',
                onAction: () => navigateToastRef.current(ann.bookId, ann.chapter, ann.verse),
              });
              fireBrowserNotification(`Nota en ${refLabel}`, `${ann.authorName}: ${ann.note || 'Nuevo subrayado'}`);
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, pushToast, fireBrowserNotification]);

  // Subscribe to chat messages & detect new nudges / messages
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/messages`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        const ordered = snap.docs.map((d) => d.data() as ChatMessage).reverse();
        setMessages(ordered);

        if (!initMsgDoneRef.current) {
          ordered.forEach((m) => seenMsgIdsRef.current.add(m.id));
          initMsgDoneRef.current = true;
          // Still animate a nudge if it arrived just seconds before load
          const nowInit = Date.now();
          for (let i = ordered.length - 1; i >= 0; i--) {
            const msg = ordered[i];
            if (msg.type === 'nudge' && msg.senderId !== uid && msg.nudgeKind) {
              const tsMs = msg.createdAt?.toMillis?.() ?? 0;
              if (tsMs > 0 && nowInit - tsMs < 10_000 && !seenNudgesRef.current.has(msg.id)) {
                seenNudgesRef.current.add(msg.id);
                setActiveNudge({
                  id: msg.id,
                  senderName: msg.senderName,
                  nudgeKind: msg.nudgeKind,
                  text: msg.text,
                });
                break;
              }
            }
          }
          return;
        }

        const isDesktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
        const chatVisibleNow =
          !document.hidden &&
          sidebarTabRef.current === 'chat' &&
          (isDesktop || mobilePanelRef.current);

        for (const msg of ordered) {
          if (!seenMsgIdsRef.current.has(msg.id)) {
            seenMsgIdsRef.current.add(msg.id);
            if (msg.senderId !== uid) {
              if (msg.type === 'nudge' && msg.nudgeKind) {
                seenNudgesRef.current.add(msg.id);
                setActiveNudge({
                  id: msg.id,
                  senderName: msg.senderName,
                  nudgeKind: msg.nudgeKind,
                  text: msg.text,
                });
                if (soundEnabledRef.current) playGentleChime('nudge');
                fireBrowserNotification(`${msg.senderName} te envió cariño`, msg.text || 'Abre Senda Juntos');
              } else {
                if (soundEnabledRef.current) playGentleChime('message');
                if (!chatVisibleNow) {
                  pushToast({
                    id: `msg_${msg.id}`,
                    kind: 'message',
                    title:
                      msg.type === 'verse_ref'
                        ? `${msg.senderName} compartió ${msg.refBookName} ${msg.refChapter}:${msg.refVerse}`
                        : `Mensaje de ${msg.senderName}`,
                    body: msg.text,
                    actionLabel: msg.type === 'verse_ref' ? 'Ir al versículo' : 'Abrir chat',
                    onAction: () => {
                      if (msg.type === 'verse_ref') {
                        navigateToastRef.current(msg.refBookId, msg.refChapter, msg.refVerse);
                      } else {
                        setSidebarTab('chat');
                        setMobilePanelOpen(true);
                      }
                    },
                  });
                }
                fireBrowserNotification(`Mensaje de ${msg.senderName}`, msg.text);
              }
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, pushToast, fireBrowserNotification]);

  useEffect(() => {
    if (!activeNudge) return;
    const t = window.setTimeout(() => setActiveNudge(null), 3500);
    return () => window.clearTimeout(t);
  }, [activeNudge]);

  // Subscribe to verse debates
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/debates`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('updatedAt', 'desc'), limit(60)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Debate);
        setDebates(list);

        if (!initDebateDoneRef.current) {
          list.forEach((d) => seenDebateIdsRef.current.add(d.id));
          initDebateDoneRef.current = true;
          return;
        }

        for (const deb of list) {
          if (!seenDebateIdsRef.current.has(deb.id)) {
            seenDebateIdsRef.current.add(deb.id);
            if (deb.creatorId !== uid) {
              if (soundEnabledRef.current) playGentleChime('message');
              pushToast({
                id: `deb_${deb.id}`,
                kind: 'debate',
                title: `${deb.creatorName} abrió un debate`,
                body: `${deb.bookName} ${deb.chapter}:${deb.verse} · ${deb.topic}`,
                actionLabel: 'Abrir debate',
                onAction: () => {
                  setSelectedDebateId(deb.id);
                  setSidebarTab('debates');
                  setMobilePanelOpen(true);
                },
              });
              fireBrowserNotification(`Debate en ${deb.bookName} ${deb.chapter}:${deb.verse}`, deb.topic);
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, pushToast, fireBrowserNotification]);

  // Subscribe to quick verse alerts
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/alerts`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(15)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VerseAlert);
        setAlerts(list);

        if (!initAlertDoneRef.current) {
          list.forEach((a) => {
            seenAlertIdsRef.current.add(a.id);
            if (a.senderId === uid && a.acknowledged) {
              ackedSentAlertsRef.current.add(a.id);
            }
          });
          initAlertDoneRef.current = true;
          return;
        }

        for (const al of list) {
          // Incoming new urgent alert from partner
          if (!seenAlertIdsRef.current.has(al.id)) {
            seenAlertIdsRef.current.add(al.id);
            if (al.senderId !== uid && !al.acknowledged) {
              if (soundEnabledRef.current) playGentleChime('alert');
              fireBrowserNotification(
                `${al.senderName} te llama a ${al.bookName} ${al.chapter}:${al.verse}`,
                al.note || al.verseText
              );
            }
          }

          // Receipt when partner acknowledges an alert I sent
          if (
            al.senderId === uid &&
            al.acknowledged &&
            !ackedSentAlertsRef.current.has(al.id)
          ) {
            ackedSentAlertsRef.current.add(al.id);
            if (soundEnabledRef.current) playGentleChime('message');
            pushToast({
              id: `ack_${al.id}`,
              kind: 'alert_ack',
              title: 'Aviso visto por tu pareja',
              body: `Ya abrió ${al.bookName} ${al.chapter}:${al.verse}`,
            });
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, pushToast, fireBrowserNotification]);

  // Presence heartbeat & visibility sync
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId || !me) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void sendPresenceHeartbeat(activeSpaceId, uid, true);
      }
    }, 45_000);

    const onVisibility = () => {
      void sendPresenceHeartbeat(
        activeSpaceId,
        uid,
        document.visibilityState === 'visible'
      );
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authReady, uid, activeSpaceId, me]);

  // Fetch Bible chapter text
  const translation = me?.translation ?? 'RV1960';
  useEffect(() => {
    if (!activeSpaceId) return;
    let cancelled = false;
    setLoadingVerses(true);
    setVersesError('');
    fetchChapter(translation, bookId, chapter)
      .then((data) => {
        if (!cancelled) setVerses(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setVersesError(
            err instanceof Error ? err.message : 'No se pudo cargar este capítulo.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingVerses(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSpaceId, translation, bookId, chapter]);

  // Debounced sync of live reading position to Firestore
  const lastSyncedPosRef = useRef('');
  const syncReadingState = useCallback(
    (nextBook: number, nextChapter: number, nextVerse: number) => {
      if (!activeSpaceId || !uid || !me) return;
      const sig = `${nextBook}:${nextChapter}:${nextVerse}`;
      if (lastSyncedPosRef.current === sig) return;
      lastSyncedPosRef.current = sig;
      void updateReadingPosition(activeSpaceId, uid, nextBook, nextChapter, nextVerse, true);
    },
    [activeSpaceId, uid, me]
  );

  const navigateTimerRef = useRef<number | null>(null);
  const handleNavigate = useCallback(
    (nextBookId: number, nextChapter: number, nextVerse = 1) => {
      setBookId(nextBookId);
      setChapter(nextChapter);
      setFocusVerse(nextVerse);
      if (navigateTimerRef.current) window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = window.setTimeout(() => {
        syncReadingState(nextBookId, nextChapter, nextVerse);
      }, 400);
    },
    [syncReadingState]
  );

  navigateToastRef.current = handleNavigate;

  const handleVerseFocus = useCallback(
    (verseNum: number) => {
      if (navigateTimerRef.current) window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = window.setTimeout(() => {
        syncReadingState(bookId, chapter, verseNum);
      }, 450);
    },
    [bookId, chapter, syncReadingState]
  );

  // Throttled live typing activity emitter
  const lastTypingSentRef = useRef<{ ctx: TypingContext; at: number }>({ ctx: '', at: 0 });
  const typingClearTimerRef = useRef<number | null>(null);

  const handleTypingActivity = useCallback(
    (ctx: TypingContext) => {
      if (!activeSpaceId || !uid || !me) return;

      if (typingClearTimerRef.current) {
        window.clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }

      const now = Date.now();
      if (ctx === '') {
        if (lastTypingSentRef.current.ctx !== '') {
          lastTypingSentRef.current = { ctx: '', at: now };
          void updateTypingState(activeSpaceId, uid, '');
        }
        return;
      }

      if (
        lastTypingSentRef.current.ctx !== ctx ||
        now - lastTypingSentRef.current.at > 3500
      ) {
        lastTypingSentRef.current = { ctx, at: now };
        void updateTypingState(activeSpaceId, uid, ctx);
      }

      typingClearTimerRef.current = window.setTimeout(() => {
        if (lastTypingSentRef.current.ctx !== '') {
          lastTypingSentRef.current = { ctx: '', at: Date.now() };
          void updateTypingState(activeSpaceId, uid, '');
        }
      }, 4500);
    },
    [activeSpaceId, uid, me]
  );

  // Edge-triggered chat read receipt updater
  const lastMarkedSeenAtRef = useRef<number>(0);
  const handleMarkChatSeen = useCallback(() => {
    if (!activeSpaceId || !uid || !me) return;
    if (document.visibilityState !== 'visible') return;
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
    if (!isDesktop && !mobilePanelRef.current) return;

    const latestPartnerMsg = [...messages].reverse().find((m) => m.senderId !== uid);
    const latestPartnerMs = latestPartnerMsg?.createdAt?.toMillis?.() ?? 0;
    const myLastSeenMs = me.lastSeenChatAt?.toMillis?.() ?? 0;

    if (
      latestPartnerMs > myLastSeenMs &&
      Date.now() - lastMarkedSeenAtRef.current > 1500
    ) {
      lastMarkedSeenAtRef.current = Date.now();
      void markChatAsSeen(activeSpaceId, uid);
    }
  }, [activeSpaceId, uid, me, messages]);

  const currentBook = getBookById(bookId);
  const myBookChapters = myProgressMap[bookId] ?? [];
  const isChapterRead = myBookChapters.includes(chapter);

  const totalMyChaptersRead = useMemo(
    () => Object.values(myProgressMap).reduce((sum, arr) => sum + arr.length, 0),
    [myProgressMap]
  );

  const handleToggleChapterRead = async () => {
    if (!space || !me) return;
    await toggleChapterRead(
      space.id,
      me.uid,
      bookId,
      chapter,
      myBookChapters,
      totalMyChaptersRead
    );
  };

  const pendingAlert = useMemo(
    () => alerts.find((a) => !a.acknowledged && a.senderId !== uid) ?? null,
    [alerts, uid]
  );

  const latestSentAlert = useMemo(() => {
    const mine = alerts.find((a) => a.senderId === uid);
    if (!mine) return null;
    const ts = mine.createdAt?.toMillis?.() ?? Date.now();
    if (Date.now() - ts > 15 * 60_000) return null;
    return mine;
  }, [alerts, uid]);

  const unreadChatCount = useMemo(() => {
    const seenMs = me?.lastSeenChatAt?.toMillis?.() ?? 0;
    return messages.filter(
      (m) => !m.isDeleted && m.senderId !== uid && (m.createdAt?.toMillis?.() ?? 0) > seenMs
    ).length;
  }, [messages, uid, me?.lastSeenChatAt]);

  const notificationFeed: NotificationFeedItem[] = useMemo(() => {
    const items: Array<NotificationFeedItem & { sortMs: number }> = [];

    alerts
      .filter((a) => a.senderId !== uid)
      .slice(0, 6)
      .forEach((a) => {
        const ms = a.createdAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_al_${a.id}`,
          kind: 'alert',
          title: `${a.senderName} te envió un aviso`,
          subtitle: `${a.bookName} ${a.chapter}:${a.verse} · ${a.note || a.verseText}`,
          timeLabel: formatShortTime(a.createdAt),
          unread: !a.acknowledged || ms > lastClearedNotifMs,
          sortMs: ms,
          onSelect: () => {
            handleNavigate(a.bookId, a.chapter, a.verse);
            if (!a.acknowledged && space) {
              void acknowledgeVerseAlert(space.id, a.id);
            }
          },
        });
      });

    messages
      .filter((m) => m.senderId !== uid && !m.isDeleted)
      .slice(-8)
      .forEach((m) => {
        const ms = m.createdAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_msg_${m.id}`,
          kind: 'message',
          title:
            m.type === 'nudge'
              ? `${m.senderName} te envió cariño`
              : m.type === 'verse_ref'
                ? `${m.senderName} citó ${m.refBookName} ${m.refChapter}:${m.refVerse}`
                : `Mensaje de ${m.senderName}`,
          subtitle: m.text || 'Gesto enviado en el chat',
          timeLabel: formatShortTime(m.createdAt),
          unread: ms > Math.max(me?.lastSeenChatAt?.toMillis?.() ?? 0, lastClearedNotifMs),
          sortMs: ms,
          onSelect: () => {
            if (m.type === 'verse_ref') {
              handleNavigate(m.refBookId, m.refChapter, m.refVerse);
            } else {
              setSidebarTab('chat');
              setMobilePanelOpen(true);
            }
          },
        });
      });

    annotations
      .filter((a) => a.authorId !== uid)
      .slice(0, 6)
      .forEach((a) => {
        const ms = a.createdAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_ann_${a.id}`,
          kind: 'annotation',
          title: `${a.authorName} anotó ${a.bookName} ${a.chapter}:${a.verse}`,
          subtitle: a.note || a.verseText,
          timeLabel: formatShortTime(a.createdAt),
          unread: ms > lastClearedNotifMs,
          sortMs: ms,
          onSelect: () => handleNavigate(a.bookId, a.chapter, a.verse),
        });
      });

    debates
      .filter((d) => d.creatorId !== uid)
      .slice(0, 5)
      .forEach((d) => {
        const ms = d.updatedAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_deb_${d.id}`,
          kind: 'debate',
          title: `Debate en ${d.bookName} ${d.chapter}:${d.verse}`,
          subtitle: d.topic,
          timeLabel: formatShortTime(d.updatedAt),
          unread: ms > lastClearedNotifMs,
          sortMs: ms,
          onSelect: () => {
            setSelectedDebateId(d.id);
            setSidebarTab('debates');
            setMobilePanelOpen(true);
          },
        });
      });

    return items.sort((a, b) => b.sortMs - a.sortMs).slice(0, 20);
  }, [
    alerts,
    messages,
    annotations,
    debates,
    uid,
    lastClearedNotifMs,
    me?.lastSeenChatAt,
    space,
    handleNavigate,
  ]);

  const totalUnreadNotifications = useMemo(
    () => notificationFeed.filter((i) => i.unread).length,
    [notificationFeed]
  );

  // Sync tab title with unread notifications when tab is hidden
  useEffect(() => {
    const baseTitle = 'Senda Juntos — Lectura Bíblica Cooperativa';
    if (totalUnreadNotifications > 0) {
      document.title = `(${totalUnreadNotifications}) ${baseTitle}`;
    } else {
      document.title = baseTitle;
    }
  }, [totalUnreadNotifications]);

  const handleMarkAllNotifsRead = () => {
    const now = Date.now();
    setLastClearedNotifMs(now);
    try {
      localStorage.setItem('senda_notif_seen', String(now));
    } catch {
      // Ignore storage error
    }
    if (activeSpaceId && uid) {
      void markChatAsSeen(activeSpaceId, uid);
    }
  };

  const handleRequestBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setBrowserNotifPermission(perm);
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF9F5] dark:bg-[#141210]">
        <div className="text-center">
          <p className="font-display text-3xl font-semibold">Senda Juntos</p>
          <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095]">
            Preparando tu espacio de lectura...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !activeSpaceId) {
    return (
      <AuthOnboarding
        user={user}
        initialJoinCode={initialJoinCode}
        onSpaceReady={(id) => {
          setActiveSpaceId(id);
          if (window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  if (!space || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF9F5] dark:bg-[#141210]">
        <div className="text-center">
          <p className="font-display text-2xl font-semibold">Sincronizando lectura en vivo...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#FBF9F5] dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC]">
      <LiveOverlays
        pendingAlert={pendingAlert}
        activeNudge={activeNudge}
        toasts={toasts}
        onJumpToAlert={(alert) => {
          handleNavigate(alert.bookId, alert.chapter, alert.verse);
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onDismissAlert={(alert) => {
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onDismissNudge={() => setActiveNudge(null)}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Clean 3-Zone Top Bar */}
      <header className="border-b border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-element wordmark */}
        <span className="font-display text-2xl font-semibold tracking-tight whitespace-nowrap shrink-0">
          Senda Juntos
        </span>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#6B655E] dark:text-[#A8A095]">
          <button
            type="button"
            onClick={() => setNavigatorOpen(true)}
            className="hover:text-[#1C1917] dark:hover:text-[#EAE5DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Libros y búsqueda
          </button>
          <button
            type="button"
            onClick={() =>
              handleNavigate(me.bookmarkBookId, me.bookmarkChapter, me.bookmarkVerse)
            }
            className="hover:text-[#1C1917] dark:hover:text-[#EAE5DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Mi marcador
          </button>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="inline-flex items-center gap-1.5 hover:text-[#1C1917] dark:hover:text-[#EAE5DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {darkMode ? 'Modo día' : 'Modo noche'}
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 hover:text-[#1C1917] dark:hover:text-[#EAE5DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Salir
          </button>
        </nav>

        {/* Zone 3: Primary Action & Notification Center */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compactOnMobile />
          <NotificationMenu
            items={notificationFeed}
            unreadCount={totalUnreadNotifications}
            soundEnabled={soundEnabled}
            browserNotifPermission={browserNotifPermission}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            onRequestBrowserNotif={() => void handleRequestBrowserNotif()}
            onMarkAllRead={handleMarkAllNotifsRead}
          />

          <button
            type="button"
            onClick={() => setNavigatorOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            <BookOpen className="w-3.5 h-3.5" />
            {currentBook.shortName} {chapter}
          </button>

          <button
            type="button"
            onClick={() => setMobilePanelOpen(true)}
            className="relative lg:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
            Pareja
            {unreadChatCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums">
                {unreadChatCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <BibleReader
          space={space}
          me={me}
          partner={partner}
          bookId={bookId}
          chapter={chapter}
          focusVerse={focusVerse}
          verses={verses}
          loadingVerses={loadingVerses}
          versesError={versesError}
          isChapterRead={isChapterRead}
          annotations={annotations}
          debates={debates}
          latestSentAlert={latestSentAlert}
          partnerTyping={partnerTyping}
          onTypingActivity={handleTypingActivity}
          onNavigate={handleNavigate}
          onVerseFocus={handleVerseFocus}
          onToggleChapterRead={() => void handleToggleChapterRead()}
          onOpenDebateInSidebar={(debateId) => {
            setSelectedDebateId(debateId);
            setSidebarTab('debates');
            setMobilePanelOpen(true);
          }}
          onOpenChatSidebar={() => {
            setSidebarTab('chat');
            setMobilePanelOpen(true);
          }}
        />

        {/* Desktop Sidebar */}
        <div className="hidden lg:flex h-full">
          <PartnerSidebar
            space={space}
            me={me}
            partner={partner}
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            selectedDebateId={selectedDebateId}
            onSelectDebate={setSelectedDebateId}
            messages={messages}
            annotations={annotations}
            debates={debates}
            myProgressMap={myProgressMap}
            partnerProgressMap={partnerProgressMap}
            unreadChatCount={unreadChatCount}
            partnerTyping={partnerTyping}
            onTypingActivity={handleTypingActivity}
            onMarkChatSeen={handleMarkChatSeen}
            onNavigateToVerse={(b, c, v) => handleNavigate(b, c, v)}
          />
        </div>
      </div>

      {/* Mobile Companion Drawer */}
      {mobilePanelOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/50 flex justify-end">
          <div className="w-full max-w-md h-full bg-white dark:bg-[#191613] flex flex-col">
            <div className="px-4 py-3 border-b border-[#E5DFD3] dark:border-[#2E2924] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-display text-xl font-semibold">{space.name}</span>
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label="Cambiar tema"
                  className="p-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924]"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5DFD3] dark:border-[#2E2924]"
              >
                Volver a leer
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <PartnerSidebar
                space={space}
                me={me}
                partner={partner}
                activeTab={sidebarTab}
                onTabChange={setSidebarTab}
                selectedDebateId={selectedDebateId}
                onSelectDebate={setSelectedDebateId}
                messages={messages}
                annotations={annotations}
                debates={debates}
                myProgressMap={myProgressMap}
                partnerProgressMap={partnerProgressMap}
                unreadChatCount={unreadChatCount}
                partnerTyping={partnerTyping}
                onTypingActivity={handleTypingActivity}
                onMarkChatSeen={handleMarkChatSeen}
                onNavigateToVerse={(b, c, v) => {
                  handleNavigate(b, c, v);
                  setMobilePanelOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <BookNavigatorModal
        isOpen={navigatorOpen}
        onClose={() => setNavigatorOpen(false)}
        currentBookId={bookId}
        currentChapter={chapter}
        translation={translation}
        myProgressMap={myProgressMap}
        partnerProgressMap={partnerProgressMap}
        partnerName={partner?.displayName}
        onSelectChapter={(b, c, v) => handleNavigate(b, c, v ?? 1)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
