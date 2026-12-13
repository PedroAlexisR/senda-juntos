import {
  ArrowRight,
  BookOpen,
  Check,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  formatPlanReadingsLabel,
  getPlanCurrentDayIndex,
  getPlanDayReadings,
  READING_PLAN_PRESETS,
} from '../data/readingPlans';
import {
  createReadingPlan,
  deleteReadingPlan,
  togglePlanDayCompleted,
  updateReadingPlanStatus,
} from '../services/coupleStore';
import type { ReadingPlan, Space, SpaceMember } from '../types';
import { toLocalDateStr } from '../utils/readingStats';

interface ReadingPlansPanelProps {
  space: Space;
  me: SpaceMember;
  partner: SpaceMember | null;
  plans: ReadingPlan[];
  onNavigateToVerse: (bookId: number, chapter: number, verse: number) => void;
}

export function ReadingPlansPanel({
  space,
  me,
  partner,
  plans,
  onNavigateToVerse,
}: ReadingPlansPanelProps) {
  const [creatingPresetId, setCreatingPresetId] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);

  const activePlans = plans.filter((p) => p.status === 'active');
  const otherPlans = plans.filter((p) => p.status !== 'active');

  const handleStartPreset = async (presetId: string) => {
    const preset = READING_PLAN_PRESETS.find((p) => p.id === presetId);
    if (!preset || creatingPresetId) return;
    setCreatingPresetId(presetId);
    try {
      await createReadingPlan({
        spaceId: space.id,
        presetId: preset.id,
        title: preset.title,
        createdBy: me.uid,
        startDate: toLocalDateStr(),
        dailyTarget: preset.dailyTarget,
        totalDays: preset.totalDays,
      });
      setShowPicker(false);
    } finally {
      setCreatingPresetId(null);
    }
  };

  const renderPlanCard = (plan: ReadingPlan) => {
    const myDays = plan.completedByMember?.[me.uid] ?? [];
    const partnerDays = partner ? plan.completedByMember?.[partner.uid] ?? [] : [];
    const todayIndex = getPlanCurrentDayIndex(plan.startDate, plan.totalDays);
    const todayReadings = getPlanDayReadings(plan.presetId, todayIndex);
    const todayLabel = formatPlanReadingsLabel(todayReadings);
    const isTodayDoneByMe = myDays.includes(todayIndex);
    const isTodayDoneByPartner = partnerDays.includes(todayIndex);

    const myPct = Math.round((myDays.length / plan.totalDays) * 100);
    const partnerPct = Math.round((partnerDays.length / plan.totalDays) * 100);
    const isExpanded = expandedPlanId === plan.id;

    return (
      <div
        key={plan.id}
        className="rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] p-4 space-y-3.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-display text-xl font-semibold leading-tight text-[#1C1917] dark:text-[#EAE5DC]">
              {plan.title}
            </h4>
            <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] mt-0.5 tabular-nums">
              Día {todayIndex} de {plan.totalDays} · Inicio {plan.startDate}
              {plan.status === 'paused'
                ? ' · En pausa'
                : plan.status === 'completed'
                  ? ' · Completado'
                  : ''}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {plan.status !== 'completed' && (
              <button
                type="button"
                disabled={busyPlanId === plan.id}
                onClick={() => {
                  setBusyPlanId(plan.id);
                  void updateReadingPlanStatus(
                    space.id,
                    plan.id,
                    plan.status === 'active' ? 'paused' : 'active'
                  ).finally(() => setBusyPlanId(null));
                }}
                title={plan.status === 'active' ? 'Pausar plan' : 'Reanudar plan'}
                className="p-1.5 rounded-lg text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer"
              >
                {plan.status === 'active' ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {confirmDeleteId === plan.id ? (
              <button
                type="button"
                onClick={() => {
                  setBusyPlanId(plan.id);
                  void deleteReadingPlan(space.id, plan.id).finally(() => {
                    setBusyPlanId(null);
                    setConfirmDeleteId(null);
                  });
                }}
                className="px-2 py-1 rounded-md bg-[#9F1239] text-white text-[11px] font-medium cursor-pointer"
              >
                Confirmar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(plan.id)}
                title="Eliminar plan"
                className="p-1.5 rounded-lg text-[#6B655E] hover:text-[#9F1239] hover:bg-[#9F1239]/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Today's Reading Callout */}
        {plan.status === 'active' && todayReadings.length > 0 && (
          <div className="p-3 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1E3A8A] dark:text-[#93C5FD]">
                Lectura de hoy · Día {todayIndex}
              </span>
              {partner && (
                <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                  {isTodayDoneByPartner
                    ? `${partner.displayName.split(' ')[0]} ya leyó hoy ✓`
                    : `${partner.displayName.split(' ')[0]} pendiente`}
                </span>
              )}
            </div>

            <p className="text-sm font-medium text-[#1C1917] dark:text-[#EAE5DC] tabular-nums">
              {todayLabel}
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onNavigateToVerse(todayReadings[0].bookId, todayReadings[0].chapter, 1)
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Ir a leer</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={busyPlanId === plan.id}
                onClick={() => {
                  setBusyPlanId(plan.id);
                  void togglePlanDayCompleted(
                    space.id,
                    plan.id,
                    me.uid,
                    todayIndex,
                    myDays
                  ).finally(() => setBusyPlanId(null));
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  isTodayDoneByMe
                    ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                    : 'border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isTodayDoneByMe ? 'Completado' : 'Marcar día'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Dual Partner Progress */}
        <div className="space-y-2 text-xs">
          <div>
            <div className="flex justify-between mb-1 tabular-nums">
              <span className="font-medium text-[#1E3A8A] dark:text-[#93C5FD]">
                {me.displayName.split(' ')[0]} (Tú)
              </span>
              <span className="text-[#6B655E] dark:text-[#A8A095]">
                {myDays.length}/{plan.totalDays} días ({myPct}%)
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E5DFD3]/70 dark:bg-[#2E2924] overflow-hidden">
              <div
                className="h-full bg-[#1E3A8A] transition-all"
                style={{ width: `${Math.min(100, myPct)}%` }}
              />
            </div>
          </div>

          {partner && (
            <div>
              <div className="flex justify-between mb-1 tabular-nums">
                <span className="font-medium text-[#9F1239] dark:text-[#FDA4AF]">
                  {partner.displayName.split(' ')[0]}
                </span>
                <span className="text-[#6B655E] dark:text-[#A8A095]">
                  {partnerDays.length}/{plan.totalDays} días ({partnerPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E5DFD3]/70 dark:bg-[#2E2924] overflow-hidden">
                <div
                  className="h-full bg-[#9F1239] transition-all"
                  style={{ width: `${Math.min(100, partnerPct)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Expandable Day Grid */}
        <div>
          <button
            type="button"
            onClick={() => setExpandedPlanId(isExpanded ? null : plan.id)}
            className="text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
          >
            {isExpanded ? 'Ocultar calendario de días' : `Ver todos los días (${plan.totalDays})`}
          </button>

          {isExpanded && (
            <div className="mt-2.5 max-h-52 overflow-y-auto divide-y divide-[#E5DFD3]/60 dark:divide-[#2E2924]/60 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18]">
              {Array.from({ length: plan.totalDays }, (_, i) => i + 1).map((day) => {
                const dayReadings = getPlanDayReadings(plan.presetId, day);
                const doneMe = myDays.includes(day);
                const donePartner = partnerDays.includes(day);
                return (
                  <div
                    key={day}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                      day === todayIndex ? 'bg-[#1E3A8A]/5 dark:bg-[#93C5FD]/10' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (dayReadings[0]) {
                          onNavigateToVerse(dayReadings[0].bookId, dayReadings[0].chapter, 1);
                        }
                      }}
                      className="min-w-0 text-left hover:underline cursor-pointer"
                    >
                      <span className="font-semibold tabular-nums mr-1.5">Día {day}:</span>
                      <span className="text-[#6B655E] dark:text-[#A8A095]">
                        {formatPlanReadingsLabel(dayReadings)}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {donePartner && (
                        <span
                          className="w-2 h-2 rounded-full bg-[#9F1239] dark:bg-[#FDA4AF]"
                          title={`${partner?.displayName.split(' ')[0] || 'Pareja'} completó este día`}
                        />
                      )}
                      {plan.status === 'active' && (
                        <button
                          type="button"
                          onClick={() =>
                            void togglePlanDayCompleted(space.id, plan.id, me.uid, day, myDays)
                          }
                          aria-label={`Marcar día ${day}`}
                          className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer ${
                            doneMe
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'border-[#E5DFD3] dark:border-[#2E2924] text-transparent hover:border-[#1E3A8A]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-2xl font-semibold">Planes juntos</h3>
        {(plans.length > 0 || showPicker) && (
          <button
            type="button"
            onClick={() => setShowPicker((s) => !s)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showPicker ? 'Cerrar catálogo' : 'Nuevo plan'}
          </button>
        )}
      </div>

      {activePlans.map(renderPlanCard)}

      {(plans.length === 0 || showPicker) && (
        <div className="space-y-2.5">
          <p className="text-xs text-[#6B655E] dark:text-[#A8A095]">
            Elijan un plan para avanzar capítulo a capítulo juntos cada día:
          </p>
          {READING_PLAN_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="p-3.5 rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#1C1917] dark:text-[#EAE5DC]">
                    {preset.title}
                  </h4>
                  <p className="text-xs text-[#6B655E] dark:text-[#A8A095] mt-0.5 leading-relaxed">
                    {preset.description}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#1E3A8A] dark:text-[#93C5FD] tabular-nums shrink-0">
                  {preset.totalDays} días
                </span>
              </div>
              <button
                type="button"
                disabled={creatingPresetId === preset.id}
                onClick={() => void handleStartPreset(preset.id)}
                className="w-full py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 cursor-pointer disabled:opacity-60"
              >
                {creatingPresetId === preset.id ? 'Creando plan...' : 'Iniciar este plan juntos'}
              </button>
            </div>
          ))}
        </div>
      )}

      {otherPlans.length > 0 && (
        <div className="pt-2 space-y-3">
          <p className="text-[11px] uppercase tracking-widest text-[#6B655E] dark:text-[#A8A095]">
            Pausados o finalizados
          </p>
          {otherPlans.map(renderPlanCard)}
        </div>
      )}
    </div>
  );
}
