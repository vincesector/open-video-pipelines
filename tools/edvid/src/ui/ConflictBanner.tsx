type Props = {
  onKeepMine: () => void;
  onLoadTheirs: () => void;
};

/**
 * Shown when the artifact changed on disk while the form had unsaved edits.
 * The only two ways out are explicit, never silently reloaded, never
 * silently overwritten. Wording: "Claude alterou o
 * arquivo. [Carregar a dele] [Manter a minha]".
 */
export const ConflictBanner = ({ onKeepMine, onLoadTheirs }: Props) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warn bg-warn-bg px-4 py-3 text-warn-text"
  >
    <p className="text-sm font-medium">
      Claude alterou o arquivo enquanto você editava. O que você quer manter?
    </p>
    <div className="flex gap-2">
      <button
        type="button"
        onClick={onLoadTheirs}
        className="min-h-11 rounded-md border border-warn px-3 text-sm font-semibold text-warn-text hover:bg-warn/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-warn-bg"
      >
        Carregar a dele
      </button>
      <button
        type="button"
        onClick={onKeepMine}
        className="min-h-11 rounded-md bg-warn px-3 text-sm font-semibold text-accent-ink hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-warn-bg"
      >
        Manter a minha
      </button>
    </div>
  </div>
);
