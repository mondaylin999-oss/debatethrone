# DebateThrone

Agentic debate sparring coach. Built for the HackTheThrone idea: pick a motion, a side, and a difficulty. An opponent agent opens, rebuts, and asks a cross-examination question. A judge agent scores the round. A coach agent suggests improvements and a stronger sample rebuttal.

## Requirements

- Node.js 22 or newer (uses built-in `node:sqlite`)
- npm

No paid services. No API key is required.

## Run

```bash
cd debatethrone
npm install
npm run build
npm start
```

Open [http://127.0.0.1:7108](http://127.0.0.1:7108).

On first start the app creates `data/debatethrone.db` and seeds two finished demo rounds so Progress is not empty.

## Demo workflow

1. Leave the default motion, or pick another from the library.
2. Choose **For** or **Against** and a difficulty.
3. Click **Start sparring**. The opponent agent opens.
4. Write a constructive speech and send it.
5. Read the rebuttal and cross-examination question, then send your reply.
6. Read the judge rubric (argument, evidence, rebuttal, clarity) and the coach notes.
7. Open **Progress** to compare scores across seeded and new rounds.

Custom motions work offline with a generic argument bank.

## Optional LLM

If `GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` is set, the three agents ask the model for speeches and feedback. If the call fails, DebateThrone falls back to the scripted bank and the rule-based rubric.

```bash
export GROQ_API_KEY=your_key_here
npm start
```

Never commit a real key.

## Reset demo data

```bash
npm run seed
```

## Scripts

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run build` | Build the React UI |
| `npm start` | Serve UI + API on port 7108 |
| `npm run seed` | Reset and reload seeded sessions |
| `npm run dev` | API only |
| `npm run dev:client` | Vite dev server on port 5178 |

## Idea PDF

- `idea.pdf` — Round 1 structured idea
- `docs/idea.md` — source for the PDF

## GitHub Pages demo

The docs/ folder is a static copy of this app for GitHub Pages. It runs entirely in the browser. There is no Node or Python server on Pages.

The original server behavior is included in docs/static-api.js, with the seeded demo data. Requests the app would send to /api are handled in the page. Changes that the original app saved on the server are stored in this browser's localStorage, so they stay after a reload on the same browser and are not shared with anyone else. Asset paths are relative, so the demo works from https://mondaylin999-oss.github.io/debatethrone/docs/.

To publish it, set GitHub Pages to deploy from the main branch and the /docs folder. To try it locally, serve this repository folder with any static file server and open /docs/. Opening docs/index.html directly from disk may not load the scripts.

The source app at the repository root is unchanged and still runs with its own local server, as described above.
