import {
  ArrowRight,
  BellRing,
  BookOpen,
  CheckCheck,
  HandHeart,
  Highlighter,
  MessageCircle,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { CoupleRequest, NudgeKind, ReadingMilestone, VerseAlert } from '../types';
import { formatRelativeTimeEs } from '../utils/readingStats';

export interface ActiveNudge {
  id: string;
  senderName: string;
  nudgeKind: NudgeKind;
  text: string;
}

export interface LiveToastItem {
  id: string;
  kind: 'message' | 'annotation' | 'debate' | 'alert_ack';
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}

const NUDGE_VISUALS: Record<Exclude<NudgeKind, ''>, { emoji: string; label: string }> = {
  kiss: { emoji: '💋', label: 'te envió un beso' },
  hug: { emoji: '🫂', label: 'te envió un abrazo' },
  heart: { emoji: '❤️', label: 'te envió su amor' },
  pray: { emoji: '🙏', label: 'está orando contigo' },
  amen: { emoji: '✨', label: 'dijo ¡Amén!' },
};

interface LiveOverlaysProps {
  pendingAlert: VerseAlert | null;
  unseenMilestone: ReadingMilestone | null;
  pendingRequestNotice: { request: CoupleRequest; arrivedLive: boolean } | null;
  activeNudge: ActiveNudge | null;
  toasts: LiveToastItem[];
  onJumpToAlert: (alert: VerseAlert) => void;
  onDismissAlert: (alert: VerseAlert) => void;
  onReactWowToMilestone: (milestone: ReadingMilestone) => void;
  onGoToChatFromMilestone: (milestone: ReadingMilestone) => void;
  onDismissMilestone: (milestone: ReadingMilestone) => void;
  onAcceptRequest: (req: CoupleRequest) => void;
  onCompleteRequest: (req: CoupleRequest) => void;
  onDismissRequestNotice: (reqId: string) => void;
  onDismissNudge: () => void;
  onDismissToast: (id: string) => void;
}

export function LiveOverlays({
  pendingAlert,
  unseenMilestone,
  pendingRequestNotice,
  activeNudge,
  toasts,
  onJumpToAlert,
  onDismissAlert,
  onReactWowToMilestone,
  onGoToChatFromMilestone,
  onDismissMilestone,
  onAcceptRequest,
  onCompleteRequest,
  onDismissRequestNotice,
  onDismissNudge,
  onDismissToast,
}: LiveOverlaysProps) {
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!pendingRequestNotice) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [pendingRequestNotice]);

  const nudgeVisual =
    activeNudge && activeNudge.nudgeKind ? NUDGE_VISUALS[activeNudge.nudgeKind] : null;

  return (
    <>
      {/* Top Stacked Cooperative Banners (Urgent Alerts, Reading Milestones, Prayer/Reading Petitions) */}
      <div className="fixed top-4 inset-x-0 z-50 px-4 flex flex-col items-center gap-2.5 pointer-events-none">
        <AnimatePresence>
          {pendingAlert && (
            <motion.div
              key={`alert-${pendingAlert.id}`}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto max-w-2xl w-full rounded-xl border border-[#9F1239]/35 bg-white dark:bg-[#1E1B18] shadow-lg p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#9F1239]/10 text-[#9F1239] dark:text-[#FDA4AF] flex items-center justify-center shrink-0 mt-0.5">
                    <BellRing className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                      {pendingAlert.senderName} quiere que veas un versículo ahora
                    </p>
                    <p className="mt-1 font-display text-xl font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                      {pendingAlert.bookName} {pendingAlert.chapter}:{pendingAlert.verse}
                    </p>
                    {pendingAlert.note && (
                      <p className="mt-1 text-sm text-[#1C1917] dark:text-[#EAE5DC]">
                        «{pendingAlert.note}»
                      </p>
                    )}
                    <p className="mt-1.5 font-serif text-xs italic text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                      {pendingAlert.verseText}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDismissAlert(pendingAlert)}
                  aria-label="Cerrar aviso"
                  className="p-1.5 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onDismissAlert(pendingAlert)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                >
                  Más tarde
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToAlert(pendingAlert)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#9F1239] text-white hover:bg-[#9F1239]/90 transition-colors cursor-pointer"
                >
                  Ir al versículo ahora
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}

          {unseenMilestone && (
            <motion.div
              key={`milestone-${unseenMilestone.id}`}
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto max-w-2xl w-full rounded-xl border border-[#1E3A8A]/35 bg-white dark:bg-[#1E1B18] shadow-lg p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center shrink-0 mt-0.5 text-lg">
                    😮
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Hito de {unseenMilestone.actorName.split(' ')[0]}
                    </p>
                    <p className="mt-1 text-sm text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                      {unseenMilestone.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDismissMilestone(unseenMilestone)}
                  aria-label="Cerrar hito"
                  className="p-1.5 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onReactWowToMilestone(unseenMilestone)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#1E3A8A]/30 bg-[#1E3A8A]/8 text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#1E3A8A]/15 transition-colors cursor-pointer"
                >
                  <span>😮</span>
                  <span>Enviar asombro al chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => onGoToChatFromMilestone(unseenMilestone)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Ir directo al chat
                </button>
              </div>
            </motion.div>
          )}

          {pendingRequestNotice && (
            <motion.div
              key={`req-${pendingRequestNotice.request.id}`}
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto max-w-2xl w-full rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-lg p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#9F1239]/10 text-[#9F1239] dark:text-[#FDA4AF] flex items-center justify-center shrink-0 mt-0.5">
                    {pendingRequestNotice.request.kind === 'prayer' ? (
                      <HandHeart className="w-4 h-4" />
                    ) : (
                      <BookOpen className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#9F1239] dark:text-[#FDA4AF]">
                      {pendingRequestNotice.arrivedLive
                        ? `${pendingRequestNotice.request.senderName.split(' ')[0]} te ha pedido ${
                            pendingRequestNotice.request.kind === 'prayer'
                              ? 'oración'
                              : 'una lectura'
                          }`
                        : `${pendingRequestNotice.request.senderName.split(' ')[0]} te pidió ${
                            pendingRequestNotice.request.kind === 'prayer'
                              ? 'oración'
                              : 'una lectura'
                          } ${formatRelativeTimeEs(
                            pendingRequestNotice.request.createdAt?.toMillis?.() ?? 0,
                            nowTick
                          )}`}
                    </p>
                    <p className="mt-1 text-sm text-[#1C1917] dark:text-[#EAE5DC]">
                      {pendingRequestNotice.request.message}
                    </p>
                    {pendingRequestNotice.request.refBookId > 0 && (
                      <p className="mt-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                        Pasaje: {pendingRequestNotice.request.refBookName}{' '}
                        {pendingRequestNotice.request.refChapter}
                        {pendingRequestNotice.request.refVerse > 0
                          ? `:${pendingRequestNotice.request.refVerse}`
                          : ''}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDismissRequestNotice(pendingRequestNotice.request.id)}
                  aria-label="Cerrar petición"
                  className="p-1.5 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onDismissRequestNotice(pendingRequestNotice.request.id)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                >
                  Más tarde
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteRequest(pendingRequestNotice.request)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  {pendingRequestNotice.request.kind === 'prayer' ? 'Ya oré' : 'Leído'}
                </button>
                <button
                  type="button"
                  onClick={() => onAcceptRequest(pendingRequestNotice.request)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#9F1239] text-white hover:bg-[#9F1239]/90 transition-colors cursor-pointer"
                >
                  {pendingRequestNotice.request.refBookId > 0 ? 'Ir a leer' : 'Aceptar petición'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Non-intrusive Live Activity Toast Stack */}
      <div className="fixed bottom-18 inset-x-3 sm:inset-x-auto sm:right-4 z-40 flex flex-col gap-2 sm:w-96 sm:max-w-[calc(100vw-2rem)] pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-md p-3.5 flex items-start gap-3"
            >
              <div className="w-7 h-7 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center shrink-0 mt-0.5">
                {toast.kind === 'message' && <MessageCircle className="w-3.5 h-3.5" />}
                {toast.kind === 'annotation' && <Highlighter className="w-3.5 h-3.5" />}
                {toast.kind === 'debate' && <MessageSquarePlus className="w-3.5 h-3.5" />}
                {toast.kind === 'alert_ack' && <BellRing className="w-3.5 h-3.5" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                  {toast.title}
                </p>
                <p className="mt-0.5 text-xs text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                  {toast.body}
                </p>
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      onDismissToast(toast.id);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
                  >
                    {toast.actionLabel}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismissToast(toast.id)}
                aria-label="Cerrar notificación"
                className="p-1 rounded text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Affectionate Floating Nudge Animation */}
      <AnimatePresence>
        {activeNudge && nudgeVisual && (
          <div className="fixed inset-0 z-40 pointer-events-none overflow-hidden">
            {[0, 1, 2, 3, 4].map((idx) => (
              <motion.div
                key={`${activeNudge.id}-${idx}`}
                initial={{
                  opacity: 0,
                  y: '85vh',
                  x: `${18 + idx * 16}vw`,
                  scale: 0.7,
                }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  y: ['85vh', '45vh', '15vh'],
                  scale: [0.8, 1.25, 1],
                }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: 2.6,
                  delay: idx * 0.14,
                  ease: 'easeOut',
                }}
                className="absolute text-4xl select-none"
              >
                {nudgeVisual.emoji}
              </motion.div>
            ))}

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="pointer-events-auto fixed bottom-20 left-1/2 -translate-x-1/2 bg-[#1C1917] dark:bg-[#EAE5DC] text-white dark:text-[#141210] px-5 py-3 rounded-xl shadow-lg flex items-center gap-3 w-max max-w-[calc(100vw-24px)]"
            >
              <span className="text-2xl">{nudgeVisual.emoji}</span>
              <div className="text-xs">
                <p className="font-semibold">
                  {activeNudge.senderName} {nudgeVisual.label}
                </p>
                {activeNudge.text && <p className="opacity-85 mt-0.5">{activeNudge.text}</p>}
              </div>
              <button
                type="button"
                onClick={onDismissNudge}
                aria-label="Cerrar saludo"
                className="p-1 rounded hover:bg-white/15 dark:hover:bg-black/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
