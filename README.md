# Assignment 1: Real-Time Transcription (Speech-to-Text)

A web app where the user speaks in real time (multilingual, e.g. mixed
Hindi/English) and the system transcribes speech live, stores the
transcription history in a relational database, and exposes full CRUD
operations through a dashboard.

## Tech stack

- **Backend:** Node.js + Express
- **Database:** PostgreSQL (relational), via the `pg` driver
  (`backend/db.js`). Connection string comes from `DATABASE_URL` (see
  `.env.example`); defaults to a local instance, e.g.:
  ```bash
  docker run -d --name realtime-transcription-pg \
    -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=transcriptions \
    -p 5432:5432 postgres:16
  ```
  The schema (one `transcriptions` table) is created automatically on
  server startup if it doesn't exist.
- **Frontend:** React (JavaScript, via Vite) — source in `frontend/`,
  built to static assets in `public/`, which Express serves directly.
- **Speech-to-Text (real-time, multilingual, cross-browser):** The
  browser only captures raw microphone audio via `MediaRecorder` /
  `getUserMedia` (supported consistently in Chrome, Edge, Brave and
  Firefox). Audio chunks are streamed over a WebSocket
  (`frontend/src/useSpeechStream.js` → `ws://.../stream`) to our own Express/`ws` server
  (`backend/server.js`), which relays them to **Deepgram's** real-time
  streaming transcription API and streams the resulting interim/final
  transcript JSON straight back to the browser. Monolingual selections
  (English, Hindi, Spanish, French) use the `nova-2` model; the
  Hindi+English "Hinglish" option uses `nova-3` with `language=multi`
  (Deepgram's multilingual code-switching mode), since `nova-3`'s
  language set includes Hindi, whereas `nova-2`'s documented code-switch
  pairing is Spanish+English only. The language selector is locked once
  listening starts and only unlocks after Stop, since Deepgram doesn't
  support changing the language mid-stream on an open connection.

  > Earlier versions of this app used the browser's native
  > `SpeechRecognition` API directly. That was dropped because it's
  > **not actually cross-browser**: Brave disables it outright (it always
  > fails with a `network` error since Brave strips the Google API keys
  > Chrome ships with), and Firefox never implemented it at all. Moving
  > the transcription itself server-side via Deepgram fixes this — only
  > `MediaRecorder`, a universally-supported API, runs in the browser.
  >
  > The assignment note mentions Gemini Live as an example real-time ASR
  > service — Deepgram is used here instead (also a 3rd-party streaming
  > ASR API, per the assignment's "any 3rd-party API" allowance) because
  > it has a generous free tier and a simple WebSocket protocol. Swapping
  > to Gemini Live or any other streaming ASR provider only means
  > changing the Deepgram WebSocket URL/auth in the relay section of
  > `backend/server.js` — the browser-side code doesn't need to change.

  **Requires a Deepgram API key** (free tier): sign up at
  https://console.deepgram.com/signup, create a key under **API Keys**,
  and put it in `backend/.env` (see `backend/.env.example`):
  ```
  DEEPGRAM_API_KEY=your_key_here
  ```
  Without this, the server starts fine (the REST/CRUD API still works)
  but the `/stream` WebSocket will immediately reply with an error.

- **Text-to-Speech:** Server-side via **Deepgram** (`backend/server.js`'s
  `/api/tts` route), so playback doesn't depend on what voices happen to
  be installed on the user's OS/browser (the browser's native
  `SpeechSynthesisUtterance` API was tried first, but most systems have no
  Hindi voice installed at all, so Hindi playback silently failed). Mixed
  Hinglish text is split by script (Devanagari vs. Latin) on the frontend
  (`frontend/src/speak.js`) and each segment is sent to `/api/tts`
  separately, so Hindi and English portions each get the right voice.
  Deepgram's Aura/Aura-2 models cover en/es/fr/de/it/ja/nl on a standard
  account; Hindi is served via a Flux TTS model (`flux-ajay-hi`) — Flux
  models are callable directly even though they don't appear in Deepgram's
  `/v1/models` listing. If the server call ever fails, the frontend falls
  back to the browser's built-in voice for that segment and surfaces a
  status message rather than failing silently.

  This uses the same `DEEPGRAM_API_KEY` as the STT relay — no extra
  setup needed beyond what's already required above. (Deepgram's TTS is a
  3rd-party API, not an open-source model — the assignment lists
  open-source as *preferred* but allows any 3rd-party API. An actual
  open-source option like Coqui TTS or Piper could be swapped in instead
  by changing just this one route.)

