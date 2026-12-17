import { useEffect, useMemo, useRef, useState } from "react";
import { ApprovalBar, isEditableStatus } from "../../ui/ApprovalBar";
import { ConflictBanner } from "../../ui/ConflictBanner";
import { Player, type PlayerHandle, type PlayerSource } from "../../ui/Player";
import { Timeline, formatTimecode, type TimelineBlock } from "../../ui/Timeline";
import { listFiles, mediaUrl, openStudio, useJsonFile, useSession } from "../../lib/sync";
import { EventEditor } from "./EventEditor";
import { colorForType } from "./eventSchema";
import { eventRange, parsePlan, type Plan, type PlanEvent } from "./planTypes";

const PLAN_PATH = "remotion/plan.json";
const REMOTION_DIR = "remotion";

type Props = { projectDir: string };

const summarize = (plan: Plan) => {
  let rotoFrames = 0;
  let punchCount = 0;
  let reframeCount = 0;
  const intervals: [number, number][] = [];
  for (const event of plan.events) {
    const [from, to] = eventRange(event);
    intervals.push([from, to]);
    if (event.type === "roto") rotoFrames += to - from;
    if (event.type === "punch") punchCount += 1;
    if (event.type === "reframe") reframeCount += 1;
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let longestGapFrames = 0;
  let cursor = 0;
  for (const [from, to] of intervals) {
    if (from > cursor) longestGapFrames = Math.max(longestGapFrames, from - cursor);
    cursor = Math.max(cursor, to);
  }
  if (plan.durationInFrames > cursor) {
    longestGapFrames = Math.max(longestGapFrames, plan.durationInFrames - cursor);
  }
  return {
    rotoSeconds: rotoFrames / plan.fps,
    punchCount,
    reframeCount,
    longestGapSeconds: longestGapFrames / plan.fps,
  };
};

export const DynamicEditPanel = ({ projectDir }: Props) => {
  const planFile = useJsonFile(projectDir, PLAN_PATH);
  const session = useSession(projectDir);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [outFiles, setOutFiles] = useState<string[]>([]);
  const playerRef = useRef<PlayerHandle>(null);

  const plan = useMemo(() => (planFile.text ? parsePlan(planFile.text) : null), [planFile.text]);

  useEffect(() => {
    listFiles(projectDir, `${REMOTION_DIR}/out`)
      .then((files) => setOutFiles(files.filter((f) => f.toLowerCase().endsWith(".mp4"))))
      .catch(() => setOutFiles([]));
  }, [projectDir]);

  const handleSelect = (id: string, eventsForSeek: PlanEvent[], fps: number) => {
    const index = Number(id);
    setSelectedIndex(index);
    const [from] = eventRange(eventsForSeek[index]);
    playerRef.current?.seekTo(from / fps);
  };

  if (planFile.loading || session.loading) {
    return <p className="p-6 text-text-muted">Carregando…</p>;
  }
  if (planFile.error) {
    return <p className="p-6 text-danger">{planFile.error}</p>;
  }
  if (!plan || !plan.fps || !plan.durationInFrames) {
    return (
      <p className="p-6 text-danger">
        {PLAN_PATH} não é um plano válido (faltam fps/durationInFrames, ou o JSON está
        quebrado).
      </p>
    );
  }

  const editable = session.session ? isEditableStatus(session.session.status) : false;
  const summary = summarize(plan);

  const sources: PlayerSource[] = [
    {
      id: "source",
      label: `Fonte (${plan.source})`,
      url: mediaUrl(projectDir, `${REMOTION_DIR}/public/${plan.source}`),
    },
    ...outFiles.map((file) => ({
      id: file,
      label: file,
      url: mediaUrl(projectDir, `${REMOTION_DIR}/out/${file}`),
    })),
  ];

  const blocks: TimelineBlock[] = plan.events.map((event, index) => {
    const [from, to] = eventRange(event);
    const reason = typeof event.reason === "string" ? event.reason : "";
    return {
      id: String(index),
      from,
      to,
      label: reason ? `${event.type}, ${reason}` : event.type,
      color: colorForType(event.type),
    };
  });

  const continueLine = `Plano aprovado no EDVID (${plan.events.length} eventos, ${projectDir}/${PLAN_PATH}). Releia o arquivo do disco antes de seguir.`;

  return (
    <div className="flex flex-col gap-6 p-6">
      {planFile.conflict ? (
        <ConflictBanner
          onKeepMine={() => planFile.resolveConflict("mine")}
          onLoadTheirs={() => planFile.resolveConflict("theirs")}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-4">
          <Player
            ref={playerRef}
            sources={sources}
            onTimeUpdate={(seconds) => setCurrentFrame(Math.round(seconds * plan.fps))}
            onOpenStudio={() => {
              openStudio(projectDir, REMOTION_DIR).catch(() => {});
            }}
          />
          <Timeline
            durationInFrames={plan.durationInFrames}
            fps={plan.fps}
            blocks={blocks}
            selectedId={selectedIndex !== null ? String(selectedIndex) : null}
            currentFrame={currentFrame}
            onSelect={(id) => handleSelect(id, plan.events, plan.fps)}
          />
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-surface p-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-text-muted">Roto</dt>
              <dd className="font-mono text-text">{summary.rotoSeconds.toFixed(1)}s</dd>
            </div>
            <div>
              <dt className="text-text-muted">Punch-ins</dt>
              <dd className="font-mono text-text">{summary.punchCount}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Reframes</dt>
              <dd className="font-mono text-text">{summary.reframeCount}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Maior vão</dt>
              <dd className="font-mono text-text">{summary.longestGapSeconds.toFixed(1)}s</dd>
            </div>
          </dl>
        </div>

        <ApprovalBar
          status={session.session?.status ?? "unknown"}
          onStatusCommit={(value) => session.commit({ status: value })}
          phase={session.session?.phase ?? null}
          phaseOptions={["plan", "style", "visual"]}
          onPhaseCommit={(value) => session.commit({ phase: value })}
          notes={session.session?.notes ?? ""}
          onNotesCommit={(value) => session.commit({ notes: value })}
          onApprove={() => session.commit({ status: "approved" })}
          continueLine={continueLine}
          approved={session.session?.status === "approved"}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">
          Eventos ({plan.events.length})
        </h2>
        <ul className="flex flex-col gap-2">
          {plan.events.map((event, index) => {
            const [from] = eventRange(event);
            const selected = selectedIndex === index;
            const reason = typeof event.reason === "string" ? event.reason : "";
            return (
              <li key={index} className="rounded-md border border-border bg-surface">
                <button
                  type="button"
                  onClick={() => handleSelect(String(index), plan.events, plan.fps)}
                  aria-expanded={selected}
                  className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                >
                  <span
                    className="h-3 w-3 flex-none rounded-sm"
                    style={{ backgroundColor: colorForType(event.type) }}
                    aria-hidden="true"
                  />
                  <span className="w-16 flex-none font-mono text-xs text-text-muted">
                    {formatTimecode(from, plan.fps)}
                  </span>
                  <span className="w-24 flex-none text-sm font-medium text-text">{event.type}</span>
                  <span className="truncate text-sm text-text-muted">{reason}</span>
                </button>
                {selected ? (
                  <div className="border-t border-border p-4">
                    <EventEditor
                      event={event}
                      disabled={!editable}
                      onFieldCommit={(key, value) =>
                        planFile.setValueAt(["events", index, key], value)
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
