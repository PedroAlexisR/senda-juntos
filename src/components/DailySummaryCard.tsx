import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Flame,
  HandHeart,
  MessageCircle,
  Sun,
  X,
} from 'lucide-react';
import { getDailyVerse } from '../data/dailyVerses';
import {
  formatPlanReadingsLabel,
  getPlanCurrentDayIndex,
  getPlanDayReadings,
} from '../data/readingPlans';
import type {
  AlmanacEntry,
  CoupleRequest,
  ReadingPlan,
  SpaceMember,
} from '../types';
import {
  computeCoupleStreak,
  computeStreakFromDates,
  toLocalDateStr,
} from '../utils/readingStats';

interface DailySummaryCardProps {
  me: SpaceMember;
  partner: SpaceMember | null;
  plans: ReadingPlan[];
  requests: CoupleRequest[];
  almanacEntries: AlmanacEntry[];
  onClose: () => void;
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
  onShareVerseInChat: (bookId: number, chapter: number, verse: number, text: string) => void;
  onOpenPlans: () => void;
  onOpenRequests: () => void;
  onOpenAlmanac: () => void;
}

export function DailySummaryCard({
  me,
  partner,
  plans,
  requests,
  almanacEntries,
  onClose,
  onNavigateToVerse,
  onShareVerseInChat,
  onOpenPlans,
  onOpenRequests,
  onOpenAlmanac,
}: DailySummaryCardProps) {
  const today = new Date();
  const todayStr = toLocalDateStr(today);
  const dateLabel = today.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const dailyVerse = getDailyVerse(today);

  const myStreak = Math.max(computeStreakFromDates(me.recentReadDates), me.streakDays ?? 0);
  const coupleStreak = partner
    ? computeCoupleStreak(me.recentReadDates, partner.recentReadDates)
    : 0;
  const myReadToday = me.lastReadDate === todayStr;
  const partnerReadToday = partner?.lastReadDate === todayStr;

  const activePlan = plans.find((p) => p.status === 'active') ?? null;
  const activePlanDay = activePlan
    ? getPlanCurrentDayIndex(activePlan.startDate, activePlan.totalDays)
    : 1;
  const activePlanReadings = activePlan
    ? getPlanDayReadings(activePlan.presetId, activePlanDay)
    : [];
  const activePlanLabel = formatPlanReadingsLabel(activePlanReadings);

  const pendingIncomingRequests = requests.filter(
    (r) => r.senderId !== me.uid && r.status === 'pending'
  ).length;
  const latestAlmanac = almanacEntries[0] ?? null;

  return (
    <section
      aria-label="Resumen de nuestro día"
      className="mb-6 rounded-2xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#191613] p-5 shadow-xs space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Sun className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold leading-none">Nuestro día</h2>
            <p className="text-xs text-[#6B655E] dark:text-[#A8A095] capitalize mt-1">
              {dateLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Ocultar resumen diario"
          title="Ocultar resumen diario"
          className="p-1.5 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Verse of the Day */}
      <div className="p-4 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1E3A8A] dark:text-[#93C5FD]">
            Versículo del día
          </span>
          <span className="text-xs font-semibold text-[#1C1917] dark:text-[#EAE5DC] tabular-nums">
            {dailyVerse.bookName} {dailyVerse.chapter}:{dailyVerse.verse}
          </span>
        </div>
        <p className="font-serif text-base text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
          «{dailyVerse.text}»
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() =>
              onNavigateToVerse(dailyVerse.bookId, dailyVerse.chapter, dailyVerse.verse)
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Ir al pasaje
          </button>
          <button
            type="button"
            onClick={() =>
              onShareVerseInChat(
                dailyVerse.bookId,
                dailyVerse.chapter,
                dailyVerse.verse,
                dailyVerse.text
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-xs font-medium hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
            Enviar al chat
          </button>
        </div>
      </div>

      {/* Snapshot Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        {/* Joint Streak */}
        <div className="p-3 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210]">
          <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
            {partner ? 'Racha conjunta' : 'Tu racha'}
          </p>
          <p className="mt-1 font-semibold text-base tabular-nums">
            {partner ? coupleStreak : myStreak}{' '}
            {(partner ? coupleStreak : myStreak) === 1 ? 'día' : 'días'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
            {myReadToday ? 'Tú ya leíste hoy' : 'Tú pendiente hoy'}
            {partner ? ` · ${partner.displayName.split(' ')[0]} ${partnerReadToday ? '✓' : 'pendiente'}` : ''}
          </p>
        </div>

        {/* Active Reading Plan */}
        <button
          type="button"
          onClick={() => {
            if (activePlan && activePlanReadings[0]) {
              onNavigateToVerse(activePlanReadings[0].bookId, activePlanReadings[0].chapter, 1);
            } else {
              onOpenPlans();
            }
          }}
          className="p-3 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] hover:bg-[#F3EFE6]/70 dark:hover:bg-[#24201C] text-left transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center justify-between gap-1">
            <span>Plan en pareja</span>
            <ArrowRight className="w-3 h-3" />
          </p>
          <p className="mt-1 font-semibold text-sm truncate text-[#1E3A8A] dark:text-[#93C5FD]">
            {activePlan ? activePlanLabel || activePlan.title : 'Sin plan activo'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095] truncate">
            {activePlan
              ? `Día ${activePlanDay}/${activePlan.totalDays} · Toca para leer`
              : 'Elijan uno para leer juntos'}
          </p>
        </button>

        {/* Petitions or Latest Almanac */}
        {pendingIncomingRequests > 0 ? (
          <button
            type="button"
            onClick={onOpenRequests}
            className="p-3 rounded-xl border border-[#9F1239]/30 bg-[#9F1239]/5 hover:bg-[#9F1239]/10 text-left transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-medium text-[#9F1239] dark:text-[#FDA4AF] flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1">
                <HandHeart className="w-3.5 h-3.5" />
                Peticiones
              </span>
              <ArrowRight className="w-3 h-3" />
            </p>
            <p className="mt-1 font-semibold text-sm tabular-nums">
              {pendingIncomingRequests}{' '}
              {pendingIncomingRequests === 1 ? 'petición pendiente' : 'peticiones pendientes'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
              Toca para ver lo que te pidió
            </p>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAlmanac}
            className="p-3 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] hover:bg-[#F3EFE6]/70 dark:hover:bg-[#24201C] text-left transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                Almanaque
              </span>
              <ArrowRight className="w-3 h-3" />
            </p>
            <p className="mt-1 font-semibold text-sm truncate">
              {latestAlmanac ? latestAlmanac.title : 'Sin apuntes aún'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6B655E] dark:text-[#A8A095] truncate tabular-nums">
              {latestAlmanac ? latestAlmanac.dateStr : 'Anoten sus días de iglesia'}
            </p>
          </button>
        )}
      </div>
    </section>
  );
}
