import { FormEvent, useEffect, useState } from "react";

type Motion = { id: string; title: string; theme: string };
type Turn = { id: number; role: string; agent: string; content: string };
type Scores = {
  argument: number;
  evidence: number;
  rebuttal: number;
  clarity: number;
  total: number;
  judgeNotes: string;
  coachNotes: string;
  sampleRebuttal: string;
};
type Session = {
  id: number;
  motionTitle: string;
  userSide: string;
  difficulty: string;
  phase: string;
  turns: Turn[];
  scores: Scores | null;
  trace?: string[];
};
type ProgressRow = {
  id: number;
  motion_title: string;
  difficulty: string;
  user_side: string;
  total: number | null;
  created_at: string;
};

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

export default function App() {
  const [motions, setMotions] = useState<Motion[]>([]);
  const [motionId, setMotionId] = useState("ai-exams");
  const [customMotion, setCustomMotion] = useState("");
  const [userSide, setUserSide] = useState<"for" | "against">("for");
  const [difficulty, setDifficulty] = useState("standard");
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("rule-based");
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [history, setHistory] = useState<Session[]>([]);
  const [view, setView] = useState<"floor" | "progress">("floor");

  useEffect(() => {
    api<{ llm: { provider: string } }>("/api/health").then((h) => setProvider(h.llm.provider));
    api<Motion[]>("/api/motions").then(setMotions);
    refreshMeta();
  }, []);

  async function refreshMeta() {
    const [p, s] = await Promise.all([
      api<ProgressRow[]>("/api/progress"),
      api<Session[]>("/api/sessions"),
    ]);
    setProgress(p);
    setHistory(s);
  }

  async function startRound(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api<Session>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          motionId: customMotion.trim() ? undefined : motionId,
          customMotion,
          userSide,
          difficulty,
        }),
      });
      setSession(created);
      setDraft("");
      setView("floor");
      await refreshMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start");
    } finally {
      setBusy(false);
    }
  }

  async function sendSpeech(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api<Session>(`/api/sessions/${session.id}/turn`, {
        method: "POST",
        body: JSON.stringify({ message: draft }),
      });
      setSession(updated);
      setDraft("");
      await refreshMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Turn failed");
    } finally {
      setBusy(false);
    }
  }

  async function openSession(id: number) {
    const loaded = await api<Session>(`/api/sessions/${id}`);
    setSession(loaded);
    setView("floor");
  }

  const prompt =
    session?.phase === "awaiting_user"
      ? "Your constructive speech"
      : session?.phase === "awaiting_rebuttal"
        ? "Your rebuttal and answer to the question"
        : "";

  return (
    <div className="shell">
      <header className="hero">
        <div>
          <p className="eyebrow">HackTheThrone · Agentic AI</p>
          <h1>DebateThrone</h1>
          <p className="lede">
            Spar with an opponent agent, then face a judge and a coach. Offline scripts work with no key.
          </p>
        </div>
        <div className="hero-side">
          <span className="pill">{provider === "rule-based" ? "Offline scripted agents" : `LLM: ${provider}`}</span>
          <nav>
            <button className={view === "floor" ? "active" : ""} onClick={() => setView("floor")}>Floor</button>
            <button className={view === "progress" ? "active" : ""} onClick={() => { setView("progress"); refreshMeta(); }}>Progress</button>
          </nav>
        </div>
      </header>

      {error && <div className="banner">{error}</div>}

      {view === "floor" && (
        <div className="layout">
          <form className="card setup" onSubmit={startRound}>
            <h2>Take the floor</h2>
            <label>
              Motion
              <select value={motionId} onChange={(e) => setMotionId(e.target.value)}>
                {motions.map((m) => (
                  <option key={m.id} value={m.id}>{m.theme}: {m.title}</option>
                ))}
              </select>
            </label>
            {!customMotion.trim() && (
              <p className="hint">{motions.find((m) => m.id === motionId)?.title}</p>
            )}
            <label>
              Or write a custom motion
              <input
                value={customMotion}
                onChange={(e) => setCustomMotion(e.target.value)}
                placeholder="This House would..."
              />
            </label>
            <fieldset>
              <legend>Your side</legend>
              <label className="inline"><input type="radio" checked={userSide === "for"} onChange={() => setUserSide("for")} /> For</label>
              <label className="inline"><input type="radio" checked={userSide === "against"} onChange={() => setUserSide("against")} /> Against</label>
            </fieldset>
            <label>
              Difficulty
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="novice">Novice</option>
                <option value="standard">Standard</option>
                <option value="champion">Champion</option>
              </select>
            </label>
            <button className="primary" disabled={busy} type="submit">
              {busy ? "Calling the opponent…" : "Start sparring"}
            </button>
            <p className="hint">Seeded demo rounds are in Progress. Start a new round to try the live agents.</p>
          </form>

          <section className="card floor">
            {!session && <p className="hint">Pick a motion and start. The opponent opens first.</p>}
            {session && (
              <>
                <div className="floor-head">
                  <div>
                    <h2>{session.motionTitle}</h2>
                    <p className="hint">You are {session.userSide} · {session.difficulty}</p>
                  </div>
                  <span className="phase">{session.phase.replace("_", " ")}</span>
                </div>
                {session.trace && session.trace.length > 0 && (
                  <ul className="trace">
                    {session.trace.map((line, i) => <li key={i}>{line}</li>)}
                  </ul>
                )}
                <div className="chat">
                  {session.turns.map((turn) => (
                    <article key={turn.id} className={`bubble ${turn.role}`}>
                      <b>{turn.role === "user" ? "You" : "Opponent"}</b>
                      <p>{turn.content}</p>
                    </article>
                  ))}
                </div>
                {session.phase !== "done" && (
                  <form onSubmit={sendSpeech}>
                    <label>
                      {prompt}
                      <textarea rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} required />
                    </label>
                    <button className="primary" disabled={busy} type="submit">
                      {busy ? "Agents thinking…" : "Send speech"}
                    </button>
                  </form>
                )}
                {session.scores && (
                  <div className="scores">
                    <h3>Judge · {session.scores.total}/100</h3>
                    <div className="rubric">
                      <span>Argument {session.scores.argument}/25</span>
                      <span>Evidence {session.scores.evidence}/25</span>
                      <span>Rebuttal {session.scores.rebuttal}/25</span>
                      <span>Clarity {session.scores.clarity}/25</span>
                    </div>
                    <p>{session.scores.judgeNotes}</p>
                    <h3>Coach</h3>
                    <p>{session.scores.coachNotes}</p>
                    <blockquote>{session.scores.sampleRebuttal}</blockquote>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {view === "progress" && (
        <section className="card">
          <h2>Progress across rounds</h2>
          <div className="bars">
            {progress.map((row) => (
              <button key={row.id} className="bar-row" onClick={() => openSession(row.id)}>
                <span>{row.motion_title}<small> · {row.user_side} · {row.difficulty}</small></span>
                <i style={{ width: `${row.total || 0}%` }} />
                <b>{row.total ?? "—"}</b>
              </button>
            ))}
          </div>
          <h3>All sessions</h3>
          <div className="history">
            {history.map((item) => (
              <button key={item.id} onClick={() => openSession(item.id)}>
                <strong>{item.motionTitle}</strong>
                <span>{item.userSide} · {item.difficulty} · {item.phase}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
