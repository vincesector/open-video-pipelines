import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const EDVID_DIR = process.env.EDVID_HOME ?? path.join(os.homedir(), ".edvid");
export const REGISTRY_FILE = path.join(EDVID_DIR, "sessions.json");
export const BACKUPS_DIR = path.join(EDVID_DIR, "backups");

export type RegistryEntry = {
  projectDir: string;
  pipeline: string;
  createdAt: string;
};

export const readRegistry = async (): Promise<RegistryEntry[]> => {
  try {
    const raw = await fs.readFile(REGISTRY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/**
 * Resolves a client-supplied projectDir to the canonical registered path, or
 * null if it is not registered. Comparing realpaths (not raw strings) closes
 * the trailing-slash / relative-segment / symlink whitelist bypasses.
 */
export const resolveRegisteredDir = async (
  projectDir: string,
): Promise<string | null> => {
  if (!projectDir) return null;
  let real: string;
  try {
    real = await fs.realpath(projectDir);
  } catch {
    return null;
  }
  const registry = await readRegistry();
  for (const entry of registry) {
    try {
      const entryReal = await fs.realpath(entry.projectDir);
      if (entryReal === real) return entryReal;
    } catch {
      // registered dir no longer exists on disk; skip it
    }
  }
  return null;
};
