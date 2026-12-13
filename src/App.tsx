import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { MessageCircle, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthOnboarding } from './components/AuthOnboarding';
import { BibleReader } from './components/BibleReader';
import { BookNavigatorModal } from './components/BookNavigatorModal';
import { DailySummaryCard } from './components/DailySummaryCard';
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
import { OfflineDownloadModal } from './components/OfflineDownloadModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PartnerSidebar, type SidebarTab } from './components/PartnerSidebar';
import { SettingsMenu } from './components/SettingsMenu';
import { getBookById } from './data/bibleBooks';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signOutUser,
} from './firebase';
import { downloadOfflineChapters, fetchChapter } from './services/bibleApi';
import {
  acknowledgeVerseAlert,
  ensureUserProfile,
  markChatAsSeen,
  markMilestoneSeen,
  publishReadingMilestone,
  recordReadingActivity,
  sendChatMessage,
  sendPresenceHeartbeat,
  toggleChapterRead,
  toggleEntireBookRead,
  updateCoupleRequestStatus,
  updateMemberPreferences,
  updateReadingPosition,
  updateTypingState,
} from './services/coupleStore';
import { getOfflineCoverage } from './services/offlineBibleStore';
import type {
  AlmanacEntry,
  Annotation,
  BibleVerse,
  BookProgress,
  ChatMessage,
  CoupleRequest,
  Debate,
  ReadingMilestone,
  ReadingPlan,
  Space,
  SpaceMember,
  TranslationCode,
  TypingContext,
  VerseAlert,
} from './types';
import {
  buildDynamicMilestoneMessage,
  formatBurstDurationEs,
  toLocalDateStr,
} from './utils/readingStats';
import { playGentleChime } from './utils/soundChime';

