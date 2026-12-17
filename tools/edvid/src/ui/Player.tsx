import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

export type PlayerHandle = {
  seekTo: (seconds: number) => void;
  play: () => void;
  pause: () => void;
};

export type PlayerSource = { id: string; label: string; url: string };

type Props = {
  sources: PlayerSource[];
  onTimeUpdate?: (seconds: number) => void;
  onOpenStudio?: () => void;
  studioLabel?: string;
  /** Raw's virtual playlist (Fase 1) drives its own pill-styled transport
   * row, the native browser scrubber would show a second, conflicting set
   * of controls and doesn't match the reference tool's chrome. Off by
   * default so dynamic-edit's existing native-controls behaviour is
   * untouched. */
  hideNativeControls?: boolean;
  muted?: boolean;
  onPlayingChange?: (playing: boolean) => void;
  onEnded?: () => void;
};

/**
 * Plain HTML5 <video>, deliberately. No @remotion/player (version skew,
 * staticFile breaks across projects) and no `remotion still` scrubbing
 * (seconds per frame). Effects only render for real in the project's own
 * Remotion Studio, see onOpenStudio.
 */
export const Player = forwardRef<PlayerHandle, Props>(
  ({ sources, onTimeUpdate, onOpenStudio, studioLabel, hideNativeControls, muted, onPlayingChange, onEnded }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [activeId, setActiveId] = useState(sources[0]?.id ?? "");

    useImperativeHandle(ref, () => ({
      // Unchanged from before hideNativeControls existed: dynamic-edit's
      // Panel relies on a seek auto-resuming playback when paused.
      seekTo: (seconds: number) => {
        const el = videoRef.current;
        if (!el) return;
        el.currentTime = seconds;
        if (el.paused) el.play().catch(() => {});
      },
      play: () => {
        videoRef.current?.play().catch(() => {});
      },
      pause: () => {
        videoRef.current?.pause();
      },
    }));

    const active = sources.find((s) => s.id === activeId) ?? sources[0];

    const handleSourceChange = (e: ChangeEvent<HTMLSelectElement>) => {
      setActiveId(e.target.value);
    };

    return (
      <div className="flex flex-col gap-2">
        <video
          ref={videoRef}
          key={active?.url}
          src={active?.url}
          controls={!hideNativeControls}
          muted={muted}
          preload="metadata"
          onTimeUpdate={(e) => onTimeUpdate?.(e.currentTarget.currentTime)}
          onPlay={() => onPlayingChange?.(true)}
          onPause={() => onPlayingChange?.(false)}
          onEnded={onEnded}
          className="aspect-video w-full rounded-md border border-border bg-black"
        >
          <track kind="captions" />
        </video>
        <div className="flex items-center justify-between gap-3">
          {sources.length > 1 ? (
            <div className="flex items-center gap-2">
              <label htmlFor="player-source" className="text-xs font-medium text-text-muted">
                Fonte do preview
              </label>
              <select
                id="player-source"
                value={activeId}
                onChange={handleSourceChange}
                className="min-h-11 rounded-md border border-border-strong bg-surface-2 px-2 py-1 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="text-xs text-text-muted">{sources[0]?.label}</span>
          )}
          {onOpenStudio ? (
            <button
              type="button"
              onClick={onOpenStudio}
              className="min-h-11 rounded-md border border-border-strong bg-surface-2 px-3 text-sm font-medium text-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {studioLabel ?? "Abrir Remotion Studio"}
            </button>
          ) : null}
        </div>
      </div>
    );
  },
);

Player.displayName = "Player";
