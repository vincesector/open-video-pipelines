import path from "node:path";

/**
 * Resolves relPath inside projectDir and refuses any escape (`../..`,
 * absolute-path override, etc). projectDir itself must already be a
 * realpath-resolved, registry-checked directory — see registry.ts.
 */
export const safeJoin = (projectDir: string, relPath: string): string => {
  const base = path.resolve(projectDir);
  const resolved = path.resolve(base, relPath);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error("path escapes projectDir");
  }
  return resolved;
};
