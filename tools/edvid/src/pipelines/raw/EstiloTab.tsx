import { SelectFreeEntry, TextAreaField, TextField } from "../../ui/Fields";
import {
  CAPTION_STYLE_IDS,
  captionFontFamily,
  captionStyleMechanic,
  captionStyleNames,
  type CaptionStyleId,
} from "./captionStyleSpecs";
import { displayFaces, headlineStyles, HEADLINE_STYLE_IDS, type HeadlineStyleId } from "./displayFaces";
import type { Style } from "./editSchema";

type Props = {
  style: Style;
  disabled: boolean;
  onCommit: (key: string, value: string | boolean) => void;
};

const SAMPLE_WORDS = ["Ele", "fez", "isso", "daqui"];
const ACTIVE_INDEX = 2; // "isso", the word each mechanic treats as spoken/active

const sectionLabel = "mb-3 text-xs font-semibold uppercase tracking-wide text-text-muted";

/** Shared shell for every pickable card: orange border + checkmark badge when
 * selected, matching the reference exactly. */
const PickCard = ({
  selected,
  disabled,
  onSelect,
  label,
  children,
}: {
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  label: string;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onSelect}
    aria-pressed={selected}
    className={`relative flex min-h-11 flex-col gap-2 rounded-md border bg-surface-2 p-3 text-left disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
      selected ? "border-accent" : "border-border hover:border-border-strong"
    }`}
  >
    {selected ? (
      <span
        aria-hidden="true"
        className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-ink"
      >
        ✓
      </span>
    ) : null}
    <span className="pr-6 text-xs font-medium text-text-muted">{label}</span>
    {children}
  </button>
);

// aria-hidden: this is a visual type specimen (deliberately low-contrast in
// places, e.g. Pilha's dimmed older lines, matching the real caption-styles
// spec), the card's accessible name already comes from its label and
// mechanic description below, both of which meet contrast on their own.
const PreviewBox = ({ children }: { children: React.ReactNode }) => (
  <span
    aria-hidden="true"
    style={{ backgroundColor: "#08080a", borderRadius: 6, padding: "16px 12px", minHeight: 56 }}
    className="flex items-center justify-center overflow-hidden"
  >
    {children}
  </span>
);

/** Renders each of the 9 real caption styles in a settled "hold" frame, the
 * exact family/weight the renderer loads, plus the treatment (pill, plate,
 * outline, stack…) that makes each one actually look different, not just a
 * recolored label. Static, not animated: this is a comparison card, not the
 * render itself. */
