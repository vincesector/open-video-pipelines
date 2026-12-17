import { useEffect, useId, useState, type ChangeEvent } from "react";

const labelClass = "text-xs font-medium tracking-wide text-text-muted";
const inputClass =
  "min-h-11 w-full rounded-md border border-border-strong bg-surface-2 px-3 py-2 text-[15px] text-text " +
  "placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface " +
  "disabled:cursor-not-allowed disabled:opacity-50";

type FieldShellProps = {
  label: string;
  hint?: string;
  htmlFor: string;
  className?: string;
  children: React.ReactNode;
};

const FieldShell = ({ label, hint, htmlFor, className, children }: FieldShellProps) => (
  <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
    <label htmlFor={htmlFor} className={labelClass}>
      {label}
    </label>
    {children}
    {hint ? <p className="text-xs text-text-muted">{hint}</p> : null}
  </div>
);

type NumberFieldProps = {
  label: string;
  /** undefined for a field the artifact doesn't currently set, typing a
   * value adds the key, but nothing forces one to exist. */
  value: number | undefined;
  onCommit: (value: number) => void;
  hint?: string;
  min?: number;
  step?: number;
  className?: string;
  disabled?: boolean;
};

const displayValue = (value: number | undefined): string =>
  value === undefined ? "" : String(value);

/** Commits on every keystroke that parses to a finite number, the network
 * save is already debounced upstream, so this stays cheap. Invalid partial
 * input (e.g. "-", "") is held locally and never committed as NaN. */
export const NumberField = ({ label, value, onCommit, hint, min, step, className, disabled }: NumberFieldProps) => {
  const id = useId();
  const [raw, setRaw] = useState(displayValue(value));

  useEffect(() => {
    setRaw(displayValue(value));
  }, [value]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setRaw(next);
    const parsed = Number(next);
    if (next.trim() !== "" && Number.isFinite(parsed)) {
      onCommit(parsed);
    }
  };

  const handleBlur = () => {
    if (raw.trim() === "" || Number(raw) !== value) setRaw(displayValue(value));
  };

  return (
    <FieldShell label={label} hint={hint} htmlFor={id} className={className}>
      <input
        id={id}
        type="number"
        className={inputClass}
        value={raw}
        min={min}
        step={step ?? 1}
        disabled={disabled}
        onChange={handleChange}
        onBlur={handleBlur}
      />
    </FieldShell>
  );
};

type TextFieldProps = {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  hint?: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
};

export const TextField = ({ label, value, onCommit, hint, placeholder, className, disabled }: TextFieldProps) => {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} htmlFor={id} className={className}>
      <input
        id={id}
        type="text"
        className={inputClass}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onCommit(e.target.value)}
      />
    </FieldShell>
  );
};

type TextAreaFieldProps = {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  hint?: string;
  rows?: number;
  className?: string;
  disabled?: boolean;
};

export const TextAreaField = ({ label, value, onCommit, hint, rows = 3, className, disabled }: TextAreaFieldProps) => {
  const id = useId();
  return (
    <FieldShell label={label} hint={hint} htmlFor={id} className={className}>
      <textarea
        id={id}
        className={inputClass}
        rows={rows}
        value={value}
        disabled={disabled}
        onChange={(e) => onCommit(e.target.value)}
      />
    </FieldShell>
  );
};

type SelectFreeEntryProps = {
  label: string;
  value: string;
  options: string[];
  onCommit: (value: string) => void;
  hint?: string;
  className?: string;
  disabled?: boolean;
};

/**
 * "Every enum is a select-with-free-entry" (panel rule 3). A native
 * <input list> + <datalist> gives suggestions from a known list while still
 * accepting any string, an undocumented preset like "sustain" or a value a
 * future render path adds is never rejected, just not pre-suggested.
 */
export const SelectFreeEntry = ({ label, value, options, onCommit, hint, className, disabled }: SelectFreeEntryProps) => {
  const id = useId();
  const listId = `${id}-options`;
  return (
    <FieldShell label={label} hint={hint} htmlFor={id} className={className}>
      <input
        id={id}
        type="text"
        list={listId}
        className={inputClass}
        value={value}
        disabled={disabled}
        onChange={(e) => onCommit(e.target.value)}
      />
      <datalist id={listId}>
        {options.map((option) => (
          <option value={option} key={option} />
        ))}
      </datalist>
    </FieldShell>
  );
};
