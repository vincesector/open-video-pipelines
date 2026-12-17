import chokidar, { type FSWatcher } from "chokidar";
import { sha1File } from "./hash.js";
import { backupFile } from "./backups.js";

type Listener = (sha1: string) => void;

type WatchEntry = {
  watcher: FSWatcher;
  listeners: Set<Listener>;
  /** Hash of the content we last knew about — either because we wrote it
   * ourselves (see noteOwnWrite) or because we already reported it as an
   * external change. Used to tell our own echo apart from a real edit. */
  lastHash: string | null;
};

const entries = new Map<string, WatchEntry>();

/**
 * Call this right after the server itself writes absPath, so the chokidar
 * 'change' event that write triggers a moment later is recognized as our
 * own echo instead of an external edit. No-op if nobody is watching this
 * path (nothing to suppress).
 */
export const noteOwnWrite = (absPath: string, sha1: string): void => {
  const entry = entries.get(absPath);
  if (entry) entry.lastHash = sha1;
};

/**
 * Subscribes to changes on absPath. onChange fires only for genuine
 * external edits (not our own writes, not duplicate fs events for
 * unchanged content). Every genuine external edit is also backed up.
 * Returns an unsubscribe function; the underlying watcher closes once the
 * last subscriber for a path leaves.
 */
export const watchFile = (
  absPath: string,
  projectDir: string,
  onChange: Listener,
): (() => void) => {
  let entry = entries.get(absPath);
  if (!entry) {
    const watcher = chokidar.watch(absPath, {
      awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
    });
    const created: WatchEntry = { watcher, listeners: new Set(), lastHash: null };
    entries.set(absPath, created);
    entry = created;

    watcher.on("change", () => {
      void (async () => {
        let sha1: string;
        try {
          sha1 = await sha1File(absPath);
        } catch {
          return; // file briefly missing mid-write; ignore this tick
        }
        if (sha1 === created.lastHash) return; // our own echo, or a no-op touch
        created.lastHash = sha1;
        await backupFile(absPath, projectDir);
        for (const listener of created.listeners) listener(sha1);
      })();
    });
  }

  entry.listeners.add(onChange);
  return () => {
    const current = entries.get(absPath);
    if (!current) return;
    current.listeners.delete(onChange);
    if (current.listeners.size === 0) {
      void current.watcher.close();
      entries.delete(absPath);
    }
  };
};
