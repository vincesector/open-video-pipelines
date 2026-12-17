import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyEdits, modify, type JSONPath } from "jsonc-parser";

export type SessionSummary = {
  projectDir: string;
  pipeline: string;
  createdAt: string;
  name: string;
  phase: string | null;
  status: string;
  notes: string;
};

export type SessionFile = {
  pipeline: string;
  projectDir: string;
  phase: string;
  status: string;
  notes: string;
  createdAt: string;
};

const json = async <T,>(res: Response): Promise<T> => {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  }
  return res.json();
};

export const fetchSessions = (): Promise<SessionSummary[]> =>
  fetch("/api/sessions").then((r) => json(r));

export const fetchSession = (projectDir: string): Promise<SessionFile> =>
  fetch(`/api/session?projectDir=${encodeURIComponent(projectDir)}`).then((r) =>
    json(r),
  );

export const saveSession = (
  projectDir: string,
  patch: Partial<Pick<SessionFile, "phase" | "status" | "notes">>,
): Promise<SessionFile> =>
  fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectDir, ...patch }),
  }).then((r) => json(r));

export const fetchFile = (
  projectDir: string,
  path: string,
): Promise<{ content: string; sha1: string }> =>
  fetch(
    `/api/file?projectDir=${encodeURIComponent(projectDir)}&path=${encodeURIComponent(path)}`,
  ).then((r) => json(r));

export const saveFile = (
  projectDir: string,
  path: string,
  content: string,
): Promise<{ sha1: string }> =>
  fetch("/api/file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectDir, path, content }),
  }).then((r) => json(r));

export const listFiles = (projectDir: string, path: string): Promise<string[]> =>
  fetch(
    `/api/list?projectDir=${encodeURIComponent(projectDir)}&path=${encodeURIComponent(path)}`,
  ).then((r) => json(r));

export const mediaUrl = (projectDir: string, path: string): string =>
  `/api/media?projectDir=${encodeURIComponent(projectDir)}&path=${encodeURIComponent(path)}`;

export const openStudio = (
  projectDir: string,
  dir?: string,
): Promise<{ port: number; alreadyRunning: boolean }> =>
  fetch("/api/studio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectDir, dir }),
  }).then((r) => json(r));

/** Subscribes to server-sent changes for one file. Fires onChange with the
 * new sha1 whenever the file changes on disk for a reason other than our
 * own last write (see server/lib/watch.ts). */
export const useFileWatch = (
  projectDir: string,
  path: string,
  onChange: (sha1: string) => void,
): void => {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const es = new EventSource(
      `/api/events?projectDir=${encodeURIComponent(projectDir)}&path=${encodeURIComponent(path)}`,
    );
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data) as { type: string; sha1: string };
        if (payload.type === "changed") onChangeRef.current(payload.sha1);
      } catch {
        // malformed SSE payload; ignore this tick
      }
    };
    return () => es.close();
  }, [projectDir, path]);
};

const AUTOSAVE_DELAY_MS = 700;

/** Loads session.json and debounces patches back to the server. Unlike
 * useJsonFile, session.json has no undocumented-field risk (server and
 * session.mjs both own its schema), so a plain merge-and-rewrite is fine. */
export const useSession = (projectDir: string) => {
  const [session, setSession] = useState<SessionFile | null>(null);
  const [loading, setLoading] = useState(true);
  const timerRef = useRef<number | undefined>(undefined);
  // Accumulates fields changed since the last flush, so two quick edits to
  // different fields (e.g. notes then status) both reach the server instead
  // of the second call's timer silently replacing the first's payload.
  const pendingRef = useRef<Partial<Pick<SessionFile, "phase" | "status" | "notes">>>({});

  const load = useCallback(() => {
    setLoading(true);
    fetchSession(projectDir)
      .then((s) => {
        setSession(s);
        pendingRef.current = {};
      })
      .catch(() => setSession(null))
      .finally(() => setLoading(false));
  }, [projectDir]);

  useEffect(load, [load]);

  const commit = useCallback(
    (patch: Partial<Pick<SessionFile, "phase" | "status" | "notes">>) => {
      setSession((prev) => (prev ? { ...prev, ...patch } : prev));
      pendingRef.current = { ...pendingRef.current, ...patch };
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        const toSend = pendingRef.current;
        pendingRef.current = {};
        saveSession(projectDir, toSend).catch(() => {});
      }, AUTOSAVE_DELAY_MS);
    },
    [projectDir],
  );

  return { session, loading, commit, reload: load };
};