const VALID_TRANSLATIONS: TranslationCode[] = ['RV1960', 'LBLA', 'NTV', 'PDT'];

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

  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const saved = localStorage.getItem('senda_font_scale');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
      return 'md';
    } catch {
      return 'md';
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
  const [milestones, setMilestones] = useState<ReadingMilestone[]>([]);
  const [almanacEntries, setAlmanacEntries] = useState<AlmanacEntry[]>([]);
  const [requests, setRequests] = useState<CoupleRequest[]>([]);
  const [plans, setPlans] = useState<ReadingPlan[]>([]);
  const [liveSessionSeconds, setLiveSessionSeconds] = useState(0);

  // Bible reader local view state
  const [bookId, setBookId] = useState<number>(19);
  const [chapter, setChapter] = useState<number>(23);
  const [focusVerse, setFocusVerse] = useState<number | null>(null);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [loadingVerses, setLoadingVerses] = useState<boolean>(false);
  const [versesError, setVersesError] = useState<string>('');
  const [compareVerses, setCompareVerses] = useState<BibleVerse[]>([]);
  const [loadingCompare, setLoadingCompare] = useState<boolean>(false);
  const initializedFromMemberRef = useRef(false);

  // Navigation, Offline & Daily Summary UI state
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlineCoverage, setOfflineCoverage] = useState<Record<number, number>>({});
  const [offlineCoverageTick, setOfflineCoverageTick] = useState(0);
  const [dailySummaryOpen, setDailySummaryOpen] = useState<boolean>(() => {
    try {
      const todayKey = `senda_summary_seen_${toLocalDateStr()}`;
      return localStorage.getItem(todayKey) !== '1';
    } catch {
      return false;
    }
  });
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('chat');
  const [selectedDebateId, setSelectedDebateId] = useState<string | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  // Ephemeral nudge, live toasts, dismissed notices & notification read cursor
  const [activeNudge, setActiveNudge] = useState<ActiveNudge | null>(null);
  const [toasts, setToasts] = useState<LiveToastItem[]>([]);
  const [dismissedMilestoneIds, setDismissedMilestoneIds] = useState<string[]>([]);
  const [dismissedRequestIds, setDismissedRequestIds] = useState<string[]>([]);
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
  const seenMilestoneIdsRef = useRef<Set<string>>(new Set());
  const seenRequestIdsRef = useRef<Set<string>>(new Set());
  const liveRequestIdsRef = useRef<Set<string>>(new Set());
  const ackedSentAlertsRef = useRef<Set<string>>(new Set());

  const initMsgDoneRef = useRef(false);
  const initAnnDoneRef = useRef(false);
  const initDebateDoneRef = useRef(false);
  const initAlertDoneRef = useRef(false);
  const initMilestoneDoneRef = useRef(false);
  const initRequestDoneRef = useRef(false);

  const pendingSecondsRef = useRef(0);
  const flushingActivityRef = useRef(false);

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

  useEffect(() => {
    try {
      localStorage.setItem('senda_font_scale', fontScale);
    } catch {
      // Ignore storage error
    }
  }, [fontScale]);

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
        setMilestones([]);
        setAlmanacEntries([]);
        setRequests([]);
        setPlans([]);
        setLiveSessionSeconds(0);
        pendingSecondsRef.current = 0;
        initializedFromMemberRef.current = false;
        initMsgDoneRef.current = false;
        initAnnDoneRef.current = false;
        initDebateDoneRef.current = false;
        initAlertDoneRef.current = false;
        initMilestoneDoneRef.current = false;
        initRequestDoneRef.current = false;
        liveRequestIdsRef.current.clear();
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
  const meRef = useRef<SpaceMember | null>(null);
  meRef.current = me;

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
                        : msg.type === 'audio'
                          ? `Nota de voz de ${msg.senderName}`
                          : `Mensaje de ${msg.senderName}`,
                    body:
                      msg.type === 'audio'
                        ? 'Te envió un audio en el chat'
                        : msg.text,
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
                fireBrowserNotification(
                  msg.type === 'audio'
                    ? `Nota de voz de ${msg.senderName}`
                    : `Mensaje de ${msg.senderName}`,
                  msg.type === 'audio' ? 'Escúchala en Senda Juntos' : msg.text
                );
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

  // Subscribe to reading milestones
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/milestones`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ReadingMilestone);
        setMilestones(list);

        if (!initMilestoneDoneRef.current) {
          list.forEach((m) => seenMilestoneIdsRef.current.add(m.id));
          initMilestoneDoneRef.current = true;
          return;
        }

        for (const mil of list) {
          if (!seenMilestoneIdsRef.current.has(mil.id)) {
            seenMilestoneIdsRef.current.add(mil.id);
            if (mil.actorId !== uid && !mil.seenByPartner) {
              if (soundEnabledRef.current) playGentleChime('message');
              fireBrowserNotification(`Hito de ${mil.actorName.split(' ')[0]}`, mil.message);
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, fireBrowserNotification]);

  // Subscribe to shared almanac
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/almanac`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('dateStr', 'desc'), limit(150)),
      (snap) => {
        setAlmanacEntries(snap.docs.map((d) => d.data() as AlmanacEntry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Subscribe to prayer & reading requests (distinguishing live arrival vs already pending on entry)
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/requests`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CoupleRequest);
        setRequests(list);

        if (!initRequestDoneRef.current) {
          list.forEach((r) => seenRequestIdsRef.current.add(r.id));
          initRequestDoneRef.current = true;
          return;
        }

        for (const req of list) {
          if (!seenRequestIdsRef.current.has(req.id)) {
            seenRequestIdsRef.current.add(req.id);
            if (req.senderId !== uid && req.status === 'pending') {
              liveRequestIdsRef.current.add(req.id);
              if (soundEnabledRef.current) playGentleChime('alert');
              fireBrowserNotification(
                `${req.senderName.split(' ')[0]} te pidió ${req.kind === 'prayer' ? 'oración' : 'una lectura'}`,
                req.message
              );
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId, fireBrowserNotification]);

  // Subscribe to shared reading plans
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/plans`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => {
        setPlans(snap.docs.map((d) => d.data() as ReadingPlan));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Flush reading duration & daily streak activity
  const flushReadingActivity = useCallback(
    async (forceMarkToday: boolean) => {
      const currentMe = meRef.current;
      if (!activeSpaceId || !uid || !currentMe || flushingActivityRef.current) return;
      const added = pendingSecondsRef.current;
      const todayStr = toLocalDateStr();
      const needsToday = forceMarkToday || currentMe.lastReadDate !== todayStr;
      if (added < 5 && !needsToday) return;

      flushingActivityRef.current = true;
      pendingSecondsRef.current = 0;
      setLiveSessionSeconds(0);

      try {
        const res = await recordReadingActivity(
          activeSpaceId,
          uid,
          currentMe,
          added,
          needsToday
        );

        const STREAK_MILESTONES = [3, 7, 14, 21, 30, 60, 100];
        if (STREAK_MILESTONES.includes(res.streakDays)) {
          const streakKey = `senda_streak_mil_${activeSpaceId}_${uid}`;
          let alreadyReported = '';
          try {
            alreadyReported = localStorage.getItem(streakKey) || '';
          } catch {
            alreadyReported = '';
          }
          if (alreadyReported !== String(res.streakDays)) {
            try {
              localStorage.setItem(streakKey, String(res.streakDays));
            } catch {
              // Ignore storage error
            }
            const message = buildDynamicMilestoneMessage({
              actorName: currentMe.displayName,
              kind: 'streak',
              chaptersCount: res.streakDays,
              durationLabel: `${res.streakDays} días`,
              bookName: '',
              streakDays: res.streakDays,
            });
            void publishReadingMilestone({
              spaceId: activeSpaceId,
              actorId: uid,
              actorName: currentMe.displayName,
              kind: 'streak',
              chaptersCount: res.streakDays,
              durationLabel: `${res.streakDays} días`,
              bookName: '',
              message,
            });
          }
        }
      } catch {
        pendingSecondsRef.current += added;
        setLiveSessionSeconds(pendingSecondsRef.current);
      } finally {
        flushingActivityRef.current = false;
      }
    },
    [activeSpaceId, uid]
  );

  // Track time spent actively reading on the Bible view (1s tick)
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId || !me) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const isDesktop =
        typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
      const onBibleTab = isDesktop || !mobilePanelRef.current;
      if (!onBibleTab) return;

      pendingSecondsRef.current += 1;
      if (pendingSecondsRef.current % 5 === 0) {
        setLiveSessionSeconds(pendingSecondsRef.current);
      }

      const todayStr = toLocalDateStr();
      if (pendingSecondsRef.current >= 30 || meRef.current?.lastReadDate !== todayStr) {
        void flushReadingActivity(true);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [authReady, uid, activeSpaceId, me, flushReadingActivity]);

  // Flush pending seconds when switching to mobile companion drawer
  useEffect(() => {
    if (mobilePanelOpen && pendingSecondsRef.current >= 5) {
      void flushReadingActivity(true);
    }
  }, [mobilePanelOpen, flushReadingActivity]);

  // Presence heartbeat & visibility sync
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId || !me) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void sendPresenceHeartbeat(activeSpaceId, uid, true);
      }
    }, 45_000);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && pendingSecondsRef.current >= 5) {
        void flushReadingActivity(true);
      }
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
  }, [authReady, uid, activeSpaceId, me, flushReadingActivity]);

  // Auto-migrate only unknown/legacy translation codes (keep RV1960, LBLA, NTV, PDT)
  const migratedTranslationRef = useRef(false);
  useEffect(() => {
    if (
      me &&
      activeSpaceId &&
      !migratedTranslationRef.current &&
      !VALID_TRANSLATIONS.includes(me.translation)
    ) {
      migratedTranslationRef.current = true;
      void updateMemberPreferences(activeSpaceId, me.uid, { translation: 'RV1960' });
    }
  }, [me, activeSpaceId]);

  const translation: TranslationCode = VALID_TRANSLATIONS.includes(
    me?.translation as TranslationCode
  )
    ? (me!.translation as TranslationCode)
    : 'RV1960';

  const compareTranslation: TranslationCode | '' =
    me?.compareTranslation &&
    VALID_TRANSLATIONS.includes(me.compareTranslation as TranslationCode) &&
    me.compareTranslation !== translation
      ? (me.compareTranslation as TranslationCode)
      : '';

  // Load IndexedDB offline coverage for current translation
  useEffect(() => {
    let cancelled = false;
    void getOfflineCoverage(translation).then((cov) => {
      if (!cancelled) setOfflineCoverage(cov);
    });
    return () => {
      cancelled = true;
    };
  }, [translation, offlineCoverageTick, verses.length]);

  const offlineCachedCount = useMemo(
    () => Object.values(offlineCoverage).reduce((sum, n) => sum + n, 0),
    [offlineCoverage]
  );

  // Fetch primary Bible chapter text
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

  // Fetch secondary comparison Bible chapter text when comparator is enabled
  useEffect(() => {
    if (!activeSpaceId || !compareTranslation) {
      setCompareVerses([]);
      setLoadingCompare(false);
      return;
    }
    let cancelled = false;
    setLoadingCompare(true);
    fetchChapter(compareTranslation, bookId, chapter)
      .then((data) => {
        if (!cancelled) setCompareVerses(data);
      })
      .catch(() => {
        if (!cancelled) setCompareVerses([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCompare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSpaceId, compareTranslation, bookId, chapter]);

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

  const syncFollowActive = Boolean(partner && me?.syncFollowUid === partner.uid);

  // Follow partner chapter automatically when "Leer juntos" live sync is active
  useEffect(() => {
    if (!syncFollowActive || !partner) return;
    if (partner.currentBookId !== bookId || partner.currentChapter !== chapter) {
      const nextB = partner.currentBookId;
      const nextC = partner.currentChapter;
      const nextV = partner.currentVerse || 1;
      setBookId(nextB);
      setChapter(nextC);
      setFocusVerse(nextV);
      syncReadingState(nextB, nextC, nextV);
    }
  }, [
    syncFollowActive,
    partner?.currentBookId,
    partner?.currentChapter,
    partner?.currentVerse,
    partner,
    bookId,
    chapter,
    syncReadingState,
  ]);

  const navigateTimerRef = useRef<number | null>(null);
  const handleNavigate = useCallback(
    (nextBookId: number, nextChapter: number, nextVerse = 1) => {
      setBookId(nextBookId);
      setChapter(nextChapter);
      setFocusVerse(nextVerse);
      if (
        syncFollowActive &&
        partner &&
        activeSpaceId &&
        uid &&
        (nextBookId !== partner.currentBookId || nextChapter !== partner.currentChapter)
      ) {
        void updateMemberPreferences(activeSpaceId, uid, { syncFollowUid: '' });
      }
      if (navigateTimerRef.current) window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = window.setTimeout(() => {
        syncReadingState(nextBookId, nextChapter, nextVerse);
      }, 400);
    },
    [syncReadingState, syncFollowActive, partner, activeSpaceId, uid]
  );

  navigateToastRef.current = handleNavigate;

  const handleToggleSyncFollow = useCallback(() => {
    if (!activeSpaceId || !uid || !partner) return;
    const nextUid = syncFollowActive ? '' : partner.uid;
    void updateMemberPreferences(activeSpaceId, uid, { syncFollowUid: nextUid });
    if (!syncFollowActive) {
      setBookId(partner.currentBookId);
      setChapter(partner.currentChapter);
      setFocusVerse(partner.currentVerse || 1);
      syncReadingState(partner.currentBookId, partner.currentChapter, partner.currentVerse || 1);
    }
  }, [activeSpaceId, uid, partner, syncFollowActive, syncReadingState]);

  const handleVerseFocus = useCallback(
    (verseNum: number) => {
      if (navigateTimerRef.current) window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = window.setTimeout(() => {
        syncReadingState(bookId, chapter, verseNum);
      }, 450);
    },
    [bookId, chapter, syncReadingState]
  );

  // Daily reading reminder scheduler (local time HH:MM)
  useEffect(() => {
    if (!me?.reminderTime) return;
    const checkReminder = () => {
      const targetTime = meRef.current?.reminderTime;
      if (!targetTime) return;
      const now = new Date();
      const todayStr = toLocalDateStr(now);
      if (meRef.current?.lastReadDate === todayStr) return;
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      if (`${hh}:${mm}` < targetTime) return;

      const sentKey = `senda_rem_sent_${todayStr}`;
      try {
        if (localStorage.getItem(sentKey) === '1') return;
        localStorage.setItem(sentKey, '1');
      } catch {
        return;
      }

      if (soundEnabledRef.current) playGentleChime('message');
      pushToast({
        id: `rem_${todayStr}`,
        kind: 'message',
        title: 'Recordatorio de lectura diaria',
        body: 'Aún no registran su lectura de hoy. ¡Dediquen unos minutos juntos!',
      });
      fireBrowserNotification(
        'Hora de su lectura diaria — Senda Juntos',
        'Aún no registran su lectura de hoy para mantener su racha.'
      );
    };

    checkReminder();
    const timer = window.setInterval(checkReminder, 30_000);
    return () => window.clearInterval(timer);
  }, [me?.reminderTime, pushToast, fireBrowserNotification]);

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

  const myBookChapters = myProgressMap[bookId] ?? [];
  const isChapterRead = myBookChapters.includes(chapter);

  const totalMyChaptersRead = useMemo(
    () => Object.values(myProgressMap).reduce((sum, arr) => sum + arr.length, 0),
    [myProgressMap]
  );

  const handleToggleChapterRead = async () => {
    if (!space || !me) return;
    const markedNow = await toggleChapterRead(
      space.id,
      me.uid,
      bookId,
      chapter,
      myBookChapters,
      totalMyChaptersRead
    );

    if (markedNow) {
      void flushReadingActivity(true);

      const burstKey = `senda_burst_${space.id}_${me.uid}`;
      const nowMs = Date.now();
      let burst: { windowStartMs: number; chapterKeys: string[] } = {
        windowStartMs: nowMs,
        chapterKeys: [],
      };
      try {
        const raw = localStorage.getItem(burstKey);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            windowStartMs?: number;
            chapterKeys?: string[];
          };
          if (
            typeof parsed.windowStartMs === 'number' &&
            Array.isArray(parsed.chapterKeys) &&
            nowMs - parsed.windowStartMs < 6 * 60 * 60_000
          ) {
            burst = {
              windowStartMs: parsed.windowStartMs,
              chapterKeys: parsed.chapterKeys,
            };
          }
        }
      } catch {
        // Ignore storage parse error
      }

      const chapSig = `${bookId}:${chapter}`;
      if (!burst.chapterKeys.includes(chapSig)) {
        burst.chapterKeys.push(chapSig);
      }
      try {
        localStorage.setItem(burstKey, JSON.stringify(burst));
      } catch {
        // Ignore storage error
      }

      const book = getBookById(bookId);
      const newBookChaptersCount = myBookChapters.includes(chapter)
        ? myBookChapters.length
        : myBookChapters.length + 1;
      const durationLabel = formatBurstDurationEs(Math.max(60_000, nowMs - burst.windowStartMs));
      const count = burst.chapterKeys.length;
      const CHAPTER_MILESTONES = new Set([3, 5, 10, 15, 20, 25, 30, 40, 50]);

      if (newBookChaptersCount >= book.chapters && book.chapters >= 3) {
        const message = buildDynamicMilestoneMessage({
          actorName: me.displayName,
          kind: 'book',
          chaptersCount: book.chapters,
          durationLabel,
          bookName: book.name,
        });
        void publishReadingMilestone({
          spaceId: space.id,
          actorId: me.uid,
          actorName: me.displayName,
          kind: 'book',
          chaptersCount: book.chapters,
          durationLabel,
          bookName: book.name,
          message,
        });
      } else if (CHAPTER_MILESTONES.has(count) || (count > 50 && count % 10 === 0)) {
        const message = buildDynamicMilestoneMessage({
          actorName: me.displayName,
          kind: 'chapters',
          chaptersCount: count,
          durationLabel,
          bookName: book.name,
        });
        void publishReadingMilestone({
          spaceId: space.id,
          actorId: me.uid,
          actorName: me.displayName,
          kind: 'chapters',
          chaptersCount: count,
          durationLabel,
          bookName: book.name,
          message,
        });
      }
    }
  };

  const handleToggleEntireBookRead = async (targetBookId: number) => {
    if (!space || !me) return;
    const currentBookChapters = myProgressMap[targetBookId] ?? [];
    await toggleEntireBookRead(
      space.id,
      me.uid,
      targetBookId,
      currentBookChapters,
      totalMyChaptersRead
    );
  };

  const pendingAlert = useMemo(
    () => alerts.find((a) => !a.acknowledged && a.senderId !== uid) ?? null,
    [alerts, uid]
  );

  const unseenMilestone = useMemo(
    () =>
      milestones.find(
        (m) =>
          m.actorId !== uid &&
          !m.seenByPartner &&
          !dismissedMilestoneIds.includes(m.id)
      ) ?? null,
    [milestones, uid, dismissedMilestoneIds]
  );

  const pendingRequestNotice = useMemo(() => {
    const req = requests.find(
      (r) =>
        r.senderId !== uid &&
        r.status === 'pending' &&
        !dismissedRequestIds.includes(r.id)
    );
    if (!req) return null;
    return {
      request: req,
      arrivedLive: liveRequestIdsRef.current.has(req.id),
    };
  }, [requests, uid, dismissedRequestIds]);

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

    requests
      .filter((r) => r.senderId !== uid)
      .slice(0, 5)
      .forEach((r) => {
        const ms = r.createdAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_req_${r.id}`,
          kind: 'alert',
          title: `${r.senderName.split(' ')[0]} pidió ${
            r.kind === 'prayer' ? 'oración' : 'lectura'
          }`,
          subtitle: r.message,
          timeLabel: formatShortTime(r.createdAt),
          unread: r.status === 'pending' && ms > lastClearedNotifMs,
          sortMs: ms,
          onSelect: () => {
            setSidebarTab('requests');
            setMobilePanelOpen(true);
          },
        });
      });

    milestones
      .filter((m) => m.actorId !== uid)
      .slice(0, 4)
      .forEach((m) => {
        const ms = m.createdAt?.toMillis?.() ?? 0;
        items.push({
          id: `nf_mil_${m.id}`,
          kind: 'message',
          title: `Hito de ${m.actorName.split(' ')[0]}`,
          subtitle: m.message,
          timeLabel: formatShortTime(m.createdAt),
          unread: !m.seenByPartner && ms > lastClearedNotifMs,
          sortMs: ms,
          onSelect: () => {
            setSidebarTab('progress');
            setMobilePanelOpen(true);
            if (space && !m.seenByPartner) {
              void markMilestoneSeen(space.id, m.id);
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
                : m.type === 'audio'
                  ? `${m.senderName} envió una nota de voz`
                  : `Mensaje de ${m.senderName}`,
          subtitle:
            m.type === 'audio'
              ? 'Escúchala en el chat'
              : m.text || 'Gesto enviado en el chat',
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
    requests,
    milestones,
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
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-[#FBF9F5] dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC]">
      <LiveOverlays
        pendingAlert={pendingAlert}
        unseenMilestone={unseenMilestone}
        pendingRequestNotice={pendingRequestNotice}
        activeNudge={activeNudge}
        toasts={toasts}
        onJumpToAlert={(alert) => {
          handleNavigate(alert.bookId, alert.chapter, alert.verse);
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onDismissAlert={(alert) => {
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onReactWowToMilestone={(milestone) => {
          setDismissedMilestoneIds((prev) => [...prev, milestone.id]);
          void markMilestoneSeen(space.id, milestone.id);
          void sendChatMessage({
            spaceId: space.id,
            senderId: me.uid,
            senderName: me.displayName,
            type: 'text',
            text: `😮 ¡Wow ${milestone.actorName.split(' ')[0]}! Qué gran avance en tu lectura, ¿qué fue lo que más te gustó?`,
          });
          setSidebarTab('chat');
          setMobilePanelOpen(true);
        }}
        onGoToChatFromMilestone={(milestone) => {
          setDismissedMilestoneIds((prev) => [...prev, milestone.id]);
          void markMilestoneSeen(space.id, milestone.id);
          setSidebarTab('chat');
          setMobilePanelOpen(true);
        }}
        onDismissMilestone={(milestone) => {
          setDismissedMilestoneIds((prev) => [...prev, milestone.id]);
          void markMilestoneSeen(space.id, milestone.id);
        }}
        onAcceptRequest={(req) => {
          setDismissedRequestIds((prev) => [...prev, req.id]);
          void updateCoupleRequestStatus(space.id, req.id, 'accepted');
          if (req.refBookId > 0) {
            handleNavigate(req.refBookId, req.refChapter || 1, req.refVerse || 1);
            setMobilePanelOpen(false);
          } else {
            setSidebarTab('requests');
            setMobilePanelOpen(true);
          }
        }}
        onCompleteRequest={(req) => {
          setDismissedRequestIds((prev) => [...prev, req.id]);
          void updateCoupleRequestStatus(space.id, req.id, 'completed');
        }}
        onDismissRequestNotice={(reqId) => {
          setDismissedRequestIds((prev) => [...prev, reqId]);
        }}
        onDismissNudge={() => setActiveNudge(null)}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Clean Top Bar: Wordmark left · Settings, Notifications, Chat right */}
      <header className="border-b border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3 shrink-0">
        <span className="font-display text-xl sm:text-2xl font-semibold tracking-tight whitespace-nowrap shrink-0">
          Senda Juntos
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <SettingsMenu
            translation={translation}
            onChangeTranslation={(next) =>
              void updateMemberPreferences(space.id, me.uid, { translation: next })
            }
            compareTranslation={compareTranslation}
            onChangeCompareTranslation={(next) =>
              void updateMemberPreferences(space.id, me.uid, { compareTranslation: next })
            }
            offlineCachedCount={offlineCachedCount}
            onOpenOfflineModal={() => setOfflineModalOpen(true)}
            reminderTime={me.reminderTime ?? ''}
            onReminderTimeChange={(nextTime) =>
              void updateMemberPreferences(space.id, me.uid, { reminderTime: nextTime })
            }
            fontScale={fontScale}
            onFontScaleChange={setFontScale}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            bookmarkLabel={`${getBookById(me.bookmarkBookId).shortName} ${me.bookmarkChapter}:${me.bookmarkVerse}`}
            onGoToBookmark={() =>
              handleNavigate(me.bookmarkBookId, me.bookmarkChapter, me.bookmarkVerse)
            }
            onSignOut={() => void signOutUser()}
          />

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
            onClick={() => {
              setSidebarTab('chat');
              setMobilePanelOpen(true);
            }}
            aria-label="Abrir chat con pareja"
            title="Chat con pareja"
            className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer shrink-0"
          >
            <MessageCircle className="w-4 h-4" />
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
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
          compareTranslation={compareTranslation}
          compareVerses={compareVerses}
          loadingCompare={loadingCompare}
          onChangeCompareTranslation={(next) =>
            void updateMemberPreferences(space.id, me.uid, { compareTranslation: next })
          }
          syncFollowActive={syncFollowActive}
          onToggleSyncFollow={handleToggleSyncFollow}
          dailySummaryOpen={dailySummaryOpen}
          onToggleDailySummary={() => {
            setDailySummaryOpen((prev) => {
              const next = !prev;
              if (!next) {
                try {
                  localStorage.setItem(`senda_summary_seen_${toLocalDateStr()}`, '1');
                } catch {
                  // Ignore storage error
                }
              }
              return next;
            });
          }}
          dailySummarySlot={
            dailySummaryOpen ? (
              <DailySummaryCard
                me={me}
                partner={partner}
                plans={plans}
                requests={requests}
                almanacEntries={almanacEntries}
                onClose={() => {
                  setDailySummaryOpen(false);
                  try {
                    localStorage.setItem(`senda_summary_seen_${toLocalDateStr()}`, '1');
                  } catch {
                    // Ignore storage error
                  }
                }}
                onNavigateToVerse={(b, c, v) => handleNavigate(b, c, v)}
                onShareVerseInChat={(b, c, v, text) => {
                  void sendChatMessage({
                    spaceId: space.id,
                    senderId: me.uid,
                    senderName: me.displayName,
                    type: 'verse_ref',
                    text,
                    refBookId: b,
                    refChapter: c,
                    refVerse: v,
                  });
                  setSidebarTab('chat');
                  setMobilePanelOpen(true);
                }}
                onOpenPlans={() => {
                  setSidebarTab('progress');
                  setMobilePanelOpen(true);
                }}
                onOpenRequests={() => {
                  setSidebarTab('requests');
                  setMobilePanelOpen(true);
                }}
                onOpenAlmanac={() => {
                  setSidebarTab('almanac');
                  setMobilePanelOpen(true);
                }}
              />
            ) : null
          }
          isChapterRead={isChapterRead}
          fontScale={fontScale}
          onFontScaleChange={setFontScale}
          annotations={annotations}
          debates={debates}
          latestSentAlert={latestSentAlert}
          partnerTyping={partnerTyping}
          onTypingActivity={handleTypingActivity}
          onNavigate={handleNavigate}
          onVerseFocus={handleVerseFocus}
          onToggleChapterRead={() => void handleToggleChapterRead()}
          onOpenBookNavigator={() => setNavigatorOpen(true)}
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
            almanacEntries={almanacEntries}
            requests={requests}
            milestones={milestones}
            plans={plans}
            myProgressMap={myProgressMap}
            partnerProgressMap={partnerProgressMap}
            unreadChatCount={unreadChatCount}
            currentBookId={bookId}
            currentChapter={chapter}
            translation={translation}
            liveSessionSeconds={liveSessionSeconds}
            partnerTyping={partnerTyping}
            onTypingActivity={handleTypingActivity}
            onMarkChatSeen={handleMarkChatSeen}
            onOpenBookNavigator={() => setNavigatorOpen(true)}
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
                almanacEntries={almanacEntries}
                requests={requests}
                milestones={milestones}
                plans={plans}
                myProgressMap={myProgressMap}
                partnerProgressMap={partnerProgressMap}
                unreadChatCount={unreadChatCount}
                currentBookId={bookId}
                currentChapter={chapter}
                translation={translation}
                liveSessionSeconds={liveSessionSeconds}
                partnerTyping={partnerTyping}
                onTypingActivity={handleTypingActivity}
                onMarkChatSeen={handleMarkChatSeen}
                onOpenBookNavigator={() => {
                  setMobilePanelOpen(false);
                  setNavigatorOpen(true);
                }}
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
        offlineCoverage={offlineCoverage}
        partnerName={partner?.displayName}
        onSelectChapter={(b, c, v) => handleNavigate(b, c, v ?? 1)}
        onToggleBookRead={(bId) => handleToggleEntireBookRead(bId)}
        onDownloadBookOffline={async (bId) => {
          const b = getBookById(bId);
          const targets = Array.from({ length: b.chapters }, (_, i) => ({
            bookId: b.bookId,
            chapter: i + 1,
          }));
          await downloadOfflineChapters(translation, targets);
          setOfflineCoverageTick((t) => t + 1);
        }}
        onOpenOfflineManager={() => setOfflineModalOpen(true)}
      />

      <OfflineDownloadModal
        isOpen={offlineModalOpen}
        onClose={() => setOfflineModalOpen(false)}
        activeTranslation={translation}
        onCoverageUpdated={() => setOfflineCoverageTick((t) => t + 1)}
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
