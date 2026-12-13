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
import { LiveOverlays, type ActiveNudge } from './components/LiveOverlays';
import { PartnerSidebar, type SidebarTab } from './components/PartnerSidebar';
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
  sendPresenceHeartbeat,
  toggleChapterRead,
  updateReadingPosition,
} from './services/coupleStore';
import type {
  Annotation,
  BibleVerse,
  BookProgress,
  ChatMessage,
  Debate,
  Space,
  SpaceMember,
  VerseAlert,
} from './types';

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

  // Ephemeral nudge animation tracker
  const [activeNudge, setActiveNudge] = useState<ActiveNudge | null>(null);
  const seenNudgesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('senda_dark', darkMode ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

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

  // Subscribe to shared annotations
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/annotations`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        setAnnotations(snap.docs.map((d) => d.data() as Annotation));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Subscribe to chat messages & detect new affectionate nudges
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/messages`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        const ordered = snap.docs.map((d) => d.data() as ChatMessage).reverse();
        setMessages(ordered);

        // Trigger joyful floating animation if partner sent a nudge in the last 15 seconds
        const now = Date.now();
        for (let i = ordered.length - 1; i >= 0; i--) {
          const msg = ordered[i];
          if (msg.type === 'nudge' && msg.senderId !== uid && msg.nudgeKind) {
            const tsMs = msg.createdAt?.toMillis?.() ?? 0;
            if (tsMs > 0 && now - tsMs < 15_000 && !seenNudgesRef.current.has(msg.id)) {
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
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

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
        setDebates(snap.docs.map((d) => d.data() as Debate));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

  // Subscribe to quick verse alerts
  useEffect(() => {
    if (!authReady || !uid || !activeSpaceId) return;
    const path = `spaces/${activeSpaceId}/alerts`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(15)),
      (snap) => {
        setAlerts(snap.docs.map((d) => d.data() as VerseAlert));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, activeSpaceId]);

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

  const handleVerseFocus = useCallback(
    (verseNum: number) => {
      if (navigateTimerRef.current) window.clearTimeout(navigateTimerRef.current);
      navigateTimerRef.current = window.setTimeout(() => {
        syncReadingState(bookId, chapter, verseNum);
      }, 450);
    },
    [bookId, chapter, syncReadingState]
  );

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
        onJumpToAlert={(alert) => {
          handleNavigate(alert.bookId, alert.chapter, alert.verse);
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onDismissAlert={(alert) => {
          void acknowledgeVerseAlert(space.id, alert.id);
        }}
        onDismissNudge={() => setActiveNudge(null)}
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

        {/* Zone 3: Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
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
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
            Pareja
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
    </ErrorBoundary>
  );
}
