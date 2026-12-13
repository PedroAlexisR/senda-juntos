import { Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compactOnMobile?: boolean;
}

export function PWAInstallButton({ compactOnMobile = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Instalar Senda Juntos o crear acceso directo en tu dispositivo"
        aria-label="Instalar aplicación"
        className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'px-3 py-1.5 bg-[#1E3A8A]/10 text-[#1E3A8A] border border-[#1E3A8A]/30 hover:bg-[#1E3A8A]/15 dark:bg-[#93C5FD]/15 dark:text-[#93C5FD] dark:border-[#93C5FD]/30'
            : 'px-2.5 py-1.5 border border-[#E5DFD3] dark:border-[#2E2924] text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] hover:bg-[#F3EFE6]/60 dark:hover:bg-[#24201C]'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compactOnMobile ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Instalar app' : 'Instalar'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowGuide(false)}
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
                onClick={() => setShowGuide(false)}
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
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full py-2.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
