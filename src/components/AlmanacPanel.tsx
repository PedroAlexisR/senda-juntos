import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Church,
  Heart,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { BIBLE_BOOKS, getBookById } from '../data/bibleBooks';
import { fetchChapter } from '../services/bibleApi';
import { deleteAlmanacEntry, saveAlmanacEntry } from '../services/coupleStore';
import type {
  AlmanacEntry,
  AlmanacEntryKind,
  AlmanacVerseRef,
  Space,
  SpaceMember,
  TranslationCode,
} from '../types';
import { toLocalDateStr } from '../utils/readingStats';

interface AlmanacPanelProps {
  space: Space;
  me: SpaceMember;
  entries: AlmanacEntry[];
  translation: TranslationCode;
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
}

const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function isSundayStr(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getDay() === 0;
}

function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function AlmanacPanel({
  space,
  me,
  entries,
  translation,
  onNavigateToVerse,
}: AlmanacPanelProps) {
  const todayStr = toLocalDateStr();
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [kind, setKind] = useState<AlmanacEntryKind>(() =>
    isSundayStr(todayStr) ? 'church_sunday' : 'church_extra'
  );
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [verses, setVerses] = useState<AlmanacVerseRef[]>([]);
  const [saving, setSaving] = useState(false);

  // Verse picker draft
  const [refBookId, setRefBookId] = useState<number>(me.currentBookId || 19);
  const [refChapter, setRefChapter] = useState<number>(me.currentChapter || 23);
  const [refVerse, setRefVerse] = useState<number>(me.currentVerse || 1);
  const [addingVerse, setAddingVerse] = useState(false);

  const entriesByDate = useMemo(() => {
    const map: Record<string, AlmanacEntry[]> = {};
    for (const entry of entries) {
      if (!map[entry.dateStr]) map[entry.dateStr] = [];
      map[entry.dateStr].push(entry);
    }
    return map;
  }, [entries]);

  const monthPrefix = `${viewDate.year}-${String(viewDate.month + 1).padStart(2, '0')}`;
  const monthStats = useMemo(() => {
    let sundays = 0;
    let extras = 0;
    let specials = 0;
    for (const e of entries) {
      if (!e.dateStr.startsWith(monthPrefix)) continue;
      if (e.kind === 'church_sunday') sundays += 1;
      else if (e.kind === 'church_extra') extras += 1;
      else specials += 1;
    }
    return { sundays, extras, specials };
  }, [entries, monthPrefix]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewDate.year, viewDate.month, 1);
    const daysInMonth = new Date(viewDate.year, viewDate.month + 1, 0).getDate();
    // Monday = 0 ... Sunday = 6
    const offset = (firstDay.getDay() + 6) % 7;
    const cells: Array<{ day: number | null; dateStr: string; isSunday: boolean }> = [];
    for (let i = 0; i < offset; i++) {
      cells.push({ day: null, dateStr: '', isSunday: i === 6 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${viewDate.year}-${String(viewDate.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const col = (offset + d - 1) % 7;
      cells.push({ day: d, dateStr, isSunday: col === 6 });
    }
    return cells;
  }, [viewDate]);

  const selectedDayEntries = entriesByDate[selectedDate] ?? [];

  const openNewForm = (dateStr: string) => {
    setEditingId(undefined);
    const sunday = isSundayStr(dateStr);
    setKind(sunday ? 'church_sunday' : 'church_extra');
    setTitle(sunday ? 'Culto de domingo' : '');
    setNotes('');
    setVerses([]);
    setFormOpen(true);
  };

  const openEditForm = (entry: AlmanacEntry) => {
    setEditingId(entry.id);
    setKind(entry.kind);
    setTitle(entry.title);
    setNotes(entry.notes);
    setVerses(entry.verses ?? []);
    setFormOpen(true);
  };

  const handleAddVerseCitation = async () => {
    if (verses.length >= 10) return;
    const book = getBookById(refBookId);
    const ch = Math.max(1, Math.min(book.chapters, refChapter));
    const vs = Math.max(1, Math.min(200, refVerse));
    setAddingVerse(true);
    let quote = '';
    try {
      const loaded = await fetchChapter(translation, book.bookId, ch);
      quote = loaded.find((item) => item.verse === vs)?.text ?? '';
    } catch {
      quote = '';
    } finally {
      setAddingVerse(false);
    }

    setVerses((prev) => {
      if (prev.some((p) => p.bookId === book.bookId && p.chapter === ch && p.verse === vs)) {
        return prev;
      }
      return [
        ...prev,
        {
          bookId: book.bookId,
          bookName: book.name,
          chapter: ch,
          verse: vs,
          text: quote,
        },
      ];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const fallbackTitle =
      kind === 'church_sunday'
        ? 'Culto de domingo'
        : kind === 'church_extra'
          ? 'Reunión en la iglesia'
          : 'Fecha especial juntos';
    setSaving(true);
    try {
      await saveAlmanacEntry({
        spaceId: space.id,
        authorId: me.uid,
        authorName: me.displayName,
        dateStr: selectedDate,
        kind,
        title: title.trim() || fallbackTitle,
        notes: notes.trim(),
        verses,
        existingId: editingId,
      });
      setFormOpen(false);
      setEditingId(undefined);
    } finally {
      setSaving(false);
    }
  };

  const changeMonth = (delta: number) => {
    setViewDate((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const selectedBookForRef = getBookById(refBookId);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
      {/* Header & Month Totals */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-2xl font-semibold">Almanaque juntos</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="Mes anterior"
              className="p-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold tabular-nums whitespace-nowrap">
              {MONTHS_ES[viewDate.month]} {viewDate.year}
            </span>
            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="Mes siguiente"
              className="p-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <p className="mt-1 text-xs text-[#6B655E] dark:text-[#A8A095] tabular-nums">
          Este mes: {monthStats.sundays} {monthStats.sundays === 1 ? 'domingo' : 'domingos'} ·{' '}
          {monthStats.extras} {monthStats.extras === 1 ? 'día extra' : 'días extra'} en iglesia ·{' '}
          {monthStats.specials} {monthStats.specials === 1 ? 'fecha anotada' : 'fechas anotadas'}
        </p>
      </div>

      {/* Calendar Grid */}
      <div className="p-3 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210]">
        <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
          {WEEKDAYS.map((w, idx) => (
            <span
              key={w}
              className={`text-[10px] font-semibold py-1 ${
                idx === 6
                  ? 'text-[#9F1239] dark:text-[#FDA4AF]'
                  : 'text-[#6B655E] dark:text-[#A8A095]'
              }`}
            >
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell, i) => {
            if (!cell.day) {
              return <div key={`empty-${i}`} className="h-9" />;
            }
            const dayEntries = entriesByDate[cell.dateStr] ?? [];
            const hasChurch = dayEntries.some(
              (e) => e.kind === 'church_sunday' || e.kind === 'church_extra'
            );
            const hasSpecial = dayEntries.some((e) => e.kind === 'special_date');
            const isSelected = selectedDate === cell.dateStr;
            const isToday = todayStr === cell.dateStr;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => {
                  setSelectedDate(cell.dateStr);
                  setFormOpen(false);
                }}
                className={`h-9 rounded-lg text-xs font-medium tabular-nums flex flex-col items-center justify-center transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1E3A8A] text-white'
                    : isToday
                      ? 'border border-[#1E3A8A]/50 text-[#1E3A8A] dark:text-[#93C5FD] bg-[#1E3A8A]/8'
                      : cell.isSunday
                        ? 'text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/10'
                        : 'text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                }`}
              >
                <span>{cell.day}</span>
                {(hasChurch || hasSpecial) && (
                  <span className="flex items-center gap-0.5 mt-0.5">
                    {hasChurch && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-white' : 'bg-[#9F1239] dark:bg-[#FDA4AF]'
                        }`}
                      />
                    )}
                    {hasSpecial && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-amber-200' : 'bg-[#1E3A8A] dark:bg-[#93C5FD]'
                        }`}
                      />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Header & Action */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold capitalize text-[#1C1917] dark:text-[#EAE5DC]">
              {formatReadableDate(selectedDate)}
            </p>
            <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095]">
              {selectedDayEntries.length === 0
                ? 'Sin anotaciones en esta fecha'
                : `${selectedDayEntries.length} ${
                    selectedDayEntries.length === 1 ? 'registro' : 'registros'
                  }`}
            </p>
          </div>
          {!formOpen && (
            <button
              type="button"
              onClick={() => openNewForm(selectedDate)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Anotar día
            </button>
          )}
        </div>

        {/* Add / Edit Entry Form */}
        {formOpen && (
          <form
            onSubmit={(e) => void handleSave(e)}
            className="p-4 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {editingId ? 'Editar anotación' : 'Nueva anotación en el almanaque'}
              </span>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Cerrar formulario"
                className="p-1 rounded text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F3EFE6] dark:bg-[#24201C]">
              {(
                [
                  { id: 'church_sunday', label: 'Domingo' },
                  { id: 'church_extra', label: 'Día extra' },
                  { id: 'special_date', label: 'Fecha' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setKind(opt.id);
                    if (!title.trim()) {
                      if (opt.id === 'church_sunday') setTitle('Culto de domingo');
                      else if (opt.id === 'church_extra') setTitle('Reunión en la iglesia');
                    }
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    kind === opt.id
                      ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                      : 'text-[#6B655E] dark:text-[#A8A095]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'special_date'
                  ? 'Título de la fecha (ej. Aniversario, ayuno...)'
                  : 'Título o tema del culto (ej. La fe que persevera)'
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
            />

            <textarea
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anota de qué se habló, enseñanza principal, oración o recuerdo..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
            />

            {/* Cite Bible Verses inside Almanac Entry */}
            <div className="pt-2 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-2">
              <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095]">
                Citar versículo tratado (opcional)
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={refBookId}
                  onChange={(e) => {
                    const bId = Number(e.target.value);
                    setRefBookId(bId);
                    setRefChapter(1);
                    setRefVerse(1);
                  }}
                  aria-label="Libro bíblico a citar"
                  className="flex-1 min-w-[120px] px-2.5 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18]"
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
                  max={selectedBookForRef.chapters}
                  value={refChapter}
                  onChange={(e) => setRefChapter(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Capítulo"
                  title="Capítulo"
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
                  title="Versículo"
                  className="w-14 px-2 py-1.5 text-xs rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] tabular-nums"
                />
                <button
                  type="button"
                  disabled={addingVerse || verses.length >= 10}
                  onClick={() => void handleAddVerseCitation()}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#1E3A8A]/35 text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#1E3A8A]/10 cursor-pointer disabled:opacity-50"
                >
                  {addingVerse ? '...' : '+ Citar'}
                </button>
              </div>

              {verses.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {verses.map((v, idx) => (
                    <div
                      key={`${v.bookId}-${v.chapter}-${v.verse}-${idx}`}
                      className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums">
                          {v.bookName} {v.chapter}:{v.verse}
                        </p>
                        {v.text && (
                          <p className="mt-0.5 font-serif italic text-[11px] text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                            «{v.text}»
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setVerses((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Quitar cita"
                        className="p-1 text-[#6B655E] hover:text-[#9F1239] cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 text-xs rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Guardando...' : 'Guardar en almanaque'}
              </button>
            </div>
          </form>
        )}

        {/* Entries for Selected Date */}
        <div className="space-y-3">
          {selectedDayEntries.map((entry) => (
            <div
              key={entry.id}
              className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                    {entry.kind === 'special_date' ? (
                      <Heart className="w-3 h-3 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    ) : (
                      <Church className="w-3 h-3 text-[#9F1239] dark:text-[#FDA4AF]" />
                    )}
                    <span>
                      {entry.kind === 'church_sunday'
                        ? 'Domingo en la iglesia'
                        : entry.kind === 'church_extra'
                          ? 'Día extra en la iglesia'
                          : 'Fecha juntos'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.authorName.split(' ')[0]}</span>
                  </p>
                  <h4 className="mt-0.5 text-sm font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                    {entry.title}
                  </h4>
                </div>
                {entry.authorId === me.uid && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label="Editar entrada"
                      className="p-1.5 rounded text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteAlmanacEntry(space.id, entry.id)}
                      aria-label="Eliminar entrada"
                      className="p-1.5 rounded text-[#6B655E] hover:text-[#9F1239] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {entry.notes && (
                <p className="text-xs text-[#1C1917] dark:text-[#EAE5DC] leading-relaxed whitespace-pre-wrap">
                  {entry.notes}
                </p>
              )}

              {entry.verses && entry.verses.length > 0 && (
                <div className="pt-1.5 space-y-1.5">
                  {entry.verses.map((v, i) => (
                    <button
                      key={`${v.bookId}-${v.chapter}-${v.verse}-${i}`}
                      type="button"
                      onClick={() => onNavigateToVerse(v.bookId, v.chapter, v.verse)}
                      className="w-full p-2.5 rounded-lg bg-[#F3EFE6]/70 dark:bg-[#24201C] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] text-left flex items-start justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums flex items-center gap-1.5">
                          <BookOpen className="w-3 h-3 shrink-0" />
                          {v.bookName} {v.chapter}:{v.verse}
                        </p>
                        {v.text && (
                          <p className="mt-1 font-serif text-[11px] italic text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                            «{v.text}»
                          </p>
                        )}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#6B655E] shrink-0 mt-0.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Recent Almanac History */}
      {entries.length > 0 && (
        <div className="pt-4 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-2.5">
          <p className="text-xs uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            Últimas fechas guardadas
          </p>
          <div className="divide-y divide-[#E5DFD3]/70 dark:divide-[#2E2924]/70">
            {entries.slice(0, 12).map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  setSelectedDate(entry.dateStr);
                  const [y, m] = entry.dateStr.split('-').map(Number);
                  setViewDate({ year: y, month: (m || 1) - 1 });
                  setFormOpen(false);
                }}
                className="w-full py-2.5 px-1 text-left flex items-center justify-between gap-3 hover:bg-[#F3EFE6]/50 dark:hover:bg-[#24201C]/50 rounded transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] truncate">
                    {entry.title}
                  </p>
                  <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                    {entry.dateStr}
                    {entry.verses.length > 0
                      ? ` · ${entry.verses.length} ${
                          entry.verses.length === 1 ? 'versículo' : 'versículos'
                        }`
                      : ''}
                  </p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#6B655E] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
