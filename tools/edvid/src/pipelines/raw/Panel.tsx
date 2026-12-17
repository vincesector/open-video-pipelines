import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApprovalBar, isEditableStatus } from "../../ui/ApprovalBar";
import { ConflictBanner } from "../../ui/ConflictBanner";
import { Player, type PlayerHandle, type PlayerSource } from "../../ui/Player";
import { listFiles, mediaUrl, useJsonFile, useSession } from "../../lib/sync";
import { BeatTrack } from "./BeatTrack";
import { captionStyleNames, type CaptionStyleId } from "./captionStyleSpecs";
import { cutOffsets, parseEditFile, totalCutDuration, type Beat, type Headline, type Insert, type MusicBed } from "./editSchema";
import { EditorTimeline } from "./EditorTimeline";
import { EstiloTab } from "./EstiloTab";
import { useSourceTranscript } from "./transcript";
import { VisualTab } from "./VisualTab";

const EDIT_PATH = "edit.json";
const CUT_LAYOUT_DIR = "edit/cut-layout";

type Props = { projectDir: string };
type TabId = "fase1" | "estilo" | "fase2";

const PHASE_LABEL: Record<string, string> = { cut: "Fase 1", style: "Estilo", visual: "Fase 2" };
const STATUS_LABEL: Record<string, string> = {
  "agent-working": "agente trabalhando",
  "awaiting-review": "aguardando revisão",
  approved: "aprovado",
  rendering: "renderizando",
  "render-ready": "pronto para render",
};

/** Finds which beat a CUT-timeline position falls into and the matching
 * SOURCE-timeline second to seek the virtual playlist to. Clamps to the
 * last beat's end past the total duration instead of returning null, so a
 * stray click just past the end still lands somewhere sane. */
const locateInCut = (cutSeconds: number, beats: Beat[], fps: number): { index: number; sourceSeconds: number } | null => {
  if (beats.length === 0) return null;
  let acc = 0;
  for (let i = 0; i < beats.length; i += 1) {
    const dur = (beats[i].out - beats[i].in) / fps;
    const isLast = i === beats.length - 1;
    if (cutSeconds < acc + dur || isLast) {
      const within = Math.min(Math.max(cutSeconds - acc, 0), dur);
      return { index: i, sourceSeconds: beats[i].in / fps + within };
    }
    acc += dur;
  }
  return null;
};

