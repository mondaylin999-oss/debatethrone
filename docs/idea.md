# DebateThrone — idea brief

**Hackathon:** HackTheThrone Hackathon  
**Organizer:** HackWithPune  
**Tracks:** Agentic AI, Full Stack Development  
**Round 1 deliverable:** structured idea PDF

## Problem

Students preparing for debates, interviews, or presentations rarely get a patient opponent. Club practice depends on whoever is free that evening. Feedback, when it comes, is often a single vague comment.

## Who faces it

University students in debate clubs, Model UN, interview preparation, and presentation practice.

## Proposed solution

DebateThrone is a sparring coach with three agent roles. The user picks a motion, a side, and a difficulty. The opponent agent opens, rebuts the user's points, and asks a cross-examination question. After the round, a judge agent scores argument quality, evidence, rebuttal, and clarity. A coach agent gives specific improvements and a stronger sample rebuttal. Past rounds are saved so progress is visible.

## Core features

1. Motion library plus custom motions; choose side and difficulty.
2. Turn-based sparring with an opponent agent.
3. Judge agent scoring with a rubric breakdown.
4. Coach agent feedback and an improved sample rebuttal.
5. Progress history across sessions.
6. Scripted or rule-based responses offline; an LLM when a key is set.

## Agent roles

- **Opponent** — opening case, rebuttal, cross-examination.
- **Judge** — 0–25 marks on argument, evidence, rebuttal, and clarity.
- **Coach** — names the weakest rubric line and writes a stronger sample speech.

Without a key, the opponent uses a motion bank and the judge uses transparent language rules (claim words, examples, rebuttal markers, sentence length). With a key, the same roles call the model and fall back if the call fails.

## Stack

- React + TypeScript chat-style UI
- Node.js + Express backend
- SQLite for sessions, turns, and scores
- Optional Gemini / Groq / OpenAI

## Why it fits HackTheThrone

The product is conversational practice with multiple agent roles, plus a full-stack app with saved history. The throne theme matches a "win the debate" floor.

## Round 2 / Round 3 improvements we would promise

1. Timed speeches with a visible clock.
2. A drill mode that repeats only the weakest rubric skill.
3. Export a round transcript and scores as a PDF for a coach.

## Demo plan

1. Start a standard round on the AI-in-exams motion.
2. Deliver two short speeches.
3. Show the judge breakdown and coach sample.
4. Open Progress and compare with the seeded earlier rounds.
