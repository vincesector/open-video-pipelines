import { useRef, useState } from "react";
import { NumberField } from "../../ui/Fields";
import { formatTimecode } from "../../ui/Timeline";
import type { Beat } from "./editSchema";
import { snapToGap, type Gap } from "./transcript";

type Props = {
  beats: Beat[];
  fps: number;
  gaps: Gap[];
  disabled: boolean;
  selectedIndex: number | null;
  onSelectBeat: (index: number) => void;
  onCommitIn: (index: number, frame: number) => void;
  onCommitOut: (index: number, frame: number) => void;
  onSwapAlternate: (index: number, altIndex: number) => void;
  onDeleteBeat: (index: number) => void;
};

const CLIP_COLORS = ["var(--color-clip-punch)", "var(--color-clip-reframe)", "var(--color-clip-bigword)", "var(--color-clip-scatter)", "var(--color-clip-logo)"];

type DragPreview = { beatIndex: number; in: number; out: number };

/**
 * Fase 1 Corte: beats laid out end to end in CUT order (width proportional
 * to out-in, per the beat track spec), draggable in/out handles that
 * snap to word gaps by default, Shift for frame-freeform override. The drag
 * handle is mouse-only and marked aria-hidden, the numeric fields beside it
 * are the keyboard/screen-reader path to the exact same edit, always
 * freeform (no snap), so nothing here is drag-only to operate.
 */
export const BeatTrack = ({
  beats,
  fps,
  gaps,
  disabled,
  selectedIndex,
  onSelectBeat,
  onCommitIn,
  onCommitOut,
  onSwapAlternate,
  onDeleteBeat,
}: Props) => {
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const startDrag = (beatIndex: number, edge: "in" | "out") => (downEvent: React.PointerEvent) => {
    if (disabled) return;
    downEvent.preventDefault();
    const blockEl = downEvent.currentTarget.closest("[data-beat-block]") as HTMLElement | null;
    if (!blockEl) return;
    const beat = beats[beatIndex];
    const rect = blockEl.getBoundingClientRect();
    const duration = Math.max(1, beat.out - beat.in);
    const pxPerFrame = rect.width / duration;
    const startX = downEvent.clientX;
    const startIn = beat.in;
    const startOut = beat.out;

    const resolve = (ev: PointerEvent) => {
      const deltaFrames = Math.round((ev.clientX - startX) / pxPerFrame);
      if (edge === "in") {
        let nextIn = Math.min(startOut - 1, Math.max(0, startIn + deltaFrames));
        if (!ev.shiftKey) nextIn = snapToGap(nextIn, gaps, fps, "in");
        return { in: Math.min(nextIn, startOut - 1), out: startOut };
      }
      let nextOut = Math.max(startIn + 1, startOut + deltaFrames);
      if (!ev.shiftKey) nextOut = snapToGap(nextOut, gaps, fps, "out");
      return { in: startIn, out: Math.max(nextOut, startIn + 1) };
    };

    const handleMove = (ev: PointerEvent) => {
      const next = resolve(ev);
      setPreview({ beatIndex, ...next });
    };
    const handleUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      const next = resolve(ev);
      setPreview(null);
      if (edge === "in") onCommitIn(beatIndex, next.in);
      else onCommitOut(beatIndex, next.out);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const totalDuration = Math.max(1, beats.reduce((sum, b) => sum + (b.out - b.in), 0));

  return (
    <div className="flex flex-col gap-4">
      <div ref={trackRef} className="flex h-16 gap-px overflow-hidden rounded-md border border-border bg-surface-2">
        {beats.map((beat, index) => {
          const live = preview?.beatIndex === index ? preview : beat;
          const duration = Math.max(1, live.out - live.in);
          const selected = selectedIndex === index;
          return (
            <div
              key={beat.id}
              data-beat-block
              style={{ flex: `${duration} 0 0`, backgroundColor: CLIP_COLORS[index % CLIP_COLORS.length] }}
              className={`relative flex min-w-[24px] items-center justify-center ${selected ? "outline outline-2 outline-offset-[-2px] outline-white" : "opacity-85 hover:opacity-100"}`}
            >
              <button
                type="button"
                onClick={() => onSelectBeat(index)}
                className="absolute inset-0 flex items-center justify-center overflow-hidden px-2 text-xs font-semibold text-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset"
                aria-pressed={selected}
              >
                <span className="truncate">{beat.id}</span>
              </button>
              <div
                aria-hidden="true"
                tabIndex={-1}
                onPointerDown={startDrag(index, "in")}
                className="absolute left-0 top-0 h-full w-3 cursor-ew-resize touch-none"
                style={{ touchAction: "none" }}
              />
              <div
                aria-hidden="true"
                tabIndex={-1}
                onPointerDown={startDrag(index, "out")}
                className="absolute right-0 top-0 h-full w-3 cursor-ew-resize touch-none"
                style={{ touchAction: "none" }}
              />
            </div>
          );
        })}
      </div>
      <p className="text-xs text-text-muted">
        Total do corte: {formatTimecode(totalDuration, fps)}. Arraste as bordas dos blocos para ajustar (encaixa nos
        silêncios da transcrição por padrão; segure Shift para mover livre por frame). Os campos numéricos abaixo
        fazem o mesmo ajuste, sem encaixe, e funcionam pelo teclado.
      </p>

      <ul className="flex flex-col gap-3">
        {beats.map((beat, index) => {
          const live = preview?.beatIndex === index ? preview : beat;
          return (
            <li key={beat.id} className="rounded-md border border-border bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-text">{beat.id}</p>
                  <p className="mt-1 max-w-prose text-sm text-text-muted">{beat.text}</p>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (window.confirm(`Excluir o beat "${beat.id}"? Isso remove o trecho inteiro do corte.`)) {
                      onDeleteBeat(index);
                    }
                  }}
                  className="min-h-11 flex-none rounded-md border border-border-strong px-3 text-sm font-medium text-danger hover:bg-surface-2 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  Excluir beat
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <NumberField
                  label="In (frame fonte)"
                  value={live.in}
                  disabled={disabled}
                  onCommit={(v) => onCommitIn(index, v)}
                />
                <NumberField
                  label="Out (frame fonte)"
                  value={live.out}
                  disabled={disabled}
                  onCommit={(v) => onCommitOut(index, v)}
                />
                {beat.alternates && beat.alternates.length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`alt-${beat.id}`} className="text-xs font-medium tracking-wide text-text-muted">
                      Trocar por outra tomada
                    </label>
                    <select
                      id={`alt-${beat.id}`}
                      disabled={disabled}
                      value=""
                      onChange={(e) => {
                        const altIndex = Number(e.target.value);
                        if (!Number.isNaN(altIndex)) onSwapAlternate(index, altIndex);
                      }}
                      className="min-h-11 w-full rounded-md border border-border-strong bg-surface-2 px-3 py-2 text-[15px] text-text disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                    >
                      <option value="" disabled>
                        Escolher tomada ({beat.alternates.length} disponíveis)
                      </option>
                      {beat.alternates.map((alt, altIndex) => (
                        <option key={altIndex} value={altIndex}>
                          {formatTimecode(alt.in, fps)}–{formatTimecode(alt.out, fps)}
                          {alt.note ? `, ${alt.note}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
