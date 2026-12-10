require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---------- CRUD API for transcription history ----------

// CREATE
app.post('/api/transcriptions', (req, res) => {
  const { text, language } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }
  const stmt = db.prepare(
    'INSERT INTO transcriptions (text, language) VALUES (?, ?)'
  );
  const info = stmt.run(text.trim(), language || 'auto');
  const row = db
    .prepare('SELECT * FROM transcriptions WHERE id = ?')
    .get(info.lastInsertRowid);
  res.status(201).json(row);
});

// READ all (dashboard history)
app.get('/api/transcriptions', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM transcriptions ORDER BY created_at DESC')
    .all();
  res.json(rows);
});

// READ one
app.get('/api/transcriptions/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM transcriptions WHERE id = ?')
    .get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not found' });
  res.json(row);
});

// UPDATE
app.put('/api/transcriptions/:id', (req, res) => {
  const { text, language } = req.body;
  const existing = db
    .prepare('SELECT * FROM transcriptions WHERE id = ?')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'not found' });

  db.prepare(
    `UPDATE transcriptions
     SET text = ?, language = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    text !== undefined ? text : existing.text,
    language !== undefined ? language : existing.language,
    req.params.id
  );

  const updated = db
    .prepare('SELECT * FROM transcriptions WHERE id = ?')
    .get(req.params.id);
  res.json(updated);
});

// DELETE
app.delete('/api/transcriptions/:id', (req, res) => {
  const info = db
    .prepare('DELETE FROM transcriptions WHERE id = ?')
    .run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.status(204).end();
});

// Keep API errors as JSON (e.g. malformed request bodies) instead of
// Express's default HTML error page.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'invalid JSON body' });
  }
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
});

// ---------- Real-time speech-to-text relay (Deepgram) ----------
// Cross-browser: the browser only needs MediaRecorder/getUserMedia (works
// in Chrome, Edge, Brave and Firefox), not the inconsistent native
// SpeechRecognition API. Raw audio chunks are streamed here over a
// WebSocket, relayed to Deepgram's live transcription API, and the
// transcript events are streamed straight back to the same client.
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/stream' });

wss.on('connection', (clientWs, req) => {
  if (!DEEPGRAM_API_KEY) {
    clientWs.send(JSON.stringify({ error: 'DEEPGRAM_API_KEY not configured on server' }));
    clientWs.close();
    return;
  }

  const url = new URL(req.url, 'http://localhost');
  const language = url.searchParams.get('language') || 'multi';
  // nova-3 covers more languages (including Hindi) in its multilingual
  // code-switching mode than nova-2, whose documented `multi` pairing is
  // Spanish+English only. `endpointing=100` is Deepgram's recommended
  // setting for code-switched speech.
  const model = language === 'multi' ? 'nova-3' : 'nova-2';

  const deepgramUrl =
    `wss://api.deepgram.com/v1/listen?model=${model}&language=${encodeURIComponent(language)}` +
    `&interim_results=true&smart_format=true&punctuate=true&endpointing=100`;

  const deepgramWs = new WebSocket(deepgramUrl, {
    headers: { Authorization: `Token ${DEEPGRAM_API_KEY}` },
  });

  const pending = [];
  let deepgramReady = false;

  deepgramWs.on('open', () => {
    deepgramReady = true;
    while (pending.length) deepgramWs.send(pending.shift());
  });

  // A non-101 handshake response (bad model/language combo, auth
  // rejected, etc.) surfaces here, not via 'error' — without this handler
  // such failures fail silently and the client just hangs.
  deepgramWs.on('unexpected-response', (_req, res) => {
    let body = '';
    res.on('data', (c) => (body += c));
    res.on('end', () => {
      console.error(`Deepgram rejected connection: ${res.statusCode} ${body}`);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: `deepgram rejected connection: ${res.statusCode}` }));
        clientWs.close();
      }
    });
  });

  deepgramWs.on('message', (data) => {
    if (clientWs.readyState === WebSocket.OPEN) clientWs.send(data.toString());
  });

  deepgramWs.on('error', (err) => {
    console.error('Deepgram relay error:', err.message);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: `deepgram error: ${err.message}` }));
    }
  });

  deepgramWs.on('close', () => {
    if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
  });

  clientWs.on('message', (data) => {
    if (deepgramReady && deepgramWs.readyState === WebSocket.OPEN) {
      deepgramWs.send(data);
    } else {
      pending.push(data);
    }
  });

  clientWs.on('close', () => {
    if (deepgramWs.readyState === WebSocket.OPEN || deepgramWs.readyState === WebSocket.CONNECTING) {
      deepgramWs.close();
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  if (!DEEPGRAM_API_KEY) {
    console.warn('WARNING: DEEPGRAM_API_KEY is not set — real-time transcription will not work. See .env.example');
  }
});
