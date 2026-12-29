import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const dataDir = path.join(root, "data");
export const dbPath = path.join(dataDir, "debatethrone.db");

fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    motion_id TEXT,
    motion_title TEXT NOT NULL,
    user_side TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    phase TEXT NOT NULL,
    created_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE TABLE IF NOT EXISTS turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    agent TEXT,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id)
  );
  CREATE TABLE IF NOT EXISTS scores (
    session_id INTEGER PRIMARY KEY,
    argument INTEGER NOT NULL,
    evidence INTEGER NOT NULL,
    rebuttal INTEGER NOT NULL,
    clarity INTEGER NOT NULL,
    total INTEGER NOT NULL,
    judge_notes TEXT NOT NULL,
    coach_notes TEXT NOT NULL,
    sample_rebuttal TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id)
  );
`);

export function nowIso() {
  return new Date().toISOString();
}
