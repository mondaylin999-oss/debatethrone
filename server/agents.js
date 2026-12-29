import { completeJson, llmStatus } from "./llm.js";

const DIFFICULTY = {
  novice: { label: "Novice", pressure: "gentle", judgeStrict: 0 },
  standard: { label: "Standard", pressure: "firm", judgeStrict: 1 },
  champion: { label: "Champion", pressure: "sharp", judgeStrict: 2 },
};

export function opponentSide(userSide) {
  return userSide === "for" ? "against" : "for";
}

function bankFor(motion, side) {
  if (motion && motion[side]) return motion[side];
  return {
    opening:
      side === "for"
        ? "We support the motion because the status quo leaves the people closest to the problem with the least voice. A clear rule, applied equally, is fairer than an informal habit."
        : "We oppose the motion because a sweeping rule ignores cost, staffing, and the people who already found a workable middle path. Reform the weak points instead of rewriting the whole system.",
    rebuttal:
      side === "for"
        ? "The other side asks for patience, but delay has a price. If the harm is visible now, a limited trial with a review date is more responsible than waiting for a perfect plan."
        : "The other side treats a slogan as a plan. Without teachers, money, or enforcement, the motion becomes a poster. We should fix the bottleneck we can actually staff.",
    question: "What is the first practical step your side would take on Monday morning?",
    sample:
      "State the harm in one sentence, give one concrete example, answer the other side's best point, and end with the decision you want the judge to make.",
  };
}

