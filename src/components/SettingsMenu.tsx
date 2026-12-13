import {
  Bell,
  Bookmark,
  Check,
  Columns2,
  Download,
  HardDrive,
  LogOut,
  Moon,
  Settings,
  Share,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BIBLE_TRANSLATIONS, type TranslationCode } from '../types';
import { getViewportClampedPopoverStyle } from '../utils/popoverPosition';

interface SettingsMenuProps {
  translation: TranslationCode;
  onChangeTranslation: (translation: TranslationCode) => void;
  compareTranslation: TranslationCode | '';
  onChangeCompareTranslation: (translation: TranslationCode | '') => void;
  offlineCachedCount: number;
  onOpenOfflineModal: () => void;
  reminderTime: string;
  onReminderTimeChange: (time: string) => void;
  fontScale: 'sm' | 'md' | 'lg';
  onFontScaleChange: (scale: 'sm' | 'md' | 'lg') => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  bookmarkLabel: string;
  onGoToBookmark: () => void;
  onSignOut: () => void;
}

export function SettingsMenu({
  translation,
  onChangeTranslation,
  compareTranslation,
  onChangeCompareTranslation,
  offlineCachedCount,
  onOpenOfflineModal,
  reminderTime,
  onReminderTimeChange,
  fontScale,
  onFontScaleChange,
  darkMode,
  onToggleDarkMode,
  bookmarkLabel,
  onGoToBookmark,
  onSignOut,
}: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const updatePosition = useCallback(() => {
    setPanelStyle(
      getViewportClampedPopoverStyle(triggerRef.current, {
        preferredWidth: 320,
        preferredMaxHeight: 520,
        align: 'right',
        offset: 8,
        margin: 12,
      })
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', updatePosition);
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, updatePosition]);

  const handleInstallClick = async () => {
    setOpen(false);
    if (isInstallable) {
      await install();
      return;
    }
    setShowInstallGuide(true);
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Ajustes"
        aria-expanded={open}
        title="Ajustes y versión bíblica"
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer"
      >
        <Settings className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            style={panelStyle}
            className="z-[70] flex flex-col rounded-xl border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#E5DFD3] dark:border-[#2E2924] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[#1C1917] dark:text-[#EAE5DC] truncate">
                  Ajustes
                </h3>
                <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] truncate">
                  Traducción y preferencias de lectura
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar ajustes"
                className="p-1 rounded-md text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {/* Bible Translation */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B655E] dark:text-[#A8A095] mb-2">
                  Traducción de la Biblia
                </p>
                <div className="space-y-1.5">
                  {BIBLE_TRANSLATIONS.map((item) => {
                    const active = translation === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => onChangeTranslation(item.code)}
                        className={`w-full px-3 py-2.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1E3A8A] bg-[#1E3A8A]/8 dark:border-[#93C5FD]/60 dark:bg-[#93C5FD]/10 text-[#1E3A8A] dark:text-[#93C5FD]'
                            : 'border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                        }`}
                      >
                        <span className="text-xs font-medium">{item.name}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Parallel Translation Comparison */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B655E] dark:text-[#A8A095] mb-2 flex items-center gap-1.5">
                  <Columns2 className="w-3.5 h-3.5" />
                  Comparar versículos con
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeCompareTranslation('')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      compareTranslation === ''
                        ? 'border-[#1E3A8A] bg-[#1E3A8A]/10 text-[#1E3A8A] dark:border-[#93C5FD]/60 dark:text-[#93C5FD]'
                        : 'border-[#E5DFD3] dark:border-[#2E2924] text-[#6B655E] dark:text-[#A8A095] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                    }`}
                  >
                    Ninguna
                  </button>
                  {BIBLE_TRANSLATIONS.filter((t) => t.code !== translation).map((item) => {
                    const active = compareTranslation === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => onChangeCompareTranslation(item.code)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1E3A8A] bg-[#1E3A8A]/10 text-[#1E3A8A] dark:border-[#93C5FD]/60 dark:text-[#93C5FD]'
                            : 'border-[#E5DFD3] dark:border-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#24201C]'
                        }`}
                      >
                        {item.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Scale */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B655E] dark:text-[#A8A095] mb-2">
                  Tamaño de letra
                </p>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F3EFE6] dark:bg-[#141210]">
                  {(
                    [
                      { id: 'sm', label: 'Pequeña' },
                      { id: 'md', label: 'Normal' },
                      { id: 'lg', label: 'Grande' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onFontScaleChange(opt.id)}
                      className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        fontScale === opt.id
                          ? 'bg-white dark:bg-[#29241F] text-[#1C1917] dark:text-[#EAE5DC] shadow-xs'
                          : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Daily Reading Reminder */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B655E] dark:text-[#A8A095] flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5" />
                    Recordatorio diario
                  </p>
                  {reminderTime && (
                    <button
                      type="button"
                      onClick={() => onReminderTimeChange('')}
                      className="text-[11px] font-medium text-[#9F1239] dark:text-[#FDA4AF] hover:underline cursor-pointer"
                    >
                      Desactivar
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => onReminderTimeChange(e.target.value)}
                    aria-label="Hora de recordatorio diario"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] text-xs font-medium tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/35"
                  />
                  {!reminderTime && (
                    <button
                      type="button"
                      onClick={() => onReminderTimeChange('20:00')}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] text-xs font-medium hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] cursor-pointer shrink-0"
                    >
                      20:00
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                  Te avisa si aún no has leído hoy para cuidar su racha.
                </p>
              </div>

              {/* General Actions */}
              <div className="pt-2 border-t border-[#E5DFD3] dark:border-[#2E2924] space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenOfflineModal();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <HardDrive className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    Lectura sin internet
                  </span>
                  <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                    {offlineCachedCount > 0 ? `${offlineCachedCount} cap.` : 'Descargar'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {darkMode ? (
                      <Sun className="w-4 h-4 text-amber-500" />
                    ) : (
                      <Moon className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    )}
                    {darkMode ? 'Cambiar a modo día' : 'Cambiar a modo noche'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onGoToBookmark();
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Bookmark className="w-4 h-4 text-[#1E3A8A] dark:text-[#93C5FD]" />
                    Ir a mi marcador
                  </span>
                  <span className="text-[11px] text-[#6B655E] dark:text-[#A8A095] tabular-nums">
                    {bookmarkLabel}
                  </span>
                </button>

                {!isInstalled && (
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="w-full px-3 py-2 rounded-lg text-xs font-medium text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#1E3A8A]/8 dark:hover:bg-[#93C5FD]/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{isInstallable ? 'Instalar aplicación' : 'Crear acceso directo'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-medium text-[#9F1239] dark:text-[#FDA4AF] hover:bg-[#9F1239]/8 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showInstallGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowInstallGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#191613] p-6 shadow-2xl text-[#1C1917] dark:text-[#EAE5DC]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-semibold leading-tight">
                      Instalar Senda Juntos
                    </h3>
                    <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095]">
                      Úsala como app con acceso directo
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstallGuide(false)}
                  aria-label="Cerrar guía"
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE6] dark:hover:bg-[#24201C] text-[#6B655E] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-2.5 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC] tabular-nums">
                      1.
                    </span>
                    <span>
                      Toca el botón{' '}
                      <strong className="text-[#1C1917] dark:text-[#EAE5DC] inline-flex items-center gap-1">
                        Compartir <Share className="w-3 h-3 inline" />
                      </strong>{' '}
                      en la barra de Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC] tabular-nums">
                      2.
                    </span>
                    <span>
                      Desliza hacia abajo y elige{' '}
                      <strong className="text-[#1C1917] dark:text-[#EAE5DC]">
                        «Añadir a pantalla de inicio»
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-semibold text-[#1C1917] dark:text-[#EAE5DC] tabular-nums">
                      3.
                    </span>
                    <span>
                      Pulsa{' '}
                      <strong className="text-[#1C1917] dark:text-[#EAE5DC]">Añadir</strong> para
                      abrirla en pantalla completa.
                    </span>
                  </li>
                </ol>
              ) : (
                <div className="mt-4 space-y-3 text-xs text-[#6B655E] dark:text-[#A8A095] leading-relaxed">
                  <p>
                    Abre la web en una pestaña directa del navegador (fuera de vistas previas) para
                    ver la instalación automática, o sigue estos pasos:
                  </p>
                  <ul className="space-y-2">
                    <li>
                      <strong className="text-[#1C1917] dark:text-[#EAE5DC]">Android (Chrome):</strong>{' '}
                      Menú <strong className="text-[#1C1917] dark:text-[#EAE5DC]">⋮</strong> →{' '}
                      <em>«Instalar aplicación»</em> o <em>«Añadir a pantalla de inicio»</em>.
                    </li>
                    <li>
                      <strong className="text-[#1C1917] dark:text-[#EAE5DC]">
                        PC / Mac (Chrome o Edge):
                      </strong>{' '}
                      Icono de instalar en la barra de direcciones o menú{' '}
                      <em>«Guardar y compartir» → «Instalar Senda Juntos» / «Crear acceso directo»</em>
                      .
                    </li>
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
