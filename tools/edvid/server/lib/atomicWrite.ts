import fs from "node:fs/promises";
import path from "node:path";

/** Write via tmp file + rename so a reader never observes a half-written file. */
export const atomicWrite = async (
  absPath: string,
  content: string,
): Promise<void> => {
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const tmp = `${absPath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmp, content, "utf8");
  await fs.rename(tmp, absPath);
};
