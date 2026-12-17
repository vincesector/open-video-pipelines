#!/usr/bin/env node
// Registers/updates an EDVID session from the command line. Pipeline SKILL.md
// files shell out to this instead of talking to the running server, so a
// session can be created whether or not `npm run dev` is up at the time.
//
// Usage:
//   node session.mjs register --projectDir "/abs/path" --pipeline dynamic-edit \
//     [--phase plan] [--status awaiting-review] [--notes "text"]
//
// Writes/merges <projectDir>/session.json and upserts the per-user registry entry in
// ~/.edvid/sessions.json (override the folder with EDVID_HOME). Re-running with the same projectDir only touches the fields
// you pass; createdAt is set once and never overwritten.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const EDVID_DIR = process.env.EDVID_HOME ?? path.join(os.homedir(), ".edvid");
const REGISTRY_FILE = path.join(EDVID_DIR, "sessions.json");

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const args = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const value = rest[i + 1];
    args[key] = value;
    i += 1;
  }
  return { command, args };
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function register(args) {
  if (!args.projectDir || !args.pipeline) {
    console.error("Usage: session.mjs register --projectDir <dir> --pipeline <name> [--phase x] [--status x] [--notes x]");
    process.exit(1);
  }
  const projectDir = fs.realpathSync(args.projectDir);

  const sessionPath = path.join(projectDir, "session.json");
  const current = readJson(sessionPath, null);
  const session = {
    ...(current ?? {}),
    pipeline: args.pipeline,
    projectDir,
    ...(args.phase !== undefined ? { phase: args.phase } : {}),
    ...(args.status !== undefined ? { status: args.status } : {}),
    ...(args.notes !== undefined ? { notes: args.notes } : {}),
    createdAt: current?.createdAt ?? new Date().toISOString(),
  };
  if (session.phase === undefined) session.phase = "";
  if (session.status === undefined) session.status = "agent-working";
  if (session.notes === undefined) session.notes = "";
  writeJson(sessionPath, session);

  const registry = readJson(REGISTRY_FILE, []);
  const list = Array.isArray(registry) ? registry : [];
  const existingIndex = list.findIndex((entry) => {
    try {
      return fs.realpathSync(entry.projectDir) === projectDir;
    } catch {
      return entry.projectDir === projectDir;
    }
  });
  const entry = { projectDir, pipeline: args.pipeline, createdAt: session.createdAt };
  if (existingIndex >= 0) {
    list[existingIndex] = entry;
  } else {
    list.push(entry);
  }
  writeJson(REGISTRY_FILE, list);

  console.log(`registered ${projectDir} (${args.pipeline}), status=${session.status}`);
}

const { command, args } = parseArgs(process.argv.slice(2));
if (command === "register") {
  register(args);
} else {
  console.error(`Unknown command: ${command}. Only "register" is supported.`);
  process.exit(1);
}
