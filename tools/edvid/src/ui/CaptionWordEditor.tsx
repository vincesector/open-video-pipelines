import { formatTimecode } from "./Timeline";

export type EditableCaption = { word: string; start: number; end: number };

type Props = {
  captions: EditableCaption[];
  fps: number;
  disabled?: boolean;
  onEditWord: (index: number, word: string) => void;
  onDeleteWord: (index: number) => void;
};

/**
 * Shared caption word editor: edit text in place, delete a word. Timing is
 * never editable here, whisper timing is truth, hand-retiming desyncs
 * everything (raw Fase 2 scope). Built once so raw's Fase 2 and the
 * video-editor panel (step 5) reuse the identical control instead of two
 * caption editors drifting apart.
 */
export const CaptionWordEditor = ({ captions, fps, disabled, onEditWord, onDeleteWord }: Props) => {
  if (captions.length === 0) {
    return <p className="text-sm text-text-muted">Nenhuma legenda ainda.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Palavras da legenda">
      {captions.map((caption, index) => (
        <li
          key={index}
          className="flex items-center gap-1 rounded-md border border-border bg-surface-2 py-1 pl-2 pr-1"
        >
          <label className="sr-only" htmlFor={`caption-word-${index}`}>
            Palavra {index + 1}, em {formatTimecode(caption.start, fps)}
          </label>
          <input
            id={`caption-word-${index}`}
            type="text"
            value={caption.word}
            disabled={disabled}
            onChange={(e) => onEditWord(index, e.target.value)}
            style={{ width: `${Math.max(3, caption.word.length + 1)}ch` }}
            className="max-w-[24ch] bg-transparent text-sm text-text focus-visible:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => onDeleteWord(index)}
            aria-label={`Excluir palavra "${caption.word}"`}
            className="flex h-6 w-6 flex-none items-center justify-center rounded text-text-muted hover:bg-surface hover:text-danger disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  );
};
