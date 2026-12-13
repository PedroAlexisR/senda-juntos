import type { User } from 'firebase/auth';
import { ArrowRight, BookOpen, HeartHandshake, LogOut, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle, signOutUser } from '../firebase';
import { createCoupleSpace, joinCoupleSpaceByCode } from '../services/coupleStore';
import { PWAInstallButton } from './PWAInstallButton';
import welcomeTableImg from '../assets/images/welcome_scripture_table_1797128887577.jpg';

interface AuthOnboardingProps {
  user: User | null;
  initialJoinCode: string;
  onSpaceReady: (spaceId: string) => void;
}

export function AuthOnboarding({ user, initialJoinCode, onSpaceReady }: AuthOnboardingProps) {
  const [mode, setMode] = useState<'create' | 'join'>(initialJoinCode ? 'join' : 'create');
  const [spaceName, setSpaceName] = useState('Nuestro Espacio Bíblico');
  const [inviteCode, setInviteCode] = useState(initialJoinCode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [imgError, setImgError] = useState(false);

  const handleLogin = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Se cerró la ventana de acceso antes de completar el inicio de sesión.'
          : 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const id = await createCoupleSpace(user, spaceName);
      onSpaceReady(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear el espacio.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const id = await joinCoupleSpaceByCode(user, inviteCode);
      onSpaceReady(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo unir al espacio.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] flex flex-col">
      <header className="border-b border-[#E5DFD3] dark:border-[#2E2924] px-6 lg:px-12 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-2xl font-semibold tracking-tight whitespace-nowrap shrink-0">
          Senda Juntos
        </span>
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton compactOnMobile />
          {user ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLogin()}
              disabled={busy}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1E3A8A] text-white hover:bg-[#1E3A8A]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              Entrar con Google
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-12 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        <section className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs uppercase tracking-[0.2em] text-[#6B655E] dark:text-[#A8A095]">
            Lectura bíblica cooperativa para dos
          </p>
          <h1 className="mt-4 font-display text-4xl sm:text-5xl font-semibold leading-[1.08] tracking-tight text-balance">
            {user
              ? `Hola, ${user.displayName?.split(' ')[0] || 'bienvenido'}. Preparen su espacio de lectura.`
              : 'Leer la Escritura juntos, verso a verso y en tiempo real.'}
          </h1>
          <p className="mt-5 text-base text-[#6B655E] dark:text-[#A8A095] leading-relaxed max-w-lg">
            Ve exactamente en qué capítulo y versículo está tu pareja, guarda dónde te quedaste,
            comparte anotaciones, conversa al instante, abre debates sobre un pasaje y envíale un
            aviso directo para leer un versículo juntos.
          </p>

          <div className="mt-6 pt-6 border-t border-[#E5DFD3] dark:border-[#2E2924] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#6B655E] dark:text-[#A8A095]">
            <div>
              <p className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">Presencia en vivo</p>
              <p className="mt-1">Ubicación y progreso compartido al instante.</p>
            </div>
            <div>
              <p className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">Debates y notas</p>
              <p className="mt-1">Subrayados y diálogos anclados a cada versículo.</p>
            </div>
            <div>
              <p className="font-semibold text-[#1C1917] dark:text-[#EAE5DC]">Chat y avisos</p>
              <p className="mt-1">Besos, abrazos, notas y alertas de lectura rápida.</p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-lg border border-[#9F1239]/30 bg-[#9F1239]/5 text-sm text-[#9F1239] dark:text-[#FDA4AF]"
            >
              {errorMsg}
            </div>
          )}

          {!user ? (
            <div className="mt-8">
              <button
                type="button"
                onClick={() => void handleLogin()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer disabled:opacity-60"
              >
                <BookOpen className="w-4 h-4" />
                {busy ? 'Conectando...' : 'Comenzar con tu cuenta de Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="mt-3 text-xs text-[#6B655E] dark:text-[#A8A095]">
                Tu sesión privada sincroniza todo entre tus dispositivos y los de tu pareja.
              </p>
            </div>
          ) : (
            <div className="mt-8 border border-[#E5DFD3] dark:border-[#2E2924] bg-white dark:bg-[#1E1B18] rounded-xl p-6">
              <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#29241F] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setErrorMsg('');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'create'
                      ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                      : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
                  }`}
                >
                  Crear nuevo espacio
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    setErrorMsg('');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'join'
                      ? 'bg-white dark:bg-[#141210] text-[#1C1917] dark:text-[#EAE5DC] shadow-sm'
                      : 'text-[#6B655E] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#EAE5DC]'
                  }`}
                >
                  Tengo un código de mi pareja
                </button>
              </div>

              {mode === 'create' ? (
                <form onSubmit={(e) => void handleCreateSpace(e)} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="space-name"
                      className="block text-xs font-medium text-[#6B655E] dark:text-[#A8A095] mb-1.5"
                    >
                      Nombre de su espacio
                    </label>
                    <input
                      id="space-name"
                      type="text"
                      required
                      maxLength={80}
                      value={spaceName}
                      onChange={(e) => setSpaceName(e.target.value)}
                      placeholder="Ej. Lectura de Sofía y Mateo"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/40"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#1E3A8A]/90 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    {busy ? 'Creando espacio...' : 'Crear espacio y generar código'}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleJoinSpace(e)} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="invite-code"
                      className="block text-xs font-medium text-[#6B655E] dark:text-[#A8A095] mb-1.5"
                    >
                      Código de invitación
                    </label>
                    <input
                      id="invite-code"
                      type="text"
                      required
                      maxLength={16}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="Ej. AMOR-7K4M"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tracking-wider uppercase rounded-lg border border-[#E5DFD3] dark:border-[#2E2924] bg-[#FBF9F5] dark:bg-[#141210] focus:outline-none focus:ring-2 focus:ring-[#9F1239]/40"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#9F1239] text-white text-sm font-medium hover:bg-[#9F1239]/90 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <HeartHandshake className="w-4 h-4" />
                    {busy ? 'Uniéndome...' : 'Unirme al espacio de mi pareja'}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        <aside className="lg:col-span-6 flex">
          <div className="w-full rounded-xl overflow-hidden border border-[#E5DFD3] dark:border-[#2E2924] bg-[#F3EFE6] dark:bg-[#1E1B18] relative min-h-[320px]">
            {!imgError ? (
              <img
                src={welcomeTableImg}
                alt="Biblia abierta sobre mesa de roble junto a dos tazas de café"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center">
                <BookOpen className="w-10 h-10 text-[#6B655E] mb-3" />
                <p className="font-display text-2xl italic text-[#1C1917] dark:text-[#EAE5DC]">
                  «Lámpara es a mis pies tu palabra, y lumbrera a mi camino.»
                </p>
                <p className="mt-2 text-xs text-[#6B655E] dark:text-[#A8A095]">Salmos 119:105</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-white">
              <p className="font-display text-xl italic leading-snug">
                «Mejores son dos que uno; porque tienen mejor paga de su trabajo.»
              </p>
              <p className="mt-1 text-xs text-white/80">Eclesiastés 4:9 · Reina-Valera 1960</p>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
