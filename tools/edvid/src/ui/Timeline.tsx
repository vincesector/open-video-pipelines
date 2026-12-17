export type TimelineBlock = {
  id: string;
  /** Frame the block starts at. */
  from: number;
  /** Frame the block ends at. Equal to `from` for an instantaneous marker;
   * a minimum on-screen width is still guaranteed so it stays clickable. */
  to: number;
  label: string;
  color: string;
};

type Props = {
  durationInFrames: number;
  fps: number;
  blocks: TimelineBlock[];
  selectedId: string | null;
  currentFrame: number;
  onSelect: (id: string) => void;
};

export const formatTimecode = (frame: number, fps: number): string => {
  const totalSeconds = frame / fps;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  return `${minutes}:${seconds.toFixed(1).padStart(4, "0")}`;
};

/** A tick every 5s under 60s of runtime, every 10s under 3min, else every 30s. */
const tickIntervalSeconds = (durationSeconds: number): number => {
  if (durationSeconds <= 60) return 5;
  if (durationSeconds <= 180) return 10;
  return 30;
};

/**
 * Compact horizontal overview of every event in a plan/edit artifact. This
 * component knows nothing about punch/roto/bigWord specifics, callers map
 * their domain events into TimelineBlock[], which is what keeps it reusable
 * across the raw and video-editor panels later.
 */
export const Timeline = ({
  durationInFrames,
  fps,
  blocks,
  selectedId,
  currentFrame,
  onSelect,
}: Props) => {
  const durationSeconds = durationInFrames / fps;
  const interval = tickIntervalSeconds(durationSeconds);
  const ticks = Array.from(
    { length: Math.floor(durationSeconds / interval) + 1 },
    (_, i) => i * interval,
  );
  const playheadPct = Math.min(100, (currentFrame / durationInFrames) * 100);
  const minWidthPct = 0.6;

  return (
    <div className="w-full">
      <div className="relative h-16 rounded-md border border-border bg-surface-2">
        {blocks.map((block) => {
          const fromPct = (block.from / durationInFrames) * 100;
          const widthPct = Math.max(
            minWidthPct,
            ((block.to - block.from) / durationInFrames) * 100,
          );
          const selected = block.id === selectedId;
          return (
            <button
              key={block.id}
              type="button"
              onClick={() => onSelect(block.id)}
              title={`${formatTimecode(block.from, fps)}, ${block.label}`}
              aria-pressed={selected}
              aria-label={`${block.label}, em ${formatTimecode(block.from, fps)}`}
              style={{
                left: `${fromPct}%`,
                width: `${widthPct}%`,
                backgroundColor: block.color,
              }}
              className={`absolute top-2 bottom-2 min-w-[3px] rounded-sm transition-[outline-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface-2 ${
                selected ? "outline outline-2 outline-white" : "opacity-80 hover:opacity-100"
              }`}
            />
          );
        })}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-text"
          style={{ left: `${playheadPct}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="relative mt-1 h-4 text-xs text-text-muted">
        {ticks.map((seconds) => (
          <span
            key={seconds}
            className="absolute -translate-x-1/2"
            style={{ left: `${(seconds / durationSeconds) * 100}%` }}
          >
            {formatTimecode(seconds * fps, fps)}
          </span>
        ))}
      </div>
    </div>
  );
};