function clipUser(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function difficultyTone(difficulty, text) {
  if (difficulty === "novice") {
    return `${text} Take your time — I will keep the clash clear.`;
  }
  if (difficulty === "champion") {
    return `${text} I will press the weakest link in that case.`;
  }
  return text;
}

export async function opponentOpening({ motion, userSide, difficulty }) {
  const side = opponentSide(userSide);
  const bank = bankFor(motion, side);
  const llm = await completeJson(
    "You are a debate opponent. Return JSON {\"speech\": string}. Stay on the motion. Be civil. 80-140 words.",
    JSON.stringify({ motion: motion.title, yourSide: side, difficulty, task: "opening" })
  );
  const speech = llm?.speech || difficultyTone(difficulty, bank.opening);
  return {
    agent: "opponent",
    role: "opponent",
    content: speech,
    trace: `Opponent agent opened for the ${side} side (${DIFFICULTY[difficulty]?.label || difficulty}).`,
    llm: llmStatus(),
  };
}

export async function opponentRebuttal({ motion, userSide, difficulty, userSpeech }) {
  const side = opponentSide(userSide);
  const bank = bankFor(motion, side);
  const user = clipUser(userSpeech);
  const llm = await completeJson(
    "You are a debate opponent. Return JSON {\"speech\": string, \"question\": string}. Rebut the user's points, then ask one cross-examination question. Civil, 90-150 words.",
    JSON.stringify({
      motion: motion.title,
      yourSide: side,
      difficulty,
      userSpeech: user,
    })
  );
  let speech;
  if (llm?.speech) {
    speech = llm.question ? `${llm.speech}\n\nCross-examination: ${llm.question}` : llm.speech;
  } else {
    const echo = user
      ? `You argued: "${user.slice(0, 180)}${user.length > 180 ? "…" : ""}". `
      : "You have not put a clear claim on the table yet. ";
    const press =
      difficulty === "champion"
        ? "That claim needs a mechanism, not only a value."
        : difficulty === "novice"
          ? "Let me test that with one question."
          : "That still leaves the hardest trade-off unanswered.";
    speech = `${echo}${bank.rebuttal} ${press}\n\nCross-examination: ${bank.question}`;
  }
  return {
    agent: "opponent",
    role: "opponent",
    content: speech,
    trace: "Opponent agent rebutted the user's speech and asked a cross-examination question.",
    llm: llmStatus(),
  };
}

function scoreDimension(text, kind, strict) {
  const t = clipUser(text);
  const words = t ? t.split(" ").length : 0;
  let score = 8;
  if (words >= 40) score += 4;
  if (words >= 80) score += 3;
  if (words >= 120) score += 2;
  if (words < 20) score -= 4;

  if (kind === "argument") {
    if (/\b(because|therefore|so|thus|should|must)\b/i.test(t)) score += 3;
    if (/\b(first|second|finally|my case)\b/i.test(t)) score += 2;
  }
  if (kind === "evidence") {
    if (/\b(for example|for instance|according to|percent|%|study|data|in 20\d\d)\b/i.test(t)) score += 5;
    if (/\d/.test(t)) score += 2;
    if (!/\b(for example|because|when)\b/i.test(t)) score -= 2;
  }
  if (kind === "rebuttal") {
    if (/\b(however|but|you said|you argued|that ignores|on the other side|even if)\b/i.test(t)) score += 5;
    if (/\?/.test(t)) score += 1;
  }
  if (kind === "clarity") {
    const sentences = t.split(/[.!?]+/).filter(Boolean);
    const avg = sentences.length ? words / sentences.length : words;
    if (avg > 8 && avg < 28) score += 3;
    if (/\b(um|uh|like like)\b/i.test(t)) score -= 2;
    if (sentences.length >= 3) score += 2;
  }

  score -= strict;
  return Math.max(4, Math.min(25, score));
}

export async function judgeRound({ motion, userSide, difficulty, userTurns }) {
  const combined = userTurns.map(clipUser).join("\n");
  const rebuttalText = userTurns[1] || userTurns[0] || "";
  const strict = DIFFICULTY[difficulty]?.judgeStrict ?? 1;
  const llm = await completeJson(
    "You are a debate judge. Return JSON {\"argument\": number, \"evidence\": number, \"rebuttal\": number, \"clarity\": number, \"notes\": string}. Each score is 0-25. Be specific.",
    JSON.stringify({ motion: motion.title, userSide, difficulty, userTurns })
  );

  const argument = clampScore(llm?.argument ?? scoreDimension(combined, "argument", strict));
  const evidence = clampScore(llm?.evidence ?? scoreDimension(combined, "evidence", strict));
  const rebuttal = clampScore(llm?.rebuttal ?? scoreDimension(rebuttalText, "rebuttal", strict));
  const clarity = clampScore(llm?.clarity ?? scoreDimension(combined, "clarity", strict));
  const total = argument + evidence + rebuttal + clarity;
  const notes =
    llm?.notes ||
    [
      `Argument ${argument}/25: ${argument >= 18 ? "The case has a clear claim and a reason." : "State the claim in the first sentence, then give two reasons."}`,
      `Evidence ${evidence}/25: ${evidence >= 18 ? "Examples make the case concrete." : "Add one named example, number, or classroom-scale fact."}`,
      `Rebuttal ${rebuttal}/25: ${rebuttal >= 18 ? "You answered the other side." : "Quote the opponent's best point, then say why it fails."}`,
      `Clarity ${clarity}/25: ${clarity >= 18 ? "The speech is easy to follow." : "Use shorter sentences and signpost first, second, finally."}`,
    ].join(" ");

  return {
    agent: "judge",
    argument,
    evidence,
    rebuttal,
    clarity,
    total,
    notes,
    trace: `Judge agent scored the round ${total}/100.`,
    llm: llmStatus(),
  };
}

function clampScore(n) {
  const v = Number(n);
  if (Number.isNaN(v)) return 12;
  return Math.max(0, Math.min(25, Math.round(v)));
}

export async function coachRound({ motion, userSide, difficulty, userTurns, scores }) {
  const bank = bankFor(motion, userSide);
  const last = clipUser(userTurns[userTurns.length - 1] || "");
  const llm = await completeJson(
    "You are a debate coach. Return JSON {\"feedback\": string, \"sampleRebuttal\": string}. Be specific and kind. Sample rebuttal 70-120 words.",
    JSON.stringify({ motion: motion.title, userSide, difficulty, userTurns, scores })
  );

  const weak = [
    ["argument", scores.argument],
    ["evidence", scores.evidence],
    ["rebuttal", scores.rebuttal],
    ["clarity", scores.clarity],
  ].sort((a, b) => a[1] - b[1])[0][0];

  const tips = {
    argument: "Open with one sentence that a judge could write on the ballot: 'We win because…'",
    evidence: "Insert one concrete example after your first reason. A campus, city, or classroom example is enough.",
    rebuttal: "Start the second speech with 'The other side said…' and answer that point before repeating your case.",
    clarity: "Use three short beats: claim, example, impact. Cut filler and finish with the decision you want.",
  };

  const feedback =
    llm?.feedback ||
    `Your lowest mark was ${weak} (${scores[weak]}/25). ${tips[weak]} Difficulty was ${DIFFICULTY[difficulty]?.label || difficulty}. ${
      last ? `Your last speech was ${last.split(" ").length} words.` : "Give the next speech a clear first line."
    }`;

  const sampleRebuttal = llm?.sampleRebuttal || bank.sample;
  return {
    agent: "coach",
    feedback,
    sampleRebuttal,
    trace: "Coach agent wrote improvements and a stronger sample rebuttal.",
    llm: llmStatus(),
  };
}

export { DIFFICULTY };
