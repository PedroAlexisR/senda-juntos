import type { MilestoneKind } from '../types';

export function toLocalDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function computeStreakFromDates(dates: string[] = [], referenceDate = new Date()): number {
  if (!dates.length) return 0;
  const set = new Set(dates);
  const today = toLocalDateStr(referenceDate);
  const yesterday = shiftDateStr(today, -1);

  let cursor = set.has(today) ? today : set.has(yesterday) ? yesterday : '';
  if (!cursor) return 0;

  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = shiftDateStr(cursor, -1);
  }
  return streak;
}

export function computeCoupleStreak(
  myDates: string[] = [],
  partnerDates: string[] = [],
  referenceDate = new Date()
): number {
  if (!myDates.length || !partnerDates.length) return 0;
  const partnerSet = new Set(partnerDates);
  const common = myDates.filter((d) => partnerSet.has(d));
  return computeStreakFromDates(common, referenceDate);
}

export function formatReadingDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return '< 1 min';
  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatBurstDurationEs(elapsedMs: number): string {
  const totalMins = Math.max(1, Math.round(elapsedMs / 60_000));
  if (totalMins <= 2) return 'unos minutos';
  if (totalMins < 60) return `${totalMins} minutos`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const hLabel = hours === 1 ? '1 hora' : `${hours} horas`;
  return mins > 0 ? `${hLabel} y ${mins} min` : hLabel;
}

export function formatRelativeTimeEs(tsMs: number, nowMs = Date.now()): string {
  if (!tsMs) return 'hace un momento';
  const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (diffSec < 60) return 'hace unos segundos';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} ${diffMin === 1 ? 'minuto' : 'minutos'}`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `hace ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'}`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `hace ${diffDays} ${diffDays === 1 ? 'día' : 'días'}`;
  const diffMonths = Math.floor(diffDays / 30);
  return `hace ${diffMonths} ${diffMonths === 1 ? 'mes' : 'meses'}`;
}

export function buildDynamicMilestoneMessage(params: {
  actorName: string;
  kind: MilestoneKind;
  chaptersCount: number;
  durationLabel: string;
  bookName: string;
  streakDays?: number;
}): string {
  const firstName = params.actorName.trim().split(' ')[0] || params.actorName;
  const seed = Math.floor(Math.random() * 1000);

  if (params.kind === 'book') {
    const options = [
      `¡Meta cumplida! ${firstName} terminó de leer ${params.bookName} en ${params.durationLabel}. Deberías preguntarle qué aprendió o felicitarlo.`,
      `¡Qué alegría! ${firstName} completó todo ${params.bookName} en ${params.durationLabel}. ¡Escríbele para celebrarlo juntos!`,
      `¡${firstName} finalizó ${params.bookName} en ${params.durationLabel}! Pregúntale cuál fue el versículo que más le tocó.`,
    ];
    return options[seed % options.length];
  }

  if (params.kind === 'streak') {
    const days = params.streakDays ?? params.chaptersCount;
    const options = [
      `¡Qué constancia! ${firstName} ya lleva ${days} días seguidos leyendo la Biblia. ¡Envíale un abrazo y felicítalo!`,
      `¡${days} días seguidos en la Palabra! ${firstName} mantiene una racha hermosa. Pregúntale cómo le ha ido en su lectura.`,
      `¡Inspirador! ${firstName} sumó ${days} días consecutivos leyendo. ¡Dile algo bonito en el chat!`,
    ];
    return options[seed % options.length];
  }

  if (params.kind === 'time') {
    const options = [
      `¡Tiempo de calidad! ${firstName} ha pasado ${params.durationLabel} leyendo la Biblia hoy. Pregúntale qué está meditando.`,
      `¡Wow! ${firstName} lleva ${params.durationLabel} sumergido en la Palabra. Deberías preguntarle qué le ha hablado Dios hoy.`,
    ];
    return options[seed % options.length];
  }

  const count = params.chaptersCount;
  const bookHint = params.bookName ? ` (${params.bookName})` : '';
  const options = [
    `¡Wow! ${firstName} ha leído ${count} capítulos${bookHint} en ${params.durationLabel}. Deberías preguntarle qué aprendió o felicitarlo.`,
    `¡Qué dedicación! ${firstName} avanzó ${count} capítulos${bookHint} en ${params.durationLabel}. ¿Le preguntas qué fue lo que más le gustó?`,
    `¡Impresionante ritmo! ${firstName} completó ${count} capítulos en ${params.durationLabel}. ¡Anímate a escribirle y celebrarlo!`,
    `¡${firstName} está imparable! Leyó ${count} capítulos${bookHint} en ${params.durationLabel}. Pregúntale qué versículo le llamó más la atención.`,
  ];
  return options[seed % options.length];
}