## Features implemented

- Real-time, continuous speech transcription with interim (in-progress)
  and final text shown live.
- Language selector (English, Hindi, English-India/Hinglish, Spanish, French).
- Text-to-speech playback of transcribed text.
- Save transcription to the database.
- Dashboard showing transcription history, with per-entry:
  - **Create** (Save button)
  - **Read** (history list, auto-loaded)
  - **Update** (edit text inline, click Update)
  - **Delete** (click Delete)
  - **Speak** (replay via TTS)

## Project structure

```
assignment1_realtime_transcription/
├── backend/
│   ├── server.js        # Express REST CRUD API + WebSocket relay to Deepgram
│   ├── db.js             # PostgreSQL pool/schema
│   ├── .env.example      # DEEPGRAM_API_KEY template
│   └── package.json
├── frontend/              # React (JS) source — Vite project
│   ├── src/
│   │   ├── App.jsx                # top-level layout/state wiring
│   │   ├── components/            # Header, RecorderPanel, TapeLog, LogEntry
│   │   ├── useSpeechStream.js     # MediaRecorder + WebSocket streaming hook
│   │   ├── api.js                 # CRUD fetch calls
│   │   ├── speak.js               # SpeechSynthesis helper
│   │   ├── constants.js
│   │   └── index.css              # the "hardware recorder deck" styling
│   └── vite.config.js             # builds straight into ../public
├── public/                # Generated by `npm run build` in frontend/ —
│                           # Express serves this directory as-is.
└── README.md
```

## Running it

Build the frontend once (or after any UI change):

```bash
cd frontend
npm install
npm run build        # outputs static assets into ../public
```

Start a local PostgreSQL instance (skip if you already have one and set
`DATABASE_URL` in `.env` instead):

```bash
docker run -d --name realtime-transcription-pg \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=transcriptions \
  -p 5432:5432 postgres:16
```

Then run the backend, which serves `public/` and the API/WebSocket:

```bash
cd backend
npm install
cp .env.example .env   # then edit .env and paste your Deepgram API key
npm start
```

Then open **http://localhost:4000** in Chrome, Edge, Brave, or Firefox
and allow microphone access.

For frontend development with hot reload instead, run `npm run dev`
inside `frontend/` (proxies `/api` and `/stream` to the backend on port
4000, configured in `frontend/vite.config.js`) alongside `npm start` in
`backend/`.

## API endpoints

| Method | Endpoint                    | Purpose              |
|--------|------------------------------|-----------------------|
| GET    | `/api/transcriptions`        | List all (history)   |
| GET    | `/api/transcriptions/:id`    | Get one              |
| POST   | `/api/transcriptions`        | Create               |
| PUT    | `/api/transcriptions/:id`    | Update               |
| DELETE | `/api/transcriptions/:id`    | Delete               |

## Known limitations (partial-implementation notes, per assignment allowance)

- Deepgram (not Gemini Live) is used for ASR, for the reasons above — a
  Deepgram API key is required to actually transcribe (see above).
- Hindi/English code-switching ("Hinglish") uses Deepgram's `multi`
  language mode; accuracy for code-switched speech can vary by provider.
- Safari's `MediaRecorder` support is limited (no Opus/WebM), so this app
  is tested against Chrome, Edge, Brave and Firefox.
- No user authentication — single shared transcription history.
- No audio file persisted, only the transcribed text.
