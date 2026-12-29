import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, nowIso } from "./db.js";
import { coachRound, judgeRound, opponentOpening, opponentRebuttal } from "./agents.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const motions = JSON.parse(fs.readFileSync(path.join(root, "data", "motions.json"), "utf8"));

const DEMO_SPEECHES = [
  {
    motionId: "ai-exams",
    userSide: "against",
    difficulty: "novice",
    speeches: [
      "We oppose the motion because an exam should show what the student can do alone. For example, in our faculty a take-home essay already allows tools, while the final paper checks reasoning. If AI writes the exam answer, the grade no longer belongs to the student.",
      "The other side said workplaces use AI, and that is true. However, workplaces also have interviews and probation. A short unaided exam is the check that the student can still think when the model is wrong.",
    ],
  },
  {
    motionId: "internship-pay",
    userSide: "for",
    difficulty: "standard",
    speeches: [
      "We support paid internships because unpaid roles filter for students who can work for free. In many cities a three-month placement also means rent and transport. If the organisation uses the intern's work, a wage is the fair rule.",
      "The other side argued that small NGOs cannot pay. However, a short observational shadow can stay unpaid. Once the student owns a deliverable, pay should start. That keeps first experience without hiding free labour.",
    ],
  },
];

function sessionCount() {
  return db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n;
}

function insertTurn(sessionId, role, agent, content) {
  db.prepare(
    `INSERT INTO turns (session_id, role, agent, content, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(sessionId, role, agent, content, nowIso());
}

export async function seedIfEmpty({ reset = false } = {}) {
  if (reset) {
    db.exec("DELETE FROM scores; DELETE FROM turns; DELETE FROM sessions;");
  }
  if (sessionCount() > 0) return { seeded: false };

  for (const demo of DEMO_SPEECHES) {
    const motion = motions.find((m) => m.id === demo.motionId);
    const created = nowIso();
    const inserted = db
      .prepare(
        `INSERT INTO sessions (motion_id, motion_title, user_side, difficulty, phase, created_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(motion.id, motion.title, demo.userSide, demo.difficulty, "done", created, created);
    const sessionId = Number(inserted.lastInsertRowid);

    const opening = await opponentOpening({
      motion,
      userSide: demo.userSide,
      difficulty: demo.difficulty,
    });
    insertTurn(sessionId, "opponent", "opponent", opening.content);
    insertTurn(sessionId, "user", "user", demo.speeches[0]);
    const rebuttal = await opponentRebuttal({
      motion,
      userSide: demo.userSide,
      difficulty: demo.difficulty,
      userSpeech: demo.speeches[0],
    });
    insertTurn(sessionId, "opponent", "opponent", rebuttal.content);
    insertTurn(sessionId, "user", "user", demo.speeches[1]);

    const scores = await judgeRound({
      motion,
      userSide: demo.userSide,
      difficulty: demo.difficulty,
      userTurns: demo.speeches,
    });
    const coach = await coachRound({
      motion,
      userSide: demo.userSide,
      difficulty: demo.difficulty,
      userTurns: demo.speeches,
      scores,
    });
    db.prepare(
      `INSERT INTO scores (session_id, argument, evidence, rebuttal, clarity, total, judge_notes, coach_notes, sample_rebuttal, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      sessionId,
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
  }

  return { seeded: true };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const reset = process.argv.includes("--reset");
  const result = await seedIfEmpty({ reset });
  console.log(result.seeded ? "Seeded DebateThrone demo sessions." : "Database already has sessions.");
}
