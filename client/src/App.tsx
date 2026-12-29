import { FormEvent, useEffect, useRef, useState } from "react";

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

const PHASES = [
  { id: "awaiting_user", label: "Speech" },
  { id: "awaiting_rebuttal", label: "Rebuttal" },
  { id: "done", label: "Verdict" },
] as const;

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

function phaseIndex(phase: string) {
  const index = PHASES.findIndex((item) => item.id === phase);
  return index < 0 ? 0 : index;
}

function phaseLabel(phase: string) {
  return PHASES.find((item) => item.id === phase)?.label ?? phase.replace("_", " ");
}

export default function App() {
  const [motions, setMotions] = useState<Motion[]>([]);
  const [motionId, setMotionId] = useState("ai-exams");
  const [customMotion, setCustomMotion] = useState("");
  const [userSide, setUserSide] = useState<"for" | "against">("for");
  const [difficulty, setDifficulty] = useState("standard");
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"start" | "turn" | null>(null);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("rule-based");
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [history, setHistory] = useState<Session[]>([]);
  const [view, setView] = useState<"floor" | "progress">("floor");
  const pagesDemo = Boolean((globalThis as { __STATIC_APP_ID__?: string }).__STATIC_APP_ID__);
  const floorRef = useRef<HTMLElement>(null);

  function revealFloor() {
    if (window.matchMedia("(max-width: 900px)").matches) {
      floorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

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
    setBusy("start");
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
      revealFloor();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start");
    } finally {
      setBusy(null);
    }
  }

  async function sendSpeech(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    setBusy("turn");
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
      setBusy(null);
    }
  }

  async function openSession(id: number) {
    const loaded = await api<Session>(`/api/sessions/${id}`);
    setSession(loaded);
    setView("floor");
    revealFloor();
  }

  const prompt =
    session?.phase === "awaiting_user"
      ? "Your constructive speech"
      : session?.phase === "awaiting_rebuttal"
        ? "Your rebuttal and answer to the question"
        : "";

  const selectedMotion = motions.find((m) => m.id === motionId);
  const currentPhase = session ? phaseIndex(session.phase) : -1;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">DT</span>
          <div>
            <p className="eyebrow">HackTheThrone · Agentic AI</p>
            <h1>DebateThrone</h1>
          </div>
        </div>
        <div className="topbar-side">
          <div className="pills">
            {pagesDemo && <span className="pill pill-demo">GitHub Pages demo</span>}
            <span className="pill">{provider === "rule-based" ? "Offline scripted agents" : `LLM: ${provider}`}</span>
          </div>
          <nav aria-label="Primary">
            <button className={view === "floor" ? "active" : ""} onClick={() => setView("floor")}>Floor</button>
            <button className={view === "progress" ? "active" : ""} onClick={() => { setView("progress"); refreshMeta(); }}>Progress</button>
          </nav>
        </div>
      </header>

      <p className="lede">
        Spar with an opponent agent, then face a judge and a coach. Offline scripts work with no key.
      </p>

      {error && <div className="banner" role="alert">{error}</div>}

      {view === "floor" && (
        <div className="layout">
          <form className="card setup" onSubmit={startRound}>
            <div className="card-kicker">Round setup</div>
            <h2>Take the floor</h2>
            <label>
              Motion
              <select value={motionId} onChange={(e) => setMotionId(e.target.value)}>
                {motions.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </label>
            {!customMotion.trim() && selectedMotion && (
              <blockquote className="motion-preview">
                <small>{selectedMotion.theme}</small>
                {selectedMotion.title}
              </blockquote>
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
              <div className="choice-row">
                <label className={`choice ${userSide === "for" ? "on" : ""}`}>
                  <input type="radio" name="side" checked={userSide === "for"} onChange={() => setUserSide("for")} />
                  For
                </label>
                <label className={`choice ${userSide === "against" ? "on" : ""}`}>
                  <input type="radio" name="side" checked={userSide === "against"} onChange={() => setUserSide("against")} />
                  Against
                </label>
              </div>
            </fieldset>
            <fieldset>
              <legend>Difficulty</legend>
              <div className="choice-row three">
                {(["novice", "standard", "champion"] as const).map((level) => (
                  <label key={level} className={`choice ${difficulty === level ? "on" : ""}`}>
                    <input
                      type="radio"
                      name="difficulty"
                      checked={difficulty === level}
                      onChange={() => setDifficulty(level)}
                    />
                    {level[0].toUpperCase() + level.slice(1)}
                  </label>
                ))}
              </div>
            </fieldset>
            <button className="primary" disabled={Boolean(busy)} type="submit">
              {busy === "start" ? "Calling the opponent…" : "Start sparring"}
            </button>
            <p className="hint">Seeded demo rounds are in Progress. Start a new round to try the live agents.</p>
          </form>

          <section className="card floor" ref={floorRef}>
            {!session && (
              <div className="empty">
                <p className="card-kicker">The chamber is ready</p>
                <h2>Pick a motion and start</h2>
                <p className="hint">The opponent opens first. After two speeches, the judge scores the round and the coach writes a stronger sample.</p>
                <div className="agents">
                  <article>
                    <b>Opponent</b>
                    <span>Opening, rebuttal, cross-exam</span>
                  </article>
                  <article>
                    <b>Judge</b>
                    <span>Argument, evidence, rebuttal, clarity</span>
                  </article>
                  <article>
                    <b>Coach</b>
                    <span>Notes and a sample rebuttal</span>
                  </article>
                </div>
              </div>
            )}
            {session && (
              <>
                <div className="floor-head">
                  <div>
                    <p className="card-kicker">Live round</p>
                    <h2>{session.motionTitle}</h2>
                    <p className="hint">You are {session.userSide} · {session.difficulty}</p>
                  </div>
                  <span className="phase">{phaseLabel(session.phase)}</span>
                </div>
                <ol className="stepper" aria-label="Round progress">
                  {PHASES.map((item, index) => (
                    <li key={item.id} className={index <= currentPhase ? "done" : ""}>
                      <i />
                      {item.label}
                    </li>
                  ))}
                </ol>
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
                  <form className="composer" onSubmit={sendSpeech}>
                    <label>
                      {prompt}
                      <textarea rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} required />
                    </label>
                    <button className="primary" disabled={Boolean(busy)} type="submit">
                      {busy === "turn" ? "Agents thinking…" : "Send speech"}
                    </button>
                  </form>
                )}
                {session.scores && (
                  <div className="scores">
                    <div className="score-hero">
                      <div>
                        <p className="card-kicker">Judge</p>
                        <h3>Round score</h3>
                      </div>
                      <strong>{session.scores.total}<small>/100</small></strong>
                    </div>
                    <div className="rubric">
                      {([
                        ["Argument", session.scores.argument],
                        ["Evidence", session.scores.evidence],
                        ["Rebuttal", session.scores.rebuttal],
                        ["Clarity", session.scores.clarity],
                      ] as const).map(([label, value]) => (
                        <div key={label} className="meter">
                          <span>{label}</span>
                          <i><em style={{ width: `${(value / 25) * 100}%` }} /></i>
                          <b>{value}/25</b>
                        </div>
                      ))}
                    </div>
                    <p>{session.scores.judgeNotes}</p>
                    <div className="coach">
                      <h3>Coach</h3>
                      <p>{session.scores.coachNotes}</p>
                      <p className="card-kicker">Sample rebuttal</p>
                      <blockquote>{session.scores.sampleRebuttal}</blockquote>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {view === "progress" && (
        <section className="card progress-card">
          <p className="card-kicker">History</p>
          <h2>Progress across rounds</h2>
          <div className="bars">
            {progress.map((row) => (
              <button key={row.id} className="bar-row" onClick={() => openSession(row.id)}>
                <span>{row.motion_title}<small> · {row.user_side} · {row.difficulty}</small></span>
                <i><em style={{ width: `${row.total || 0}%` }} /></i>
                <b>{row.total ?? "—"}</b>
              </button>
            ))}
          </div>
          <h3>All sessions</h3>
          <div className="history">
            {history.map((item) => (
              <button key={item.id} onClick={() => openSession(item.id)}>
                <strong>{item.motionTitle}</strong>
                <span>{item.userSide} · {item.difficulty} · {item.phase.replace("_", " ")}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
