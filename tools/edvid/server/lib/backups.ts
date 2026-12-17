import fs from "node:fs/promises";
import fssync from "node:fs";
import path from "node:path";
import { BACKUPS_DIR } from "./registry.js";

const KEEP = 20;

/**
 * Snapshots absFilePath to <edvid home>/backups/<project>/<file>.<epoch> (default home ~/.edvid), then
 * prunes to the last 20 for that file. Called before every server-side write
 * (snapshotting the content about to be overwritten) and after every
 * externally-detected change (snapshotting what just landed). No-op if the
 * file does not exist yet (nothing to protect).
 */
export const backupFile = async (
  absFilePath: string,
  projectDir: string,
): Promise<void> => {
  if (!fssync.existsSync(absFilePath)) return;
  const projectName = path.basename(projectDir);
  const fileName = path.basename(absFilePath);
  const dir = path.join(BACKUPS_DIR, projectName);
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, `${fileName}.${Date.now()}`);
  await fs.copyFile(absFilePath, dest);
  await pruneBackups(dir, fileName);
};

const pruneBackups = async (dir: string, fileName: string): Promise<void> => {
  const entries = await fs.readdir(dir);
  const prefix = `${fileName}.`;
  const matches = entries
    .filter((entry) => entry.startsWith(prefix))
    .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)));
  for (const stale of matches.slice(KEEP)) {
    await fs.unlink(path.join(dir, stale)).catch(() => {});
  }
};
