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
app.post('/api/transcriptions', async (req, res, next) => {
  try {
    const { text, language } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const { rows } = await db.pool.query(
      'INSERT INTO transcriptions (text, language) VALUES ($1, $2) RETURNING *',
      [text.trim(), language || 'auto']
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// READ all (dashboard history)
app.get('/api/transcriptions', async (req, res, next) => {
  try {
    const { rows } = await db.pool.query(
      'SELECT * FROM transcriptions ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// READ one
app.get('/api/transcriptions/:id', async (req, res, next) => {
  try {
    const { rows } = await db.pool.query(
      'SELECT * FROM transcriptions WHERE id = $1',
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// UPDATE
app.put('/api/transcriptions/:id', async (req, res, next) => {
  try {
    const { text, language } = req.body;
    const { rows: existingRows } = await db.pool.query(
      'SELECT * FROM transcriptions WHERE id = $1',
      [req.params.id]
    );
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'not found' });

    const { rows } = await db.pool.query(
      `UPDATE transcriptions
       SET text = $1, language = $2, updated_at = now()
       WHERE id = $3
       RETURNING *`,
      [
        text !== undefined ? text : existing.text,
        language !== undefined ? language : existing.language,
        req.params.id,
      ]
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE
app.delete('/api/transcriptions/:id', async (req, res, next) => {
  try {
    const { rowCount } = await db.pool.query(
      'DELETE FROM transcriptions WHERE id = $1',
      [req.params.id]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'not found' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ---------- Text-to-speech (Deepgram) ----------
// Browser-native SpeechSynthesis depends on whatever voices the user's OS
// happens to have installed, which varies per machine — most systems have
// no Hindi voice at all. Running TTS server-side via Deepgram means
// playback doesn't depend on the client's machine.
//
// Deepgram's `/v1/models` catalog only lists Aura/Aura-2 voices (covers
// de/en/es/fr/it/ja/nl on this account) — it does NOT list Flux TTS voices,
// even though Flux models are directly callable and do cover more
// languages, Hindi included. So: look the language up in the dynamic
// Aura/Aura-2 catalog first, and fall back to a known-working Flux model
// for languages (like Hindi) that only exist there.
const FLUX_FALLBACK_MODELS = {
  hi: 'flux-ajay-hi',
};

let ttsModelsPromise = null;
async function getTtsModels() {
  if (ttsModelsPromise) return ttsModelsPromise;
  ttsModelsPromise = fetch('https://api.deepgram.com/v1/models', {
    headers: { Authorization: `Token ${DEEPGRAM_API_KEY}` },
  })
    .then((r) => r.json())
    .then((data) => data.tts || []);
  return ttsModelsPromise;
}

async function pickTtsModel(lang) {
  const models = await getTtsModels();
  const match = models.find((m) => m.languages?.includes(lang));
  if (match) return { model: match.canonical_name, endpoint: 'v1' };
  if (FLUX_FALLBACK_MODELS[lang]) return { model: FLUX_FALLBACK_MODELS[lang], endpoint: 'v2' };
  throw new Error(`no TTS model available for language "${lang}" on this Deepgram account`);
}

app.post('/api/tts', async (req, res) => {
  if (!DEEPGRAM_API_KEY) {
    return res.status(500).json({ error: 'DEEPGRAM_API_KEY not configured on server' });
  }
  const { text, lang } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }
  try {
    const { model, endpoint } = await pickTtsModel(lang || 'en');
    const dgRes = await fetch(`https://api.deepgram.com/${endpoint}/speak?model=${encodeURIComponent(model)}`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${DEEPGRAM_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    });
    if (!dgRes.ok) {
      const body = await dgRes.text();
      console.error(`Deepgram TTS error ${dgRes.status}: ${body}`);
      return res.status(502).json({ error: `deepgram tts error: ${dgRes.status}` });
    }
    res.setHeader('Content-Type', dgRes.headers.get('content-type') || 'audio/mpeg');
    const buffer = Buffer.from(await dgRes.arrayBuffer());
    res.send(buffer);
  } catch (err) {
    console.error('TTS error:', err.message);
    res.status(400).json({ error: err.message });
  }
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

db.ensureSchema()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      if (!DEEPGRAM_API_KEY) {
        console.warn('WARNING: DEEPGRAM_API_KEY is not set — real-time transcription will not work. See .env.example');
      }
    });
  })
  .catch((err) => {
    console.error('Failed to connect to the database:', err.message);
    process.exit(1);
  });