const CaptionStylePreview = ({ id, accent }: { id: CaptionStyleId; accent: string }) => {
  const family = captionFontFamily[id];
  const dualShadow = "0 4px 24px rgba(0,0,0,0.55), 0 2px 4px rgba(0,0,0,0.40)";

  switch (id) {
    case "batida":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 800, fontSize: 19, letterSpacing: "0.01em", textTransform: "uppercase" }}>
            {SAMPLE_WORDS.map((w, i) => (
              <span key={i} style={{ color: i === ACTIVE_INDEX ? accent : "#ffffff", textShadow: dualShadow, marginRight: 6 }}>
                {w}
              </span>
            ))}
          </span>
        </PreviewBox>
      );
    case "impacto":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 400, fontSize: 30, letterSpacing: "0.01em", textTransform: "uppercase", textShadow: "0 6px 32px rgba(0,0,0,0.60)" }}>
            <span style={{ color: "#ffffff", marginRight: 8 }}>{SAMPLE_WORDS[1].toUpperCase()}</span>
            <span style={{ color: accent }}>{SAMPLE_WORDS[2].toUpperCase()}</span>
          </span>
        </PreviewBox>
      );
    case "marcador":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 800, fontSize: 18, textTransform: "uppercase" }}>
            {SAMPLE_WORDS.map((w, i) =>
              i === ACTIVE_INDEX ? (
                <span
                  key={i}
                  style={{ backgroundColor: accent, color: "#0a0a0a", borderRadius: 12, padding: "3px 0.5em", marginRight: 6, boxShadow: "0 3px 12px rgba(0,0,0,0.35)" }}
                >
                  {w.toUpperCase()}
                </span>
              ) : (
                <span key={i} style={{ color: "#ffffff", textShadow: dualShadow, marginRight: 6 }}>
                  {w.toUpperCase()}
                </span>
              ),
            )}
          </span>
        </PreviewBox>
      );
    case "recorte":
      return (
        <PreviewBox>
          <span className="flex flex-wrap items-center justify-center gap-1.5">
            {SAMPLE_WORDS.map((w, i) => (
              <span
                key={i}
                style={{
                  fontFamily: family,
                  fontWeight: 600,
                  fontSize: 15,
                  color: "#111111",
                  backgroundColor: "#fafaf7",
                  borderRadius: 10,
                  padding: "3px 0.6em",
                  border: "1px solid rgba(0,0,0,0.08)",
                  boxShadow: "0 3px 0 rgba(0,0,0,0.18)",
                  borderBottom: i === ACTIVE_INDEX ? `3px solid ${accent}` : "1px solid rgba(0,0,0,0.08)",
                  transform: `rotate(${(i % 2 === 0 ? -2 : 2)}deg)`,
                  display: "inline-block",
                }}
              >
                {w}
              </span>
            ))}
          </span>
        </PreviewBox>
      );
    case "pilha":
      return (
        <PreviewBox>
          {/* Only 2 lines here (spec's real render also does a 3rd tier at
              30%, see caption-styles.md #5) because 30% white never clears
              4.5:1 on this near-black swatch background; the 55% tier
              already reads as "older, dimmer" without failing contrast. */}
          <span className="flex flex-col items-center gap-1">
            <span style={{ fontFamily: family, fontWeight: 600, fontSize: 12, color: "#ffffff", opacity: 0.55 }}>fez isso</span>
            <span style={{ fontFamily: family, fontWeight: 600, fontSize: 15, color: "#ffffff", textShadow: dualShadow }}>
              <span style={{ color: accent }}>{SAMPLE_WORDS[2]}</span> {SAMPLE_WORDS[3]}
            </span>
          </span>
        </PreviewBox>
      );
    case "sussurro":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 500, fontSize: 17, letterSpacing: "0.02em", color: "#ffffff", opacity: 0.88, textShadow: "0 2px 16px rgba(0,0,0,0.45)" }}>
            {SAMPLE_WORDS.join(" ").toLowerCase()}
          </span>
        </PreviewBox>
      );
    case "maquina":
      return (
        <PreviewBox>
          <span
            style={{
              fontFamily: family,
              fontWeight: 700,
              fontSize: 15,
              color: "#e8e8e8",
              backgroundColor: "rgba(12,12,12,0.78)",
              borderRadius: 10,
              padding: "10px 14px",
              textTransform: "lowercase",
            }}
          >
            <span style={{ color: accent }}>{"> "}</span>
            {SAMPLE_WORDS.join(" ").toLowerCase()}
            <span style={{ color: accent }}>▍</span>
          </span>
        </PreviewBox>
      );
    case "narrador":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 500, fontSize: 16, letterSpacing: "0.005em", color: "#f2f2f2", opacity: 0.96, textShadow: "0 2px 14px rgba(0,0,0,0.50)" }}>
            {SAMPLE_WORDS.join(" ")}, daqui.
          </span>
        </PreviewBox>
      );
    case "contorno":
      return (
        <PreviewBox>
          <span style={{ fontFamily: family, fontWeight: 400, fontSize: 22, letterSpacing: "0.015em", textTransform: "uppercase" }}>
            {SAMPLE_WORDS.map((w, i) =>
              i === ACTIVE_INDEX ? (
                <span key={i} style={{ color: accent, marginRight: 6 }}>
                  {w}
                </span>
              ) : (
                <span key={i} style={{ color: "transparent", WebkitTextStroke: "1.5px #ffffff", textShadow: dualShadow, marginRight: 6 }}>
                  {w}
                </span>
              ),
            )}
          </span>
        </PreviewBox>
      );
  }
};

const HeadlineStylePreview = ({ id }: { id: HeadlineStyleId }) => {
  const spec = displayFaces[headlineStyles[id].face];
  return (
    <PreviewBox>
      <span
        style={{
          fontFamily: spec.fontFamily,
          fontWeight: spec.fontWeight,
          letterSpacing: spec.letterSpacing,
          color: "#ffffff",
          fontSize: 26,
          textShadow: "0 4px 16px rgba(0,0,0,0.7)",
          display: "block",
          textAlign: "center",
        }}
      >
        EXEMPLO
      </span>
    </PreviewBox>
  );
};

