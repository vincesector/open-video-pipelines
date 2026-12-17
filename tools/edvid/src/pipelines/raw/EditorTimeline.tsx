import { useRef, useState } from "react";
import { cutOffsets, type Beat, type Visual } from "./editSchema";

type Props = {
  fps: number;
  beats: Beat[];
  visual: Visual | undefined;
  totalDurationFrames: number; // CUT frames
  currentCutSeconds: number;
  playing: boolean;
  muted: boolean;
  onPlayPause: () => void;
  onMuteToggle: () => void;
  onSeekSeconds: (seconds: number) => void;
  selectedBeatId: string | null;
  onSelectBeat: (id: string) => void;
  thumbnailFor: (beat: Beat) => string | undefined;
};

/** "0:36.97", clock format for the transport readout, distinct from
 * Timeline.tsx's `formatTimecode` (1-decimal, used for tooltips elsewhere). */
const formatClock = (seconds: number): string => {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${m}:${rem.toFixed(2).padStart(5, "0")}`;
};

const ICON_PROPS = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const FlagIcon = () => (
  <svg {...ICON_PROPS}><path d="M5 3v18" /><path d="M5 4h11l-2.5 4L16 12H5" /></svg>
);
const CaptionsIcon = () => (
  <svg {...ICON_PROPS}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 13h3M7 16h7M14 13h3" /></svg>
);
const FilmIcon = () => (
  <svg {...ICON_PROPS}><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M3 9h18M3 15h18M9 4v16M15 4v16" /></svg>
);
const SpeakerIcon = () => (
  <svg {...ICON_PROPS}><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="M17 8a5 5 0 0 1 0 8" /></svg>
);
const TypeIcon = () => (
  <svg {...ICON_PROPS}><path d="M5 5h14M12 5v14" /></svg>
);
const ImageIcon = () => (
  <svg {...ICON_PROPS}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M21 17l-5.5-5.5L9 18" /></svg>
);
const MusicIcon = () => (
  <svg {...ICON_PROPS}><path d="M9 18V5l10-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="16" cy="16" r="3" /></svg>
);
const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7Z" /></svg>
);
const PauseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" /><rect x="14" y="5" width="4" height="14" /></svg>
);
const MuteIcon = ({ muted }: { muted: boolean }) => (
  <svg {...ICON_PROPS}>
    <path d="M4 9v6h4l5 4V5L8 9H4Z" />
    {muted ? <path d="M17 9l5 5M22 9l-5 5" /> : <path d="M17 8a5 5 0 0 1 0 8" />}
  </svg>
);

// Beat labels sit over photographic thumbnails, which axe can't verify
// contrast against, the gradient scrim above plus this doubled shadow is
// the defensive fix so white text stays legible over any real footage.
const TEXT_ON_THUMB_SHADOW: React.CSSProperties = {
  textShadow: "0 1px 3px rgba(0,0,0,0.95), 0 1px 8px rgba(0,0,0,0.95)",
};

const MIN_PX_PER_SECOND = 20;
const MAX_PX_PER_SECOND = 240;
const DEFAULT_PX_PER_SECOND = 70;

/** A deterministic decorative squiggle, not an extracted amplitude analysis
 *, there is no real waveform data available here, only chrome that reads
 * as "this is the audio track" the way every NLE draws one. */
const pseudoWaveform = (seed: number, bars: number): number[] =>
  Array.from({ length: bars }, (_, i) => {
    const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return 0.25 + Math.abs(v - Math.floor(v)) * 0.7;
  });

/**
 * The reference tool's centrepiece: transport controls plus a multi-track
 * timeline (ruler, orange playhead, one row per track type with a left-gutter
 * icon). The "video" row is the narrative beat blocks, labelled by beat.id,
 * never by filename, per the brief. Fase-2-only rows (captions/text/inserts/
 * music) render empty-but-present before the Fase 2 pass has run, same
 * "never hidden" rule the rest of this panel follows for unknown/missing data.
 */
export const EditorTimeline = ({
  fps,
  beats,
  visual,
  totalDurationFrames,
  currentCutSeconds,
  playing,
  muted,
  onPlayPause,
  onMuteToggle,
  onSeekSeconds,
  selectedBeatId,
  onSelectBeat,
  thumbnailFor,
}: Props) => {
  const [pxPerSecond, setPxPerSecond] = useState(DEFAULT_PX_PER_SECOND);
  const scrollRef = useRef<HTMLDivElement>(null);

  const totalSeconds = Math.max(0.1, totalDurationFrames / fps);
  const contentWidth = Math.max(1, totalSeconds * pxPerSecond);
  const offsets = cutOffsets(beats);
  const currentBeat = beats.find((b) => {
    const start = (offsets[b.id] ?? 0) / fps;
    const end = start + (b.out - b.in) / fps;
    return currentCutSeconds >= start && currentCutSeconds < end;
  });

  const ticks = Array.from({ length: Math.floor(totalSeconds / 2) + 1 }, (_, i) => i * 2);

  const handleFit = () => {
    const width = scrollRef.current?.clientWidth ?? 800;
    setPxPerSecond(Math.min(MAX_PX_PER_SECOND, Math.max(MIN_PX_PER_SECOND, width / totalSeconds)));
  };

  const seekFromClientX = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const seconds = Math.min(totalSeconds, Math.max(0, (clientX - rect.left) / pxPerSecond));
    onSeekSeconds(seconds);
  };

  const laneClick = (e: React.MouseEvent<HTMLDivElement>) => seekFromClientX(e.clientX, e.currentTarget);

  return (
    <div className="flex flex-col gap-3">
      {/* transport row */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-3">
        <button
          type="button"
          onClick={onPlayPause}
          aria-label={playing ? "Pausar" : "Reproduzir"}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-chrome-accent text-black hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          type="button"
          onClick={onMuteToggle}
          aria-label={muted ? "Reativar áudio" : "Mudo"}
          aria-pressed={muted}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-md border border-border-strong text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <MuteIcon muted={muted} />
        </button>
        <span className="font-mono text-sm tabular-nums text-text">
          {formatClock(currentCutSeconds)} <span className="text-text-muted">/ {formatClock(totalSeconds)}</span>
        </span>
        <span
          className="flex items-center gap-1.5 rounded-full border border-chrome-accent/50 bg-chrome-accent/10 px-3 py-1 text-xs font-semibold text-chrome-accent"
          title="Beat sob o playhead"
        >
          <FlagIcon />
          IN {currentBeat?.id ?? ""}
        </span>

        <div className="ml-auto flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-text-muted">
            zoom
            <input
              type="range"
              min={MIN_PX_PER_SECOND}
              max={MAX_PX_PER_SECOND}
              step={5}
              value={pxPerSecond}
              onChange={(e) => setPxPerSecond(Number(e.target.value))}
              className="accent-chrome-accent"
            />
          </label>
          <button
            type="button"
            onClick={handleFit}
            className="min-h-11 rounded-md border border-border-strong px-3 text-sm font-medium text-text hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            fit
          </button>
        </div>
      </div>

      {/* multi-track timeline */}
      <div className="overflow-x-auto rounded-md border border-border bg-surface-2" ref={scrollRef}>
        <div style={{ width: Math.max(contentWidth, 1) }} className="min-w-full">
          {/* ruler */}
          <div className="relative flex h-6 border-b border-border pl-8">
            <div className="relative" style={{ width: contentWidth }}>
              {ticks.map((sec) => (
                <span key={sec} className="absolute top-0.5 -translate-x-1/2 font-mono text-[10px] text-text-muted" style={{ left: sec * pxPerSecond }}>
                  {formatClock(sec)}
                </span>
              ))}
            </div>
          </div>

          {/* tracks */}
          <div className="relative">
            {/* playhead spans the whole track stack */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-chrome-accent"
              style={{ left: 32 + currentCutSeconds * pxPerSecond }}
              aria-hidden="true"
            />

            {/* markers */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Marcadores">
                <FlagIcon />
              </div>
              <div className="relative h-6 flex-1 cursor-pointer" style={{ width: contentWidth }} onClick={laneClick}>
                {beats.map((b) => (
                  <span
                    key={b.id}
                    className="absolute top-1 text-chrome-accent"
                    style={{ left: ((offsets[b.id] ?? 0) / fps) * pxPerSecond }}
                    title={b.id}
                  >
                    <FlagIcon />
                  </span>
                ))}
              </div>
            </div>

            {/* captions */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Legendas">
                <CaptionsIcon />
              </div>
              <div className="relative h-6 flex-1" style={{ width: contentWidth }}>
                {(visual?.captions ?? []).map((c, i) => (
                  <span
                    key={i}
                    className="absolute top-1.5 h-3 rounded-sm bg-clip-scatter/70"
                    style={{ left: (c.start / fps) * pxPerSecond, width: Math.max(2, ((c.end - c.start) / fps) * pxPerSecond) }}
                    title={c.word}
                  />
                ))}
                {!visual ? <span className="absolute left-2 top-1 text-[11px] text-text-muted">a Fase 2 ainda não rodou</span> : null}
              </div>
            </div>

            {/* video (beats) */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Vídeo">
                <FilmIcon />
              </div>
              <div className="relative h-16 flex-1" style={{ width: contentWidth }}>
                {beats.map((b, index) => {
                  const startSec = (offsets[b.id] ?? 0) / fps;
                  const durSec = (b.out - b.in) / fps;
                  const selected = selectedBeatId === b.id;
                  const thumb = thumbnailFor(b);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        onSelectBeat(b.id);
                        onSeekSeconds(startSec);
                      }}
                      title={`${b.id}, ${durSec.toFixed(2)}s`}
                      style={{
                        left: startSec * pxPerSecond,
                        width: Math.max(4, durSec * pxPerSecond),
                        backgroundImage: thumb ? `url(${thumb})` : undefined,
                        backgroundColor: thumb ? undefined : `var(--color-clip-${["punch", "reframe", "bigword", "scatter", "logo"][index % 5]})`,
                      }}
                      className={`absolute top-1 bottom-1 overflow-hidden rounded-sm bg-cover bg-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        selected ? "outline outline-2 outline-offset-[-2px] outline-white" : "opacity-90 hover:opacity-100"
                      }`}
                    >
                      <span className="flex h-full w-full flex-col justify-between bg-gradient-to-t from-black/90 via-black/40 to-black/65 px-2 py-1">
                        <span className="truncate text-xs font-semibold text-white" style={TEXT_ON_THUMB_SHADOW}>
                          {b.id}
                        </span>
                        <span className="self-end font-mono text-[10px] text-white" style={TEXT_ON_THUMB_SHADOW}>
                          {durSec.toFixed(2)}s
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* audio */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Áudio">
                <SpeakerIcon />
              </div>
              <div className="relative flex h-8 flex-1 items-end gap-px overflow-hidden px-0.5 pb-1" style={{ width: contentWidth }}>
                {pseudoWaveform(beats.length + 1, Math.max(1, Math.round(totalSeconds * 4))).map((h, i) => (
                  <span key={i} style={{ height: `${h * 100}%`, width: 2 }} className="flex-none rounded-t-sm bg-clip-punch/70" />
                ))}
              </div>
            </div>

            {/* text (headlines) */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Texto">
                <TypeIcon />
              </div>
              <div className="relative h-7 flex-1" style={{ width: contentWidth }}>
                {(visual?.headlines ?? []).map((h, i) => (
                  <span
                    key={i}
                    className="absolute top-1 flex h-5 items-center truncate rounded-sm bg-clip-bigword/80 px-1.5 text-[11px] font-medium text-black"
                    style={{ left: (h.at / fps) * pxPerSecond, width: Math.max(20, (h.hold / fps) * pxPerSecond) }}
                    title={h.text}
                  >
                    {h.text}
                  </span>
                ))}
              </div>
            </div>

            {/* inserts */}
            <div className="flex border-b border-border">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Inserts">
                <ImageIcon />
              </div>
              <div className="relative h-7 flex-1" style={{ width: contentWidth }}>
                {(visual?.inserts ?? []).map((ins, i) => (
                  <span
                    key={i}
                    className="absolute top-1 flex h-5 items-center truncate rounded-sm bg-clip-logo/80 px-1.5 text-[11px] font-medium text-black"
                    style={{ left: (ins.at / fps) * pxPerSecond, width: Math.max(20, (ins.hold / fps) * pxPerSecond) }}
                    title={ins.file}
                  >
                    {ins.file}
                  </span>
                ))}
              </div>
            </div>

            {/* music */}
            <div className="flex">
              <div className="sticky left-0 z-10 flex w-8 flex-none items-center justify-center border-r border-border bg-surface-2 text-text-muted" title="Música">
                <MusicIcon />
              </div>
              <div className="relative h-7 flex-1" style={{ width: contentWidth }}>
                {visual?.music ? (
                  <span
                    className="absolute top-1.5 flex h-4 items-center truncate rounded-sm bg-clip-roto/70 px-1.5 text-[11px] font-medium text-black"
                    style={{ left: 0, width: contentWidth }}
                    title={visual.music.file}
                  >
                    {visual.music.file}
                  </span>
                ) : (
                  <span className="absolute left-2 top-1.5 text-[11px] text-text-muted">sem trilha</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
