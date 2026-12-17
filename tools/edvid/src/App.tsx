import { useEffect, useState, type ComponentType } from "react";
import { fetchSessions, type SessionSummary } from "./lib/sync";
import { DynamicEditPanel } from "./pipelines/dynamic-edit/Panel";
import { RawPanel } from "./pipelines/raw/Panel";

const PANELS: Record<string, ComponentType<{ projectDir: string }>> = {
  "dynamic-edit": DynamicEditPanel,
  raw: RawPanel,
  // video-editor panel is built by another agent; App.tsx already mounts by
  // session.pipeline, so wiring its Panel.tsx in is a one-line add.
};

const POLL_MS = 15000;

export const App = () => {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    const load = () => {
      fetchSessions()
        .then((list) => {
          setSessions(list);
          setSelected((prev) =>
            prev && list.some((s) => s.projectDir === prev) ? prev : (list[0]?.projectDir ?? ""),
          );
        })
        .catch(() => setSessions([]))
        .finally(() => setLoading(false));
    };
    load();
    // The dropdown itself has no SSE channel (it lists sessions, not a single
    // file), so a slow poll is enough to notice a session a skill just
    // registered without needing a page refresh.
    const interval = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(interval);
  }, []);

  const current = sessions.find((s) => s.projectDir === selected);
  const Panel = current ? PANELS[current.pipeline] : undefined;

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="border-b border-border bg-surface px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <h1 className="text-lg font-semibold tracking-tight">EDVID</h1>
          <div className="flex items-center gap-2">
            <label htmlFor="session-select" className="text-xs font-medium text-text-muted">
              Projeto
            </label>
            <select
              id="session-select"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              className="min-h-11 min-w-64 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {sessions.length === 0 ? <option value="">Nenhum projeto registrado</option> : null}
              {sessions.map((s) => (
                <option key={s.projectDir} value={s.projectDir}>
                  {s.name}, {s.pipeline} ({s.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl">
        {loading ? (
          <p className="p-6 text-text-muted">Carregando sessões…</p>
        ) : !current ? (
          <p className="p-6 text-text-muted">
            Nenhum projeto registrado ainda. Rode o skill correspondente para criar uma sessão.
          </p>
        ) : Panel ? (
          <Panel projectDir={current.projectDir} />
        ) : (
          <p className="p-6 text-text-muted">
            Painel ainda não construído para o pipeline &quot;{current.pipeline}&quot;.
          </p>
        )}
      </main>
    </div>
  );
};
