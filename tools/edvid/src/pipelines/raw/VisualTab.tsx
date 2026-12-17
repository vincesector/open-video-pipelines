import { useRef } from "react";
import { CaptionWordEditor } from "../../ui/CaptionWordEditor";
import { NumberField, TextField } from "../../ui/Fields";
import type { Headline, Insert, MusicBed, Visual } from "./editSchema";

type Props = {
  visual: Visual | undefined;
  fps: number;
  disabled: boolean;
  onEditCaptionWord: (index: number, word: string) => void;
  onDeleteCaptionWord: (index: number) => void;
  onEditHeadline: (index: number, key: keyof Headline, value: string | number) => void;
  onEditInsert: (index: number, key: keyof Pick<Insert, "at" | "hold">, value: number) => void;
  onSetMusic: (music: MusicBed) => void;
};

export const VisualTab = ({
  visual,
  fps,
  disabled,
  onEditCaptionWord,
  onDeleteCaptionWord,
  onEditHeadline,
  onEditInsert,
  onSetMusic,
}: Props) => {
  // Remembers the last real bed reference seen so toggling the switch off
  // then back on in the same session restores it, there's no asset browser
  // to re-pick a file, and the honorability rule forbids a toggle with
  // nothing behind it once that memory is gone (fresh page load, no file).
  const lastMusicRef = useRef<MusicBed>(null);
  if (visual?.music) lastMusicRef.current = visual.music;

  if (!visual) {
    return (
      <p className="text-sm text-text-muted">
        A Fase 2 ainda não rodou para este projeto, não há legendas, headlines, inserts ou trilha para revisar
        ainda.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-text">Legendas</h2>
        <CaptionWordEditor
          captions={visual.captions}
          fps={fps}
          disabled={disabled}
          onEditWord={onEditCaptionWord}
          onDeleteWord={onDeleteCaptionWord}
        />
        <p className="mt-2 text-xs text-text-muted">
          Só o texto é editável aqui. O tempo de cada palavra vem da transcrição do corte e não muda pelo painel.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-text">Headlines</h2>
        {visual.headlines.length === 0 ? (
          <p className="text-sm text-text-muted">Nenhum headline nesta Fase 2.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {visual.headlines.map((headline, index) => (
              <li key={index} className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface p-4 sm:grid-cols-3">
                <TextField
                  label="Texto"
                  value={headline.text}
                  disabled={disabled}
                  onCommit={(v) => onEditHeadline(index, "text", v)}
                />
                <NumberField
                  label="At (frame do corte)"
                  value={headline.at}
                  disabled={disabled}
                  onCommit={(v) => onEditHeadline(index, "at", v)}
                />
                <NumberField
                  label="Hold (frames)"
                  value={headline.hold}
                  disabled={disabled}
                  onCommit={(v) => onEditHeadline(index, "hold", v)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-text">Inserts</h2>
        {visual.inserts.length === 0 ? (
          <p className="text-sm text-text-muted">
            Nenhum insert ainda, a Fase 2 nunca propõe um B-roll sozinha (não há navegador de assets no raw v1).
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {visual.inserts.map((insert, index) => (
              <li key={index} className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface p-4 sm:grid-cols-3">
                <p className="self-center truncate text-sm text-text-muted" title={insert.file}>
                  {insert.file}
                </p>
                <NumberField
                  label="At (frame do corte)"
                  value={insert.at}
                  disabled={disabled}
                  onCommit={(v) => onEditInsert(index, "at", v)}
                />
                <NumberField
                  label="Hold (frames)"
                  value={insert.hold}
                  disabled={disabled}
                  onCommit={(v) => onEditInsert(index, "hold", v)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-text">Trilha sonora</h2>
        {visual.music ? (
          <div className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4 sm:max-w-sm">
            <p className="truncate text-sm text-text-muted" title={visual.music.file}>
              {visual.music.file}
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium tracking-wide text-text-muted">
                Volume ({Math.round(visual.music.volume * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={visual.music.volume}
                disabled={disabled}
                onChange={(e) => onSetMusic({ ...visual.music!, volume: Number(e.target.value) })}
                className="accent-accent"
              />
            </label>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSetMusic(null)}
              className="min-h-11 self-start rounded-md border border-border-strong px-3 text-sm font-medium text-text hover:bg-surface-2 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Desligar trilha
            </button>
          </div>
        ) : lastMusicRef.current ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSetMusic(lastMusicRef.current)}
            className="min-h-11 rounded-md border border-border-strong px-3 text-sm font-medium text-text hover:bg-surface-2 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Religar trilha ({lastMusicRef.current.file})
          </button>
        ) : (
          <p className="text-sm text-text-muted">
            Sem trilha configurada. Não há biblioteca de trilhas local ainda, para adicionar uma, coloque o arquivo
            no projeto e peça para o Claude reprocessar a Fase 2.
          </p>
        )}
      </section>
    </div>
  );
};
