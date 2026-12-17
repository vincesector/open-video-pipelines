import { NumberField, SelectFreeEntry, TextAreaField, TextField } from "../../ui/Fields";
import { FIELDS_BY_TYPE, isKnownType, type KnownType } from "./eventSchema";
import type { PlanEvent } from "./planTypes";

type Props = {
  event: PlanEvent;
  onFieldCommit: (key: string, value: number | string) => void;
  disabled?: boolean;
};

/**
 * Renders the field editor for one event. Unknown types (rule 2: "no
 * validation that refuses a file") get a gray, read-only block that shows
 * the raw JSON instead of an editor nobody wrote a form for, never hidden,
 * never stripped, just not editable here yet.
 */
export const EventEditor = ({ event, onFieldCommit, disabled }: Props) => {
  if (!isKnownType(event.type)) {
    return (
      <div className="rounded-md border border-border bg-surface-2 p-4">
        <p className="text-sm font-medium text-text">Tipo desconhecido: {event.type}</p>
        <p className="mt-1 text-xs text-text-muted">
          Este evento não tem editor no EDVID ainda. Os campos continuam salvos no arquivo,
          intactos.
        </p>
        <pre className="mt-2 overflow-x-auto rounded bg-bg p-2 text-xs text-text-muted">
          {JSON.stringify(event, null, 2)}
        </pre>
      </div>
    );
  }

  const fields = FIELDS_BY_TYPE[event.type as KnownType];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fields.map((field) => {
        const raw = event[field.key];
        switch (field.kind) {
          case "number":
            return (
              <NumberField
                key={field.key}
                label={field.label}
                value={typeof raw === "number" ? raw : undefined}
                step={field.step}
                disabled={disabled}
                onCommit={(value) => onFieldCommit(field.key, value)}
              />
            );
          case "text":
            return (
              <TextField
                key={field.key}
                label={field.label}
                value={typeof raw === "string" ? raw : ""}
                disabled={disabled}
                onCommit={(value) => onFieldCommit(field.key, value)}
              />
            );
          case "select":
            return (
              <SelectFreeEntry
                key={field.key}
                label={field.label}
                value={typeof raw === "string" ? raw : ""}
                options={field.options}
                disabled={disabled}
                onCommit={(value) => onFieldCommit(field.key, value)}
              />
            );
          case "textarea":
            return (
              <TextAreaField
                key={field.key}
                className="sm:col-span-2"
                label={field.label}
                value={typeof raw === "string" ? raw : ""}
                disabled={disabled}
                onCommit={(value) => onFieldCommit(field.key, value)}
              />
            );
          default:
            return null;
        }
      })}
    </div>
  );
};
