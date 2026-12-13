import {
  Bell,
  BellRing,
  CheckCheck,
  Highlighter,
  MessageCircle,
  MessageSquarePlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getViewportClampedPopoverStyle } from '../utils/popoverPosition';

export interface NotificationFeedItem {
  id: string;
  kind: 'message' | 'annotation' | 'debate' | 'alert';
  title: string;
  subtitle: string;
  timeLabel: string;
  unread: boolean;
  onSelect: () => void;
}

interface NotificationMenuProps {
  items: NotificationFeedItem[];
  unreadCount: number;
  soundEnabled: boolean;
  browserNotifPermission: NotificationPermission | 'unsupported';
  onToggleSound: () => void;
  onRequestBrowserNotif: () => void;
  onMarkAllRead: () => void;
}

export function NotificationMenu({
  items,
  unreadCount,
  soundEnabled,
  browserNotifPermission,
  onToggleSound,
  onRequestBrowserNotif,
  onMarkAllRead,
}: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    setPanelStyle(
      getViewportClampedPopoverStyle(triggerRef.current, {
        preferredWidth: 384,
        preferredMaxHeight: 460,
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

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Centro de notificaciones"
        aria-expanded={open}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] text-[#1C1917] dark:text-[#EAE5DC] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9F1239] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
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
                  Notificaciones y señales
                </h3>
                <p className="text-[11px] text-[#6B655E] dark:text-[#A8A095] truncate">
                  Actividad reciente de tu pareja
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    title="Marcar todo como visto"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md text-[#1E3A8A] dark:text-[#93C5FD] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Visto
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar notificaciones"
                  className="p-1 rounded-md text-[#6B655E] hover:bg-[#F3EFE6] dark:hover:bg-[#29241F] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Sound & Browser Push Controls */}
            <div className="px-4 py-2.5 bg-[#FBF9F5] dark:bg-[#141210] border-b border-[#E5DFD3] dark:border-[#2E2924] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <button
                type="button"
                onClick={onToggleSound}
                className="inline-flex items-center gap-1.5 font-medium text-[#1C1917] dark:text-[#EAE5DC] hover:text-[#1E3A8A] dark:hover:text-[#93C5FD] cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-[#93C5FD]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#6B655E]" />
                )}
                {soundEnabled ? 'Sonido activo' : 'Sonido silenciado'}
              </button>

              {browserNotifPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestBrowserNotif}
                  disabled={browserNotifPermission === 'granted'}
                  className="text-[11px] font-medium text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] disabled:opacity-70 cursor-pointer"
                >
                  {browserNotifPermission === 'granted'
                    ? 'Avisos del navegador activos'
                    : browserNotifPermission === 'denied'
                      ? 'Avisos bloqueados en navegador'
                      : 'Activar avisos del navegador'}
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E5DFD3]/70 dark:divide-[#2E2924]/70">
              {items.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-[#6B655E] dark:text-[#A8A095]">
                  No hay notificaciones recientes todavía.
                </div>
              ) : (
                items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      setOpen(false);
                    }}
                    className={`w-full px-4 py-3 text-left flex items-start gap-3 transition-colors hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C] cursor-pointer ${
                      item.unread ? 'bg-[#1E3A8A]/[0.03] dark:bg-[#93C5FD]/[0.04]' : ''
                    }`}
                  >
                    <div className="mt-0.5 text-[#1E3A8A] dark:text-[#93C5FD] shrink-0">
                      {item.kind === 'alert' && (
                        <BellRing className="w-4 h-4 text-[#9F1239] dark:text-[#FDA4AF]" />
                      )}
                      {item.kind === 'message' && <MessageCircle className="w-4 h-4" />}
                      {item.kind === 'annotation' && <Highlighter className="w-4 h-4" />}
                      {item.kind === 'debate' && <MessageSquarePlus className="w-4 h-4" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1C1917] dark:text-[#EAE5DC] truncate">
                          {item.title}
                        </span>
                        <span className="text-[10px] text-[#6B655E] dark:text-[#A8A095] tabular-nums shrink-0">
                          {item.timeLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#6B655E] dark:text-[#A8A095] line-clamp-2">
                        {item.subtitle}
                      </p>
                    </div>
                    {item.unread && (
                      <span className="w-2 h-2 rounded-full bg-[#9F1239] shrink-0 mt-1.5" />
                    )}
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
