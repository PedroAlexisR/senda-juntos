import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface AudioMessagePlayerProps {
  src: string;
  durationSec?: number;
  isMine: boolean;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AudioMessagePlayer({ src, durationSec = 0, isMine }: AudioMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);
  const [codecError, setCodecError] = useState(false);

  useEffect(() => {
    setDuration(durationSec);
    setCurrentTime(0);
    setPlaying(false);
    setCodecError(false);
  }, [src, durationSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  if (!src) {
    return (
      <span className="text-xs italic opacity-75">Audio no disponible</span>
    );
  }

  if (codecError) {
    return (
      <span className="text-xs italic opacity-80">
        Audio no compatible en este navegador ({formatClock(duration)})
      </span>
    );
  }

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    try {
      el.playbackRate = playbackRate;
      await el.play();
      setPlaying(true);
    } catch {
      setCodecError(true);
      setPlaying(false);
    }
  };

  const total = duration > 0 && Number.isFinite(duration) ? duration : durationSec || 1;
  const pct = Math.min(100, Math.max(0, (currentTime / total) * 100));

  return (
    <div className="flex items-center gap-2.5 min-w-[205px] sm:min-w-[230px]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setCodecError(true);
          setPlaying(false);
        }}
      />

      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={playing ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-[#1E3A8A] hover:bg-[#1E3A8A]/90 text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          className={`relative h-1.5 rounded-full overflow-hidden ${
            isMine ? 'bg-white/25' : 'bg-[#E5DFD3] dark:bg-[#3A342E]'
          }`}
        >
          <div
            className={`h-full transition-all duration-100 ${
              isMine ? 'bg-white' : 'bg-[#1E3A8A] dark:bg-[#93C5FD]'
            }`}
            style={{ width: `${pct}%` }}
          />
          <input
            type="range"
            min={0}
            max={total}
            step={0.1}
            value={Math.min(currentTime, total)}
            aria-label="Posición del audio"
            onChange={(e) => {
              const next = Number(e.target.value);
              setCurrentTime(next);
              if (audioRef.current) {
                audioRef.current.currentTime = next;
              }
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between text-[10px] tabular-nums opacity-85">
          <span>{formatClock(playing || currentTime > 0 ? currentTime : duration)}</span>
          <button
            type="button"
            onClick={() => setPlaybackRate((r) => (r === 1 ? 1.5 : 1))}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
              isMine
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-[#E5DFD3]/70 dark:bg-[#2E2924] text-[#1C1917] dark:text-[#EAE5DC]'
            }`}
            title="Cambiar velocidad de reproducción"
          >
            {playbackRate}×
          </button>
        </div>
      </div>
    </div>
  );
}
