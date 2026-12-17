import { createHash } from "node:crypto";
import fs from "node:fs/promises";

export const sha1Of = (content: string): string =>
  createHash("sha1").update(content).digest("hex");

export const sha1File = async (absPath: string): Promise<string> => {
  const buf = await fs.readFile(absPath);
  return createHash("sha1").update(buf).digest("hex");
};
