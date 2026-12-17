import { useState } from "react";
import { SelectFreeEntry, TextAreaField } from "./Fields";

const STATUS_OPTIONS = [
  "agent-working",
  "awaiting-review",
  "approved",
  "rendering",
  "render-ready",
];

const EDITABLE_STATUSES = new Set(["awaiting-review", "render-ready"]);

export const isEditableStatus = (status: string): boolean =>
  EDITABLE_STATUSES.has(status);

type Props = {
  status: string;
  onStatusCommit: (status: string) => void;
  phase: string | null;
  phaseOptions: string[];
  onPhaseCommit: (phase: string) => void;
  notes: string;
  onNotesCommit: (notes: string) => void;
  onApprove: () => void;
  continueLine: string;
  approved: boolean;
};

/**
 * Shared status/phase/notes strip plus the approval gate. `status` gates
 * editing everywhere else in the panel, see isEditableStatus. After
 * approval this shows the copy-paste line the user pastes back into Claude Code,
 * which replaces the old agent-side polling watcher (cut from v1).
 */
export const ApprovalBar = ({
  status,
  onStatusCommit,
  phase,
  phaseOptions,
  onPhaseCommit,
  notes,
  onNotesCommit,
  onApprove,
  continueLine,
  approved,
}: Props) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard
      .writeText(continueLine)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectFreeEntry
          label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onCommit={onStatusCommit}
        />
        <SelectFreeEntry
          label="Fase"
          value={phase ?? ""}
          options={phaseOptions}
          onCommit={onPhaseCommit}
        />
      </div>
      <TextAreaField label="Observações" value={notes} onCommit={onNotesCommit} rows={3} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <p className="text-xs text-text-muted">
          {isEditableStatus(status)
            ? "Edição liberada neste status."
            : "Edição bloqueada até o status voltar para \"awaiting-review\" ou \"render-ready\"."}
        </p>
        <button
          type="button"
          onClick={onApprove}
          className="min-h-11 rounded-md bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          Aprovar
        </button>
      </div>
      {approved ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/40 bg-surface-2 p-3">
          <code className="text-sm text-text">{continueLine}</code>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-11 rounded-md border border-border-strong px-3 text-sm font-medium text-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-2"
          >
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
      ) : null}
    </div>
  );
};
