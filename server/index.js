import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, nowIso } from "./db.js";
import { llmStatus } from "./llm.js";
import {
  coachRound,
  judgeRound,
  opponentOpening,
  opponentRebuttal,
} from "./agents.js";
import { seedIfEmpty } from "./seed.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 7108);
const motions = JSON.parse(fs.readFileSync(path.join(root, "data", "motions.json"), "utf8"));

const app = express();
app.use(express.json({ limit: "1mb" }));

function getMotion(session) {
  return (
    motions.find((m) => m.id === session.motion_id) || {
      id: session.motion_id,
      title: session.motion_title,
      theme: "Custom",
    }
  );
}

function loadSession(id) {
  const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
  if (!session) return null;
  const turns = db
    .prepare("SELECT id, role, agent, content, created_at AS createdAt FROM turns WHERE session_id = ? ORDER BY id")
    .all(id);
  const scores = db.prepare("SELECT * FROM scores WHERE session_id = ?").get(id) || null;
  return {
    id: session.id,
    motionId: session.motion_id,
    motionTitle: session.motion_title,
    userSide: session.user_side,
    difficulty: session.difficulty,
    phase: session.phase,
    createdAt: session.created_at,
    finishedAt: session.finished_at,
    turns,
    scores: scores
      ? {
          argument: scores.argument,
          evidence: scores.evidence,
          rebuttal: scores.rebuttal,
          clarity: scores.clarity,
          total: scores.total,
          judgeNotes: scores.judge_notes,
          coachNotes: scores.coach_notes,
          sampleRebuttal: scores.sample_rebuttal,
        }
      : null,
  };
}

function userTurns(sessionId) {
  return db
    .prepare("SELECT content FROM turns WHERE session_id = ? AND role = 'user' ORDER BY id")
    .all(sessionId)
    .map((row) => row.content);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "DebateThrone", llm: llmStatus() });
});

app.get("/api/motions", (_req, res) => {
  res.json(motions.map(({ id, title, theme }) => ({ id, title, theme })));
});

app.get("/api/sessions", (_req, res) => {
  const rows = db.prepare("SELECT id FROM sessions ORDER BY id DESC").all();
  res.json(rows.map((row) => loadSession(row.id)));
});

app.get("/api/progress", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT sessions.id, sessions.motion_title, sessions.difficulty, sessions.user_side,
              sessions.created_at, scores.total, scores.argument, scores.evidence,
              scores.rebuttal, scores.clarity
       FROM sessions
       LEFT JOIN scores ON scores.session_id = sessions.id
       WHERE sessions.phase = 'done'
       ORDER BY sessions.id`
    )
    .all();
  res.json(rows);
});

app.post("/api/sessions", async (req, res) => {
  const userSide = req.body?.userSide === "against" ? "against" : "for";
  const difficulty = ["novice", "standard", "champion"].includes(req.body?.difficulty)
    ? req.body.difficulty
    : "standard";
  let motion = motions.find((m) => m.id === req.body?.motionId);
  const custom = String(req.body?.customMotion || "").trim();
  if (!motion && custom) {
    motion = { id: "custom", title: custom, theme: "Custom" };
  }
  if (!motion) return res.status(400).json({ error: "Pick a motion or write a custom one." });

  const inserted = db
    .prepare(
      `INSERT INTO sessions (motion_id, motion_title, user_side, difficulty, phase, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(motion.id, motion.title, userSide, difficulty, "awaiting_user", nowIso());
  const sessionId = Number(inserted.lastInsertRowid);

  const opening = await opponentOpening({ motion, userSide, difficulty });
  db.prepare(
    `INSERT INTO turns (session_id, role, agent, content, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(sessionId, "opponent", "opponent", opening.content, nowIso());

  res.status(201).json({
    ...loadSession(sessionId),
    trace: [opening.trace],
    llm: llmStatus(),
  });
});

app.get("/api/sessions/:id", (req, res) => {
  const session = loadSession(Number(req.params.id));
  if (!session) return res.status(404).json({ error: "Session not found." });
  res.json(session);
});

app.post("/api/sessions/:id/turn", async (req, res) => {
  const id = Number(req.params.id);
  const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
  if (!session) return res.status(404).json({ error: "Session not found." });
  if (session.phase === "done") return res.status(400).json({ error: "This round is already finished." });

  const message = String(req.body?.message || "").trim();
  if (message.length < 8) {
    return res.status(400).json({ error: "Write a fuller speech — at least a sentence or two." });
  }

  db.prepare(
    `INSERT INTO turns (session_id, role, agent, content, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, "user", "user", message, nowIso());

  const motion = getMotion(session);
  const speeches = userTurns(id);
  const trace = [];

  if (session.phase === "awaiting_user") {
    const rebuttal = await opponentRebuttal({
      motion,
      userSide: session.user_side,
      difficulty: session.difficulty,
      userSpeech: message,
    });
    db.prepare(
      `INSERT INTO turns (session_id, role, agent, content, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(id, "opponent", "opponent", rebuttal.content, nowIso());
    db.prepare("UPDATE sessions SET phase = ? WHERE id = ?").run("awaiting_rebuttal", id);
    trace.push(rebuttal.trace);
    return res.json({ ...loadSession(id), trace, llm: llmStatus() });
  }

  if (session.phase === "awaiting_rebuttal") {
    const scores = await judgeRound({
      motion,
      userSide: session.user_side,
      difficulty: session.difficulty,
      userTurns: speeches,
    });
    const coach = await coachRound({
      motion,
      userSide: session.user_side,
      difficulty: session.difficulty,
      userTurns: speeches,
      scores,
    });
    db.prepare(
      `INSERT INTO scores (session_id, argument, evidence, rebuttal, clarity, total, judge_notes, coach_notes, sample_rebuttal, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      scores.argument,
      scores.evidence,
      scores.rebuttal,
      scores.clarity,
      scores.total,
      scores.notes,
      coach.feedback,
      coach.sampleRebuttal,
      nowIso()
    );
    db.prepare("UPDATE sessions SET phase = ?, finished_at = ? WHERE id = ?").run("done", nowIso(), id);
    trace.push(scores.trace, coach.trace);
    return res.json({ ...loadSession(id), trace, llm: llmStatus() });
  }

  res.status(400).json({ error: "Unexpected session phase." });
});

const dist = path.join(root, "client", "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
}

app.listen(PORT, "127.0.0.1", async () => {
  console.log(`DebateThrone running at http://127.0.0.1:${PORT}`);
  console.log(`Agent mode: ${llmStatus().provider}`);
  try {
    const seeded = await seedIfEmpty();
    if (seeded.seeded) console.log("Seeded demo debate sessions.");
  } catch (err) {
    console.error("Seed failed:", err);
  }
});