const TabPill = ({ active, prefix, rest, onClick }: { active: boolean; prefix: string; rest: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
      active ? "border-chrome-accent/60 bg-surface-2" : "border-border bg-transparent hover:bg-surface-2"
    }`}
  >
    <span className={active ? "text-chrome-accent" : "text-text-muted"}>{prefix}</span>
    {rest ? <span className={active ? "ml-1.5 text-text" : "ml-1.5 text-text-muted"}>{rest}</span> : null}
  </button>
);

/**
 * The raw pipeline's control room. Fase 1 Corte edits beat in/out (virtual
 * playlist, no render, see locateInCut). Estilo picks the Fase 2 look.
 * Fase 2 Visual edits caption words, headlines, inserts, music. Every write
 * goes through editFile.setValueAt, which mutates only the JSON path a
 * control touches (panel rule 1), nothing here ever re-serializes the
 * whole edit.json.
 */
export const RawPanel = ({ projectDir }: Props) => {
  const editFile = useJsonFile(projectDir, EDIT_PATH);
  const session = useSession(projectDir);
  const [tab, setTab] = useState<TabId>("fase1");
  const [selectedBeatIndex, setSelectedBeatIndex] = useState<number | null>(null);
  const [cutSeconds, setCutSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [thumbFrames, setThumbFrames] = useState<{ seconds: number; url: string }[]>([]);
  const playerRef = useRef<PlayerHandle>(null);
  const cutSecondsRef = useRef(0);
  const currentBeatIndexRef = useRef(0);
  const tabInitialized = useRef(false);

  const parsed = useMemo(() => (editFile.text ? parseEditFile(editFile.text) : null), [editFile.text]);
  const fps = parsed?.fps ?? 30;
  const { gaps } = useSourceTranscript(projectDir, fps);

  useEffect(() => {
    listFiles(projectDir, CUT_LAYOUT_DIR)
      .then((files) => {
        const frames = files
          .map((f) => {
            const m = /^frame_(\d+(?:\.\d+)?)s\.jpg$/.exec(f);
            return m ? { seconds: Number(m[1]), url: mediaUrl(projectDir, `${CUT_LAYOUT_DIR}/${f}`) } : null;
          })
          .filter((v): v is { seconds: number; url: string } => v !== null);
        setThumbFrames(frames);
      })
      .catch(() => setThumbFrames([]));
  }, [projectDir]);

  useEffect(() => {
    if (tabInitialized.current || !session.session) return;
    tabInitialized.current = true;
    const phase = session.session.phase;
    setTab(phase === "visual" ? "fase2" : phase === "style" ? "estilo" : "fase1");
  }, [session.session]);

  const setCutSecondsBoth = useCallback((value: number) => {
    cutSecondsRef.current = value;
    setCutSeconds(value);
  }, []);

  const thumbnailFor = useCallback(
    (beat: Beat): string | undefined => {
      if (!parsed || thumbFrames.length === 0) return undefined;
      const offsets = cutOffsets(parsed.beats);
      const startSec = (offsets[beat.id] ?? 0) / parsed.fps;
      let nearest = thumbFrames[0];
      let bestDist = Infinity;
      for (const f of thumbFrames) {
        const d = Math.abs(f.seconds - startSec);
        if (d < bestDist) {
          bestDist = d;
          nearest = f;
        }
      }
      return nearest.url;
    },
    [parsed, thumbFrames],
  );

  // Virtual playlist: plays source.mp4 and jumps currentTime across beat
  // boundaries on timeupdate. No rendering, no server ffmpeg.
  const handleTimeUpdate = useCallback(
    (sourceSeconds: number) => {
      if (!parsed || parsed.beats.length === 0) return;
      const beats = parsed.beats;
      const idx = Math.min(currentBeatIndexRef.current, beats.length - 1);
      const beat = beats[idx];
      const beatFps = parsed.fps;
      const offsets = cutOffsets(beats);
      const cutStart = (offsets[beat.id] ?? 0) / beatFps;
      const sourceFrame = sourceSeconds * beatFps;

      if (sourceFrame >= beat.out - 0.5) {
        const next = beats[idx + 1];
        if (next) {
          currentBeatIndexRef.current = idx + 1;
          playerRef.current?.seekTo(next.in / beatFps);
          return;
        }
        playerRef.current?.pause();
        setCutSecondsBoth(totalCutDuration(beats) / beatFps);
        return;
      }
      const within = Math.max(0, sourceSeconds - beat.in / beatFps);
      setCutSecondsBoth(cutStart + within);
    },
    [parsed, setCutSecondsBoth],
  );

  const handlePlayPause = () => {
    if (!parsed || parsed.beats.length === 0) return;
    if (playing) {
      playerRef.current?.pause();
      return;
    }
    const totalSeconds = totalCutDuration(parsed.beats) / parsed.fps;
    const atEnd = cutSecondsRef.current >= totalSeconds - 0.02;
    const loc = locateInCut(atEnd ? 0 : cutSecondsRef.current, parsed.beats, parsed.fps);
    if (!loc) return;
    currentBeatIndexRef.current = loc.index;
    if (atEnd) setCutSecondsBoth(0);
    playerRef.current?.seekTo(loc.sourceSeconds);
  };

  const handleSeekSeconds = (seconds: number) => {
    if (!parsed) return;
    const loc = locateInCut(seconds, parsed.beats, parsed.fps);
    if (!loc) return;
    currentBeatIndexRef.current = loc.index;
    setCutSecondsBoth(seconds);
    playerRef.current?.seekTo(loc.sourceSeconds);
  };

  // A manual click always wins, even if the auto-select-on-load effect
  // below hasn't fired yet (session.json can still be in flight right
  // after switching projects), otherwise that effect can clobber a click
  // that landed just before it resolves.
  const handleTabClick = (next: TabId) => {
    tabInitialized.current = true;
    setTab(next);
  };

  const handleSelectBeatById = (id: string) => {
    if (!parsed) return;
    const index = parsed.beats.findIndex((b) => b.id === id);
    if (index >= 0) setSelectedBeatIndex(index);
  };

  const handleDeleteBeat = (index: number) => {
    if (!parsed) return;
    const next = parsed.beats.filter((_, i) => i !== index);
    editFile.setValueAt(["beats"], next);
    setSelectedBeatIndex((cur) => (cur === null ? null : cur === index ? null : cur > index ? cur - 1 : cur));
  };

  const handleSwapAlternate = (index: number, altIndex: number) => {
    if (!parsed) return;
    const beat = parsed.beats[index];
    const alt = beat.alternates?.[altIndex];
    if (!alt) return;
    const newAlternates = (beat.alternates ?? []).slice();
    newAlternates[altIndex] = { in: beat.in, out: beat.out, note: "tomada anterior" };
    editFile.setValueAt(["beats", index, "in"], alt.in);
    editFile.setValueAt(["beats", index, "out"], alt.out);
    editFile.setValueAt(["beats", index, "alternates"], newAlternates);
  };

  if (editFile.loading || session.loading) {
    return <p className="p-6 text-text-muted">Carregando…</p>;
  }
  if (editFile.error) {
    return <p className="p-6 text-danger">{editFile.error}</p>;
  }
  if (!parsed) {
    return <p className="p-6 text-danger">{EDIT_PATH} não é um edit.json válido (faltam beats/style, ou o JSON está quebrado).</p>;
  }

  const editable = session.session ? isEditableStatus(session.session.status) : false;
  const totalFrames = totalCutDuration(parsed.beats);

  const projectName = projectDir.split("/").filter(Boolean).pop() ?? projectDir;
  const title = `${projectName}, ${parsed.source}`;
  const phaseLabel = PHASE_LABEL[session.session?.phase ?? ""] ?? "Fase 1";
  const statusLabel = STATUS_LABEL[session.session?.status ?? ""] ?? session.session?.status ?? "";
  const durationLabel = (totalFrames / parsed.fps).toFixed(1).replace(".", ",");
  const editTypeLabel = parsed.style.editType.charAt(0).toUpperCase() + parsed.style.editType.slice(1);
  const captionLabel = captionStyleNames[parsed.style.captionStyle as CaptionStyleId] ?? parsed.style.captionStyle;
  const elementBits = [editTypeLabel, captionLabel, parsed.style.zoomAuto ? "zoom automático" : null, parsed.style.music ? "trilha sonora" : null]
    .filter(Boolean)
    .join(" · ");
  const subtitle = `${phaseLabel}${statusLabel ? ` ${statusLabel}` : ""}, ${durationLabel}s (${elementBits})`;

  const sources: PlayerSource[] = [{ id: "source", label: parsed.source, url: mediaUrl(projectDir, parsed.source) }];

  const continueLine = `Edição aprovada no EDVID (raw, ${parsed.beats.length} beats, ${projectDir}/${EDIT_PATH}). Releia o arquivo do disco antes de seguir.`;

  return (
    <div className="flex flex-col gap-6 p-6">
      {editFile.conflict ? (
        <ConflictBanner onKeepMine={() => editFile.resolveConflict("mine")} onLoadTheirs={() => editFile.resolveConflict("theirs")} />
      ) : null}

      <div>
        <h1 className="text-lg font-semibold text-text">{title}</h1>
        <p className="mt-1 text-sm text-text-muted">{subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <TabPill active={tab === "fase1"} prefix="FASE 1" rest="Corte" onClick={() => handleTabClick("fase1")} />
        <TabPill active={tab === "estilo"} prefix="Estilo" rest="" onClick={() => handleTabClick("estilo")} />
        <TabPill active={tab === "fase2"} prefix="FASE 2" rest="Visual" onClick={() => handleTabClick("fase2")} />
      </div>

      <Player
        ref={playerRef}
        sources={sources}
        hideNativeControls
        muted={muted}
        onTimeUpdate={handleTimeUpdate}
        onPlayingChange={setPlaying}
        onEnded={() => playerRef.current?.pause()}
      />

      <EditorTimeline
        fps={parsed.fps}
        beats={parsed.beats}
        visual={parsed.visual}
        totalDurationFrames={totalFrames}
        currentCutSeconds={cutSeconds}
        playing={playing}
        muted={muted}
        onPlayPause={handlePlayPause}
        onMuteToggle={() => setMuted((m) => !m)}
        onSeekSeconds={handleSeekSeconds}
        selectedBeatId={selectedBeatIndex !== null ? parsed.beats[selectedBeatIndex]?.id ?? null : null}
        onSelectBeat={handleSelectBeatById}
        thumbnailFor={thumbnailFor}
      />

      {tab === "fase1" ? (
        <BeatTrack
          beats={parsed.beats}
          fps={parsed.fps}
          gaps={gaps}
          disabled={!editable}
          selectedIndex={selectedBeatIndex}
          onSelectBeat={setSelectedBeatIndex}
          onCommitIn={(index, frame) => editFile.setValueAt(["beats", index, "in"], frame)}
          onCommitOut={(index, frame) => editFile.setValueAt(["beats", index, "out"], frame)}
          onSwapAlternate={handleSwapAlternate}
          onDeleteBeat={handleDeleteBeat}
        />
      ) : null}

      {tab === "estilo" ? (
        <EstiloTab style={parsed.style} disabled={!editable} onCommit={(key, value) => editFile.setValueAt(["style", key], value)} />
      ) : null}

      {tab === "fase2" ? (
        <VisualTab
          visual={parsed.visual}
          fps={parsed.fps}
          disabled={!editable}
          onEditCaptionWord={(index, word) => editFile.setValueAt(["visual", "captions", index, "word"], word)}
          onDeleteCaptionWord={(index) => {
            if (!parsed.visual) return;
            editFile.setValueAt(
              ["visual", "captions"],
              parsed.visual.captions.filter((_, i) => i !== index),
            );
          }}
          onEditHeadline={(index, key: keyof Headline, value) => editFile.setValueAt(["visual", "headlines", index, key], value)}
          onEditInsert={(index, key: keyof Pick<Insert, "at" | "hold">, value) => editFile.setValueAt(["visual", "inserts", index, key], value)}
          onSetMusic={(music: MusicBed) => editFile.setValueAt(["visual", "music"], music)}
        />
      ) : null}

      <ApprovalBar
        status={session.session?.status ?? "unknown"}
        onStatusCommit={(value) => session.commit({ status: value })}
        phase={session.session?.phase ?? null}
        phaseOptions={["cut", "style", "visual"]}
        onPhaseCommit={(value) => session.commit({ phase: value })}
        notes={session.session?.notes ?? ""}
        onNotesCommit={(value) => session.commit({ notes: value })}
        onApprove={() => session.commit({ status: "approved" })}
        continueLine={continueLine}
        approved={session.session?.status === "approved"}
      />
    </div>
  );
};
