import type { Timestamp } from 'firebase/firestore';

export type TranslationCode = 'RV1960' | 'LBLA' | 'NTV' | 'PDT';

export interface BibleTranslationOption {
  code: TranslationCode;
  shortLabel: string;
  name: string;
}

export const BIBLE_TRANSLATIONS: BibleTranslationOption[] = [
  { code: 'RV1960', shortLabel: 'RV60', name: 'Reina Valera 1960 (RV60)' },
  { code: 'LBLA', shortLabel: 'LBLA', name: 'La Biblia de las Américas (LBLA)' },
  { code: 'NTV', shortLabel: 'NTV', name: 'Nueva Traducción Viviente (NTV)' },
  { code: 'PDT', shortLabel: 'PDT', name: 'Palabra de Dios para Todos (PDT)' },
];

export type HighlightColor = 'amber' | 'emerald' | 'sky' | 'rose';
export type NudgeKind = '' | 'kiss' | 'hug' | 'heart' | 'pray' | 'amen';
export type MemberAccent = 'lapis' | 'terracotta';
export type TypingContext = '' | 'chat' | 'debate' | 'note';

export interface BibleBook {
  bookId: number;
  name: string;
  shortName: string;
  chapters: number;
  testament: 'AT' | 'NT';
  category: string;
}

export interface BibleVerse {
  verse: number;
  text: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  email: string;
  activeSpaceId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Space {
  id: string;
  name: string;
  ownerId: string;
  partnerId: string;
  inviteCode: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SpaceMember {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'partner';
  inviteCode: string;
  accent: MemberAccent;
  translation: TranslationCode;
  currentBookId: number;
  currentBookName: string;
  currentChapter: number;
  currentVerse: number;
  bookmarkBookId: number;
  bookmarkBookName: string;
  bookmarkChapter: number;
  bookmarkVerse: number;
  chaptersReadCount: number;
  isOnline: boolean;
  readingSeconds?: number;
  streakDays?: number;
  bestStreakDays?: number;
  lastReadDate?: string;
  recentReadDates?: string[];
  typingState?: TypingContext;
  typingUpdatedAt?: Timestamp;
  lastSeenChatAt?: Timestamp;
  lastActiveAt?: Timestamp;
  compareTranslation?: TranslationCode | '';
  syncFollowUid?: string;
  reminderTime?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BookProgress {
  bookId: number;
  chapters: number[];
  updatedAt?: Timestamp;
}

export interface Annotation {
  id: string;
  authorId: string;
  authorName: string;
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  verseText: string;
  note: string;
  highlightColor: HighlightColor;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'nudge' | 'verse_ref' | 'audio';
  text: string;
  nudgeKind: NudgeKind;
  refBookId: number;
  refBookName: string;
  refChapter: number;
  refVerse: number;
  audioData?: string;
  audioDurationSec?: number;
  replyToId?: string;
  replyToSender?: string;
  replyToText?: string;
  reactions?: Record<string, string>;
  pinned?: boolean;
  starredBy?: string[];
  isEdited?: boolean;
  isDeleted?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Debate {
  id: string;
  creatorId: string;
  creatorName: string;
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  verseText: string;
  topic: string;
  status: 'open' | 'resolved';
  replyCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DebateReply {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

export interface VerseAlert {
  id: string;
  senderId: string;
  senderName: string;
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  verseText: string;
  note: string;
  acknowledged: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MilestoneKind = 'chapters' | 'book' | 'streak' | 'time';

export interface ReadingMilestone {
  id: string;
  actorId: string;
  actorName: string;
  kind: MilestoneKind;
  chaptersCount: number;
  durationLabel: string;
  bookName: string;
  message: string;
  seenByPartner: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AlmanacEntryKind = 'church_sunday' | 'church_extra' | 'special_date';

export interface AlmanacVerseRef {
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
}

export interface AlmanacEntry {
  id: string;
  authorId: string;
  authorName: string;
  dateStr: string; // YYYY-MM-DD
  kind: AlmanacEntryKind;
  title: string;
  notes: string;
  verses: AlmanacVerseRef[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CoupleRequestKind = 'prayer' | 'reading';
export type CoupleRequestStatus = 'pending' | 'accepted' | 'completed';

export interface CoupleRequest {
  id: string;
  senderId: string;
  senderName: string;
  kind: CoupleRequestKind;
  message: string;
  refBookId: number;
  refBookName: string;
  refChapter: number;
  refVerse: number;
  status: CoupleRequestStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ReadingPlanStatus = 'active' | 'completed' | 'paused';

export interface ReadingPlan {
  id: string;
  presetId: string;
  title: string;
  createdBy: string;
  startDate: string; // YYYY-MM-DD
  dailyTarget: number;
  totalDays: number;
  status: ReadingPlanStatus;
  completedByMember: Record<string, number[]>;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