const Chip = ({ label, hint, checked, onChange, disabled }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onChange(!checked)}
    aria-pressed={checked}
    title={hint}
    className={`flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
      checked ? "border-accent bg-accent text-accent-ink" : "border-border-strong bg-surface-2 text-text hover:border-border-strong"
    }`}
  >
    <span
      aria-hidden="true"
      className={`flex h-4 w-4 flex-none items-center justify-center rounded-sm border text-[10px] leading-none ${checked ? "border-accent-ink bg-accent-ink text-accent" : "border-text-muted"}`}
    >
      {checked ? "✓" : ""}
    </span>
    {label}
  </button>
);

export const EstiloTab = ({ style, disabled, onCommit }: Props) => (
  <div className="flex flex-col gap-8">
    <h2 className="text-base font-semibold text-text">Como vamos montar a Fase 2?</h2>

    <div>
      <h3 className={sectionLabel}>Tipo de edição</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PickCard selected={style.editType === "limpa"} disabled={disabled} onSelect={() => onCommit("editType", "limpa")} label="limpa">
          <span className="flex flex-col gap-1 rounded-md bg-[#08080a] p-3">
            <span className="text-sm font-semibold text-text">Limpa</span>
            <span className="text-xs text-text-muted">Corte único, sem tela dividida, é o único tipo com componente de render hoje.</span>
          </span>
        </PickCard>
      </div>
      <SelectFreeEntry
        label="editType (avançado)"
        className="mt-2"
        value={style.editType}
        options={["limpa"]}
        disabled={disabled}
        onCommit={(v) => onCommit("editType", v)}
        hint='Só "limpa" renderiza hoje, não existe componente de tela dividida neste projeto.'
      />
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="accent-swatch" className={sectionLabel.replace("mb-3", "")}>
          Cor de destaque
        </label>
        <input
          id="accent-swatch"
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(style.accent) ? style.accent : "#3FD9B5"}
          disabled={disabled}
          onChange={(e) => onCommit("accent", e.target.value)}
          className="h-11 w-16 rounded border border-border-strong bg-surface-2 disabled:opacity-50"
        />
      </div>
      <TextField label="Accent (hex)" value={style.accent} disabled={disabled} onCommit={(v) => onCommit("accent", v)} />
    </div>

    <div>
      <h3 className={sectionLabel}>Estilo de headline</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {HEADLINE_STYLE_IDS.map((id) => (
          <PickCard key={id} selected={style.headlineStyle === id} disabled={disabled} onSelect={() => onCommit("headlineStyle", id)} label={id}>
            <HeadlineStylePreview id={id} />
          </PickCard>
        ))}
      </div>
      <SelectFreeEntry
        label="headlineStyle (avançado)"
        className="mt-2"
        value={style.headlineStyle}
        options={HEADLINE_STYLE_IDS}
        disabled={disabled}
        onCommit={(v) => onCommit("headlineStyle", v)}
      />
    </div>

    <div>
      <h3 className={sectionLabel}>Estilo de legenda</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CAPTION_STYLE_IDS.map((id) => (
          <PickCard key={id} selected={style.captionStyle === id} disabled={disabled} onSelect={() => onCommit("captionStyle", id)} label={captionStyleNames[id]}>
            <CaptionStylePreview id={id} accent={style.accent} />
            <span className="px-0.5 text-[11px] leading-tight text-text-muted">{captionStyleMechanic[id]}</span>
          </PickCard>
        ))}
      </div>
      <SelectFreeEntry
        label="captionStyle (avançado)"
        className="mt-2"
        value={style.captionStyle}
        options={CAPTION_STYLE_IDS}
        disabled={disabled}
        onCommit={(v) => onCommit("captionStyle", v)}
      />
    </div>

    <div>
      <h3 className={sectionLabel}>Elementos da edição</h3>
      <div className="flex flex-wrap gap-3">
        <Chip
          label="Zoom automático"
          hint="Liga o zoom_picker.py na próxima Fase 2."
          checked={style.zoomAuto}
          disabled={disabled}
          onChange={(v) => onCommit("zoomAuto", v)}
        />
        <Chip
          label="Trilha sonora"
          hint="Só entra se já existir um arquivo de trilha no projeto, não há biblioteca de trilhas local ainda."
          checked={style.music}
          disabled={disabled}
          onChange={(v) => onCommit("music", v)}
        />
      </div>
    </div>

    <TextAreaField
      label="Observações para a Fase 2 (opcional)"
      value={style.notes ?? ""}
      disabled={disabled}
      onCommit={(v) => onCommit("notes", v)}
      rows={3}
    />
  </div>
);
