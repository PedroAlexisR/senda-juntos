import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  HandHeart,
  Send,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { BIBLE_BOOKS, getBookById } from '../data/bibleBooks';
import {
  deleteCoupleRequest,
  sendCoupleRequest,
  updateCoupleRequestStatus,
} from '../services/coupleStore';
import type {
  CoupleRequest,
  CoupleRequestKind,
  Space,
  SpaceMember,
} from '../types';
import { formatRelativeTimeEs } from '../utils/readingStats';

interface RequestsPanelProps {
  space: Space;
  me: SpaceMember;
  partner: SpaceMember | null;
  requests: CoupleRequest[];
  currentBookId: number;
  currentChapter: number;
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
}

export function RequestsPanel({
  space,
  me,
  partner,
  requests,
  currentBookId,
  currentChapter,
  onNavigateToVerse,
}: RequestsPanelProps) {
  const [kind, setKind] = useState<CoupleRequestKind>('prayer');
  const [message, setMessage] = useState('');
  const [includePassage, setIncludePassage] = useState(true);
  const [refBookId, setRefBookId] = useState(currentBookId);
  const [refChapter, setRefChapter] = useState(currentChapter);
  const [refVerse, setRefVerse] = useState(1);
  const [sending, setSending] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const trimmed = message.trim();
    const fallback =
      kind === 'prayer'
        ? 'Oremos juntos por este motivo'
        : `Leamos juntos ${getBookById(refBookId).name} ${refChapter}`;
    const finalMsg = trimmed || fallback;

    setSending(true);
    try {
      await sendCoupleRequest({
        spaceId: space.id,
        senderId: me.uid,
        senderName: me.displayName,
        kind,
        message: finalMsg,
        refBookId: kind === 'reading' && includePassage ? refBookId : 0,
        refChapter: kind === 'reading' && includePassage ? refChapter : 0,
        refVerse: kind === 'reading' && includePassage ? refVerse : 0,
      });
      setMessage('');
    } finally {
      setSending(false);
    }
  };

  const incomingRequests = requests.filter((r) => r.senderId !== me.uid);
  const mySentRequests = requests.filter((r) => r.senderId === me.uid);
  const selectedBook = getBookById(refBookId);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
      <div>
        <h3 className="font-display text-2xl font-semibold">Peticiones juntos</h3>
        <p className="mt-1 text-xs text-[#6B655E] dark:text-[#A8A095]">
          Pide a {partner ? partner.displayName.split(' ')[0] : 'tu pareja'} un momento de oración o
          una lectura compartida.
        </p>
      </div>

      {/* Create Request Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-4 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-3"
      >
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F3EFE6] dark:bg-[#24201C]">
          <button
            type="button"
            onClick={() => setKind('prayer')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              kind === 'prayer'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                : 'text-[#6B655E] dark:text-[#A8A095]'
            }`}
          >
            <HandHeart className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF]" />
            Oración
          </button>
          <button
            type="button"
            onClick={() => setKind('reading')}
            className={`py-1.5 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              kind === 'reading'
                ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                : 'text-[#6B655E] dark:text-[#A8A095]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
            Lectura
          </button>
        </div>

        <textarea
          rows={2}
          maxLength={500}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            kind === 'prayer'
              ? '¿Por qué quieres que oremos hoy?'
              : '¿Qué te gustaría que leamos juntos?'
          }
          className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
        />

        {kind === 'reading' && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-[#6B655E] dark:text-[#A8A095] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePassage}
                  onChange={(e) => setIncludePassage(e.target.checked)}
                  className="rounded border-[#E5DFD3]"
                />
                Adjuntar capítulo / versículo
              </label>
              {includePassage && (
                <button
                  type="button"
                  onClick={() => {
                    setRefBookId(currentBookId);
                    setRefChapter(currentChapter);
                    setRefVerse(1);
                  }}
                  className="text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
                >
                  Usar lectura actual
                </button>
              )}
            </div>

            {includePassage && (
              <div className="flex items-center gap-1.5">
                <select
                  value={refBookId}
                  onChange={(e) => {
                    setRefBookId(Number(e.target.value));
                    setRefChapter(1);
                    setRefVerse(1);
                  }}
                  aria-label="Libro bíblico"
                  className="flex-1 min-w-[110px] px-2.5 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18]"
                >
                  {BIBLE_BOOKS.map((b) => (
                    <option key={b.bookId} value={b.bookId}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={selectedBook.chapters}
                  value={refChapter}
                  onChange={(e) => setRefChapter(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Capítulo"
                  className="w-14 px-2 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] tabular-nums"
                />
                <span className="text-xs text-[#6B655E]">:</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={refVerse}
                  onChange={(e) => setRefVerse(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Versículo"
                  className="w-14 px-2 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] tabular-nums"
                />
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={sending}
          className="w-full py-2 px-4 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Send className="w-3.5 h-3.5" />
          {sending
            ? 'Enviando...'
            : kind === 'prayer'
              ? 'Enviar petición de oración'
              : 'Enviar petición de lectura'}
        </button>
      </form>

      {/* Incoming Petitions */}
      <div className="space-y-2.5">
        <p className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
          De {partner ? partner.displayName.split(' ')[0] : 'tu pareja'}
        </p>

        {incomingRequests.length === 0 ? (
          <p className="text-xs text-[#6B655E] dark:text-[#A8A095] py-2">
            Todavía no hay peticiones recibidas.
          </p>
        ) : (
          <div className="space-y-2.5">
            {incomingRequests.map((req) => {
              const relTime = formatRelativeTimeEs(req.createdAt?.toMillis?.() ?? 0, nowTick);
              return (
                <div
                  key={req.id}
                  className={`p-3.5 rounded-xl border space-y-2.5 ${
                    req.status === 'pending'
                      ? 'border-[#9F1239]/35 bg-[#9F1239]/[0.03] dark:bg-[#9F1239]/[0.06]'
                      : 'border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1C1917] dark:text-[#EAE5DC] flex items-center gap-1.5">
                        {req.kind === 'prayer' ? (
                          <HandHeart className="w-3.5 h-3.5 text-[#9F1239] dark:text-[#FDA4AF] shrink-0" />
                        ) : (
                          <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD] shrink-0" />
                        )}
                        <span>
                          {req.senderName.split(' ')[0]} te pidió{' '}
                          {req.kind === 'prayer' ? 'oración' : 'lectura'} {relTime}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed">
                        {req.message}
                      </p>
                    </div>
                  </div>

                  {req.refBookId > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateToVerse(req.refBookId, req.refChapter, req.refVerse || 1);
                        if (req.status === 'pending') {
                          void updateCoupleRequestStatus(space.id, req.id, 'accepted');
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#F3EFE6]/70 dark:bg-[#24201C] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] flex items-center justify-between text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] cursor-pointer"
                    >
                      <span className="tabular-nums">
                        Ir a {req.refBookName} {req.refChapter}
                        {req.refVerse > 0 ? `:${req.refVerse}` : ''}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                      {req.status === 'completed'
                        ? 'Cumplida'
                        : req.status === 'accepted'
                          ? 'Aceptada'
                          : 'Pendiente'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateCoupleRequestStatus(space.id, req.id, 'accepted')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5DFD3] dark:border-[#2E2924] text-[11px] font-medium hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Aceptar
                        </button>
                      )}
                      {req.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateCoupleRequestStatus(space.id, req.id, 'completed')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 text-white text-[11px] font-medium hover:bg-emerald-800 cursor-pointer"
                        >
                          <CheckCheck className="w-3 h-3" />
                          {req.kind === 'prayer' ? 'Ya oré' : 'Leído'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sent Petitions */}
      {mySentRequests.length > 0 && (
        <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-2.5">
          <p className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
            Enviadas por ti
          </p>
          <div className="space-y-2">
            {mySentRequests.map((req) => {
              const relTime = formatRelativeTimeEs(req.createdAt?.toMillis?.() ?? 0, nowTick);
              return (
                <div
                  key={req.id}
                  className="p-3 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                      {req.kind === 'prayer' ? 'Oración' : 'Lectura'} · {relTime} ·{' '}
                      <strong
                        className={
                          req.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : req.status === 'accepted'
                              ? 'text-[#1E3A8A] dark:text-[#93C5FD]'
                              : ''
                        }
                      >
                        {req.status === 'completed'
                          ? 'Cumplida'
                          : req.status === 'accepted'
                            ? 'Aceptada'
                            : 'Pendiente'}
                      </strong>
                    </p>
                    <p className="mt-0.5 text-xs text-[#1C1917] dark:text-[#EAE5DC]">
                      {req.message}
                    </p>
                    {req.refBookId > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToVerse(req.refBookId, req.refChapter, req.refVerse || 1)
                        }
                        className="mt-1 text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline tabular-nums cursor-pointer"
                      >
                        {req.refBookName} {req.refChapter}
                        {req.refVerse > 0 ? `:${req.refVerse}` : ''}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteCoupleRequest(space.id, req.id)}
                    aria-label="Eliminar petición"
                    className="p-1.5 rounded text-[#6B655E] hover:text-[#9F1239] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