export type JsonFileState = {
  /** Current text, or null while first loading. Always valid JSON once set,
   * because every mutation goes through jsonc-parser's surgical editor. */
  text: string | null;
  loading: boolean;
  error: string | null;
  dirty: boolean;
  /** True when an external change landed while local edits were unsaved.
   * Autosave is paused until resolveConflict() is called. */
  conflict: boolean;
  /** Mutates exactly the value at jsonPath, leaving every other byte of the
   * file untouched, then schedules a debounced save. This is the "mutate in
   * place" contract: unknown fields the UI never renders survive unchanged. */
  setValueAt: (jsonPath: JSONPath, value: unknown) => void;
  /** 'mine' saves the pending local edit immediately, overwriting the
   * external change. 'theirs' discards local edits and reloads from disk.
   * Either way the conflict banner closes. */
  resolveConflict: (choice: "mine" | "theirs") => void;
  reload: () => void;
};

/**
 * Loads a JSON artifact and lets callers mutate individual fields without
 * ever re-serializing the whole document (see src/lib/sync.ts's setValueAt).
 * Watches the file on disk; a clean form reloads silently on external
 * change, a dirty form surfaces a conflict instead of clobbering it.
 */
export const useJsonFile = (projectDir: string, path: string): JsonFileState => {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);

  const savedTextRef = useRef<string | null>(null);
  const pendingTextRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | undefined>(undefined);

  dirtyRef.current = dirty;

  const load = useCallback(() => {
    setLoading(true);
    fetchFile(projectDir, path)
      .then(({ content }) => {
        savedTextRef.current = content;
        pendingTextRef.current = null;
        setText(content);
        setDirty(false);
        setConflict(false);
        setError(null);
      })
      .catch(() => setError("Não foi possível carregar o arquivo."))
      .finally(() => setLoading(false));
  }, [projectDir, path]);

  useEffect(load, [load]);

  const runSave = useCallback(
    (content: string) => {
      saveFile(projectDir, path, content)
        .then(() => {
          savedTextRef.current = content;
          pendingTextRef.current = null;
          setDirty(false);
        })
        .catch(() => setError("Falha ao salvar."));
    },
    [projectDir, path],
  );

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      if (pendingTextRef.current != null) runSave(pendingTextRef.current);
    }, AUTOSAVE_DELAY_MS);
  }, [runSave]);

  useFileWatch(projectDir, path, () => {
    if (dirtyRef.current) {
      setConflict(true);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = undefined;
      }
    } else {
      load();
    }
  });

  const setValueAt = useCallback(
    (jsonPath: JSONPath, value: unknown) => {
      setText((prev) => {
        if (prev == null) return prev;
        const edits = modify(prev, jsonPath, value, {
          formattingOptions: { tabSize: 2, insertSpaces: true, eol: "\n" },
        });
        const next = applyEdits(prev, edits);
        pendingTextRef.current = next;
        setDirty(next !== savedTextRef.current);
        if (next !== savedTextRef.current) scheduleSave();
        return next;
      });
    },
    [scheduleSave],
  );

  const resolveConflict = useCallback(
    (choice: "mine" | "theirs") => {
      if (choice === "theirs") {
        load();
        return;
      }
      const pending = pendingTextRef.current;
      setConflict(false);
      if (pending != null) runSave(pending);
    },
    [load, runSave],
  );

  return useMemo(
    () => ({ text, loading, error, dirty, conflict, setValueAt, resolveConflict, reload: load }),
    [text, loading, error, dirty, conflict, setValueAt, resolveConflict, load],
  );
};
