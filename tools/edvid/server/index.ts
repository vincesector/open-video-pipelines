import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import fssync from "node:fs";
import path from "node:path";
import express, { type Request, type Response } from "express";

import { atomicWrite } from "./lib/atomicWrite.js";
import { backupFile } from "./lib/backups.js";
import { safeJoin } from "./lib/fsSafe.js";
import { sha1Of } from "./lib/hash.js";
import { mimeFor } from "./lib/mime.js";
import { EDVID_DIR, readRegistry, resolveRegisteredDir } from "./lib/registry.js";
import { noteOwnWrite, watchFile } from "./lib/watch.js";

const PORT = 4821;
const HOST = "127.0.0.1";

const app = express();
app.use(express.json({ limit: "5mb" }));

const str = (v: unknown): string => (typeof v === "string" ? v : "");

// ---------------------------------------------------------------- sessions

app.get("/api/sessions", async (_req: Request, res: Response) => {
  const registry = await readRegistry();
  const sessions = await Promise.all(
    registry.map(async (entry) => {
      let session: Record<string, unknown> | null = null;
      try {
        const raw = await fs.readFile(
          path.join(entry.projectDir, "session.json"),
          "utf8",
        );
        session = JSON.parse(raw);
      } catch {
        session = null;
      }
      return {
        projectDir: entry.projectDir,
        pipeline: entry.pipeline,
        createdAt: entry.createdAt,
        name: path.basename(entry.projectDir),
        phase: session?.phase ?? null,
        status: session?.status ?? "unknown",
        notes: session?.notes ?? "",
      };
    }),
  );
  res.json(sessions);
});

app.get("/api/session", async (req: Request, res: Response) => {
  const projectDir = await resolveRegisteredDir(str(req.query.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  try {
    const raw = await fs.readFile(path.join(projectDir, "session.json"), "utf8");
    res.json(JSON.parse(raw));
  } catch {
    res.status(404).json({ error: "session.json not found" });
  }
});

app.post("/api/session", async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const projectDir = await resolveRegisteredDir(str(body.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  const sessionPath = path.join(projectDir, "session.json");
  let current: Record<string, unknown> = {};
  try {
    current = JSON.parse(await fs.readFile(sessionPath, "utf8"));
  } catch {
    // no session.json yet; start from empty
  }
  const updated = {
    ...current,
    ...("phase" in body ? { phase: body.phase } : {}),
    ...("status" in body ? { status: body.status } : {}),
    ...("notes" in body ? { notes: body.notes } : {}),
  };
  await backupFile(sessionPath, projectDir);
  const content = `${JSON.stringify(updated, null, 2)}\n`;
  await atomicWrite(sessionPath, content);
  noteOwnWrite(sessionPath, sha1Of(content));
  res.json(updated);
});

// -------------------------------------------------------------------- file

app.get("/api/file", async (req: Request, res: Response) => {
  const projectDir = await resolveRegisteredDir(str(req.query.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  let absPath: string;
  try {
    absPath = safeJoin(projectDir, str(req.query.path));
  } catch {
    res.status(400).json({ error: "invalid path" });
    return;
  }
  try {
    const content = await fs.readFile(absPath, "utf8");
    res.json({ content, sha1: sha1Of(content) });
  } catch {
    res.status(404).json({ error: "file not found" });
  }
});

app.post("/api/file", async (req: Request, res: Response) => {
  const body = req.body ?? {};
  if (typeof body.content !== "string") {
    res.status(400).json({ error: "content must be a string" });
    return;
  }
  const projectDir = await resolveRegisteredDir(str(body.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  let absPath: string;
  try {
    absPath = safeJoin(projectDir, str(body.path));
  } catch {
    res.status(400).json({ error: "invalid path" });
    return;
  }
  await backupFile(absPath, projectDir);
  await atomicWrite(absPath, body.content);
  const sha1 = sha1Of(body.content);
  noteOwnWrite(absPath, sha1);
  res.json({ sha1 });
});

app.get("/api/list", async (req: Request, res: Response) => {
  const projectDir = await resolveRegisteredDir(str(req.query.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  let absPath: string;
  try {
    absPath = safeJoin(projectDir, str(req.query.path));
  } catch {
    res.status(400).json({ error: "invalid path" });
    return;
  }
  try {
    const entries = await fs.readdir(absPath, { withFileTypes: true });
    res.json(entries.filter((e) => e.isFile()).map((e) => e.name).sort());
  } catch {
    res.json([]); // directory doesn't exist yet (e.g. no draft render made) — empty, not an error
  }
});

// ------------------------------------------------------------------- media

app.get("/api/media", async (req: Request, res: Response) => {
  const projectDir = await resolveRegisteredDir(str(req.query.projectDir));
  if (!projectDir) {
    res.status(403).end();
    return;
  }
  let absPath: string;
  try {
    absPath = safeJoin(projectDir, str(req.query.path));
  } catch {
    res.status(400).end();
    return;
  }
  let stat;
  try {
    stat = await fs.stat(absPath);
  } catch {
    res.status(404).end();
    return;
  }
  const contentType = mimeFor(absPath);
  const range = req.headers.range;

  if (!range) {
    res.writeHead(200, {
      "Content-Length": stat.size,
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
    });
    fssync.createReadStream(absPath).pipe(res);
    return;
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) {
    res.status(416).end();
    return;
  }
  const start = match[1] ? parseInt(match[1], 10) : 0;
  const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
  if (start >= stat.size || end >= stat.size || start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
    res.end();
    return;
  }
  res.writeHead(206, {
    "Content-Range": `bytes ${start}-${end}/${stat.size}`,
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    "Content-Type": contentType,
  });
  fssync.createReadStream(absPath, { start, end }).pipe(res);
});

// --------------------------------------------------------------------- sse

app.get("/api/events", async (req: Request, res: Response) => {
  const projectDir = await resolveRegisteredDir(str(req.query.projectDir));
  const relPath = str(req.query.path);
  if (!projectDir || !relPath) {
    res.status(400).end();
    return;
  }
  let absPath: string;
  try {
    absPath = safeJoin(projectDir, relPath);
  } catch {
    res.status(400).end();
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const unsubscribe = watchFile(absPath, projectDir, (sha1) => {
    res.write(`data: ${JSON.stringify({ type: "changed", sha1 })}\n\n`);
  });

  const heartbeat = setInterval(() => res.write(": ping\n\n"), 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

// ------------------------------------------------------------------ studio

const runningStudios = new Map<string, number>();
const STUDIO_PORT = 3001;

app.post("/api/studio", async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const projectDir = await resolveRegisteredDir(str(body.projectDir));
  if (!projectDir) {
    res.status(403).json({ error: "projectDir not registered" });
    return;
  }
  const cwd = body.dir ? path.join(projectDir, str(body.dir)) : projectDir;
  const existing = runningStudios.get(cwd);
  if (existing) {
    res.json({ port: existing, alreadyRunning: true });
    return;
  }
  const child = spawn("npm", ["run", "studio", "--", `--port=${STUDIO_PORT}`], {
    cwd,
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  runningStudios.set(cwd, STUDIO_PORT);
  res.json({ port: STUDIO_PORT, alreadyRunning: false });
});

// ------------------------------------------------------------------ health

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

await fs.mkdir(EDVID_DIR, { recursive: true });

app.listen(PORT, HOST, () => {
  console.log(`edvid server listening on http://${HOST}:${PORT}`);
});
