import type { User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getBookById } from '../data/bibleBooks';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  HighlightColor,
  MemberAccent,
  NudgeKind,
  TranslationCode,
  TypingContext,
  UserProfile,
} from '../types';

function clampStr(val: string | null | undefined, max: number, fallback = ''): string {
  const clean = (val ?? fallback).trim();
  return clean.slice(0, max);
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function makeInviteCode(): string {
  const prefixes = ['LUZ', 'AMOR', 'VIDA', 'PAZ', 'GRACIA'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${p}-${suffix}`;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      if (data.activeSpaceId) {
        return data;
      }
      // Check if user already belongs to a space
      const ownerQ = query(collection(db, 'spaces'), where('ownerId', '==', user.uid), limit(1));
      const ownerSnap = await getDocs(ownerQ);
      let foundSpaceId = ownerSnap.docs[0]?.id ?? '';
      if (!foundSpaceId) {
        const partnerQ = query(collection(db, 'spaces'), where('partnerId', '==', user.uid), limit(1));
        const partnerSnap = await getDocs(partnerQ);
        foundSpaceId = partnerSnap.docs[0]?.id ?? '';
      }
      if (foundSpaceId) {
        await updateDoc(userRef, {
          activeSpaceId: foundSpaceId,
          updatedAt: serverTimestamp(),
        });
        return { ...data, activeSpaceId: foundSpaceId };
      }
      return data;
    }

    const displayName = clampStr(user.displayName || user.email?.split('@')[0], 80, 'Lector');
    const photoURL = clampStr(user.photoURL, 500, '');
    const email = clampStr(user.email, 160, '');

    await setDoc(userRef, {
      uid: user.uid,
      displayName,
      photoURL,
      email,
      activeSpaceId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      photoURL,
      email,
      activeSpaceId: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function createCoupleSpace(user: User, rawSpaceName: string): Promise<string> {
  const spaceId = makeId('sp');
  const inviteCode = makeInviteCode();
  const spaceName = clampStr(rawSpaceName, 80, 'Nuestro Espacio Bíblico');
  const displayName = clampStr(user.displayName || user.email?.split('@')[0], 80, 'Lector');
  const photoURL = clampStr(user.photoURL, 500, '');
  const defaultBook = getBookById(19); // Salmos

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'spaces', spaceId), {
      id: spaceId,
      name: spaceName,
      ownerId: user.uid,
      partnerId: '',
      inviteCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'spaceInvites', inviteCode), {
      inviteCode,
      spaceId,
      spaceName,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'spaces', spaceId, 'members', user.uid), {
      uid: user.uid,
      displayName,
      photoURL,
      role: 'owner',
      inviteCode,
      accent: 'lapis' as MemberAccent,
      translation: 'RV1960' as TranslationCode,
      currentBookId: defaultBook.bookId,
      currentBookName: defaultBook.name,
      currentChapter: 23,
      currentVerse: 1,
      bookmarkBookId: defaultBook.bookId,
      bookmarkBookName: defaultBook.name,
      bookmarkChapter: 23,
      bookmarkVerse: 1,
      chaptersReadCount: 0,
      isOnline: true,
      typingState: '' as TypingContext,
      typingUpdatedAt: serverTimestamp(),
      lastSeenChatAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeSpaceId: spaceId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return spaceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `spaces/${spaceId}`);
  }
}

export async function joinCoupleSpaceByCode(user: User, rawCode: string): Promise<string> {
  const inviteCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
  if (inviteCode.length < 4) {
    throw new Error('Ingresa un código de invitación válido (ej. AMOR-4829).');
  }

  const invitePath = `spaceInvites/${inviteCode}`;
  let inviteData: { spaceId: string; ownerId: string; spaceName: string } | null = null;
  try {
    const inviteSnap = await getDoc(doc(db, 'spaceInvites', inviteCode));
    if (!inviteSnap.exists()) {
      throw new Error('No encontramos ningún espacio con ese código de invitación.');
    }
    inviteData = inviteSnap.data() as { spaceId: string; ownerId: string; spaceName: string };
  } catch (error) {
    if (error instanceof Error && error.message.includes('No encontramos')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  const spaceId = inviteData.spaceId;
  if (inviteData.ownerId === user.uid) {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        activeSpaceId: spaceId,
        updatedAt: serverTimestamp(),
      });
      return spaceId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  }

  const displayName = clampStr(user.displayName || user.email?.split('@')[0], 80, 'Pareja');
  const photoURL = clampStr(user.photoURL, 500, '');
  const defaultBook = getBookById(19);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'spaces', spaceId), {
      partnerId: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'spaces', spaceId, 'members', user.uid), {
      uid: user.uid,
      displayName,
      photoURL,
      role: 'partner',
      inviteCode,
      accent: 'terracotta' as MemberAccent,
      translation: 'RV1960' as TranslationCode,
      currentBookId: defaultBook.bookId,
      currentBookName: defaultBook.name,
      currentChapter: 23,
      currentVerse: 1,
      bookmarkBookId: defaultBook.bookId,
      bookmarkBookName: defaultBook.name,
      bookmarkChapter: 23,
      bookmarkVerse: 1,
      chaptersReadCount: 0,
      isOnline: true,
      typingState: '' as TypingContext,
      typingUpdatedAt: serverTimestamp(),
      lastSeenChatAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeSpaceId: spaceId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return spaceId;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      throw new Error('Este espacio ya tiene a dos integrantes o no se pudo unir con ese código.');
    }
    handleFirestoreError(error, OperationType.WRITE, `spaces/${spaceId}`);
  }
}

export async function updateReadingPosition(
  spaceId: string,
  uid: string,
  bookId: number,
  chapter: number,
  verse: number,
  isOnline = true
): Promise<void> {
  const book = getBookById(bookId);
  const path = `spaces/${spaceId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), {
      currentBookId: book.bookId,
      currentBookName: clampStr(book.name, 40, 'Génesis'),
      currentChapter: Math.max(1, Math.min(book.chapters, chapter)),
      currentVerse: Math.max(1, Math.min(200, verse)),
      isOnline,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendPresenceHeartbeat(
  spaceId: string,
  uid: string,
  isOnline: boolean
): Promise<void> {
  const path = `spaces/${spaceId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), {
      isOnline,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTypingState(
  spaceId: string,
  uid: string,
  typingState: TypingContext
): Promise<void> {
  const path = `spaces/${spaceId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), {
      typingState,
      typingUpdatedAt: serverTimestamp(),
      isOnline: true,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markChatAsSeen(spaceId: string, uid: string): Promise<void> {
  const path = `spaces/${spaceId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), {
      lastSeenChatAt: serverTimestamp(),
      isOnline: true,
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBookmark(
  spaceId: string,
  uid: string,
  bookId: number,
  chapter: number,
  verse: number
): Promise<void> {
  const book = getBookById(bookId);
  const path = `spaces/${spaceId}/members/${uid}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), {
      bookmarkBookId: book.bookId,
      bookmarkBookName: clampStr(book.name, 40, 'Génesis'),
      bookmarkChapter: Math.max(1, Math.min(book.chapters, chapter)),
      bookmarkVerse: Math.max(1, Math.min(200, verse)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberPreferences(
  spaceId: string,
  uid: string,
  prefs: { translation?: TranslationCode; accent?: MemberAccent; displayName?: string }
): Promise<void> {
  const path = `spaces/${spaceId}/members/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (prefs.translation) payload.translation = prefs.translation;
  if (prefs.accent) payload.accent = prefs.accent;
  if (prefs.displayName !== undefined) {
    payload.displayName = clampStr(prefs.displayName, 80, 'Lector');
  }
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'members', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleChapterRead(
  spaceId: string,
  uid: string,
  bookId: number,
  chapter: number,
  currentBookChapters: number[],
  currentTotalReadCount: number
): Promise<boolean> {
  const exists = currentBookChapters.includes(chapter);
  const nextChapters = exists
    ? currentBookChapters.filter((c) => c !== chapter)
    : [...currentBookChapters, chapter].sort((a, b) => a - b).slice(0, 150);
  const delta = exists ? -1 : 1;
  const nextTotal = Math.max(0, Math.min(1189, currentTotalReadCount + delta));
  const path = `spaces/${spaceId}/members/${uid}/progress/${bookId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'spaces', spaceId, 'members', uid, 'progress', String(bookId)), {
      bookId,
      chapters: nextChapters,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'spaces', spaceId, 'members', uid), {
      chaptersReadCount: nextTotal,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return !exists;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAnnotation(params: {
  spaceId: string;
  authorId: string;
  authorName: string;
  bookId: number;
  chapter: number;
  verse: number;
  verseText: string;
  note: string;
  highlightColor: HighlightColor;
  existingId?: string;
}): Promise<void> {
  const book = getBookById(params.bookId);
  const annId = params.existingId || makeId('ann');
  const path = `spaces/${params.spaceId}/annotations/${annId}`;

  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'spaces', params.spaceId, 'annotations', annId), {
        note: clampStr(params.note, 1500, ''),
        highlightColor: params.highlightColor,
        authorName: clampStr(params.authorName, 80, 'Lector'),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'spaces', params.spaceId, 'annotations', annId), {
        id: annId,
        authorId: params.authorId,
        authorName: clampStr(params.authorName, 80, 'Lector'),
        bookId: book.bookId,
        bookName: clampStr(book.name, 40, 'Génesis'),
        chapter: params.chapter,
        verse: params.verse,
        verseText: clampStr(params.verseText, 1000, ''),
        note: clampStr(params.note, 1500, ''),
        highlightColor: params.highlightColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAnnotation(spaceId: string, annotationId: string): Promise<void> {
  const path = `spaces/${spaceId}/annotations/${annotationId}`;
  try {
    await deleteDoc(doc(db, 'spaces', spaceId, 'annotations', annotationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function sendChatMessage(params: {
  spaceId: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'nudge' | 'verse_ref';
  text: string;
  nudgeKind?: NudgeKind;
  refBookId?: number;
  refChapter?: number;
  refVerse?: number;
  replyTo?: { id: string; senderName: string; text: string } | null;
}): Promise<void> {
  const msgId = makeId('msg');
  const path = `spaces/${params.spaceId}/messages/${msgId}`;
  const refBook = params.refBookId ? getBookById(params.refBookId) : null;

  try {
    await setDoc(doc(db, 'spaces', params.spaceId, 'messages', msgId), {
      id: msgId,
      senderId: params.senderId,
      senderName: clampStr(params.senderName, 80, 'Lector'),
      type: params.type,
      text: clampStr(params.text, 1000, ''),
      nudgeKind: params.nudgeKind ?? '',
      refBookId: refBook ? refBook.bookId : 0,
      refBookName: refBook ? clampStr(refBook.name, 40, '') : '',
      refChapter: params.refChapter ?? 0,
      refVerse: params.refVerse ?? 0,
      replyToId: clampStr(params.replyTo?.id, 128, ''),
      replyToSender: clampStr(params.replyTo?.senderName, 80, ''),
      replyToText: clampStr(params.replyTo?.text, 300, ''),
      reactions: {},
      pinned: false,
      starredBy: [],
      isEdited: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function editChatMessage(
  spaceId: string,
  messageId: string,
  nextText: string
): Promise<void> {
  const clean = clampStr(nextText, 1000, '');
  if (!clean) return;
  const path = `spaces/${spaceId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'messages', messageId), {
      text: clean,
      isEdited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChatMessage(spaceId: string, messageId: string): Promise<void> {
  const path = `spaces/${spaceId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'messages', messageId), {
      text: '',
      isDeleted: true,
      pinned: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMessageReaction(
  spaceId: string,
  messageId: string,
  uid: string,
  currentEmoji: string | undefined,
  nextEmoji: string
): Promise<void> {
  const path = `spaces/${spaceId}/messages/${messageId}`;
  const cleanEmoji = clampStr(nextEmoji, 16, '');
  if (!cleanEmoji) return;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'messages', messageId), {
      [`reactions.${uid}`]: currentEmoji === cleanEmoji ? deleteField() : cleanEmoji,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMessagePin(
  spaceId: string,
  messageId: string,
  pinned: boolean,
  previousPinnedId?: string | null
): Promise<void> {
  const path = `spaces/${spaceId}/messages/${messageId}`;
  try {
    if (pinned && previousPinnedId && previousPinnedId !== messageId) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'spaces', spaceId, 'messages', previousPinnedId), {
        pinned: false,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'spaces', spaceId, 'messages', messageId), {
        pinned: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }
    await updateDoc(doc(db, 'spaces', spaceId, 'messages', messageId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMessageStar(
  spaceId: string,
  messageId: string,
  uid: string,
  currentlyStarred: boolean
): Promise<void> {
  const path = `spaces/${spaceId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'messages', messageId), {
      starredBy: currentlyStarred ? arrayRemove(uid) : arrayUnion(uid),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createDebate(params: {
  spaceId: string;
  creatorId: string;
  creatorName: string;
  bookId: number;
  chapter: number;
  verse: number;
  verseText: string;
  topic: string;
}): Promise<string> {
  const debateId = makeId('deb');
  const book = getBookById(params.bookId);
  const path = `spaces/${params.spaceId}/debates/${debateId}`;

  try {
    await setDoc(doc(db, 'spaces', params.spaceId, 'debates', debateId), {
      id: debateId,
      creatorId: params.creatorId,
      creatorName: clampStr(params.creatorName, 80, 'Lector'),
      bookId: book.bookId,
      bookName: clampStr(book.name, 40, 'Génesis'),
      chapter: params.chapter,
      verse: params.verse,
      verseText: clampStr(params.verseText, 1000, ''),
      topic: clampStr(params.topic, 500, '¿Qué opinas sobre este versículo?'),
      status: 'open',
      replyCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return debateId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addDebateReply(params: {
  spaceId: string;
  debateId: string;
  authorId: string;
  authorName: string;
  text: string;
}): Promise<void> {
  const replyId = makeId('rep');
  const path = `spaces/${params.spaceId}/debates/${params.debateId}/replies/${replyId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'spaces', params.spaceId, 'debates', params.debateId, 'replies', replyId), {
      id: replyId,
      authorId: params.authorId,
      authorName: clampStr(params.authorName, 80, 'Lector'),
      text: clampStr(params.text, 1200, ''),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'spaces', params.spaceId, 'debates', params.debateId), {
      replyCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleDebateStatus(
  spaceId: string,
  debateId: string,
  nextStatus: 'open' | 'resolved'
): Promise<void> {
  const path = `spaces/${spaceId}/debates/${debateId}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'debates', debateId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendVerseAlert(params: {
  spaceId: string;
  senderId: string;
  senderName: string;
  bookId: number;
  chapter: number;
  verse: number;
  verseText: string;
  note: string;
}): Promise<void> {
  const alertId = makeId('alr');
  const book = getBookById(params.bookId);
  const path = `spaces/${params.spaceId}/alerts/${alertId}`;

  try {
    await setDoc(doc(db, 'spaces', params.spaceId, 'alerts', alertId), {
      id: alertId,
      senderId: params.senderId,
      senderName: clampStr(params.senderName, 80, 'Lector'),
      bookId: book.bookId,
      bookName: clampStr(book.name, 40, 'Génesis'),
      chapter: params.chapter,
      verse: params.verse,
      verseText: clampStr(params.verseText, 1000, ''),
      note: clampStr(params.note, 300, '¡Mira este versículo importante!'),
      acknowledged: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acknowledgeVerseAlert(spaceId: string, alertId: string): Promise<void> {
  const path = `spaces/${spaceId}/alerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'spaces', spaceId, 'alerts', alertId), {
      acknowledged: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
