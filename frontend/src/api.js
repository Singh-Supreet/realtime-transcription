const API_BASE = '/api/transcriptions'

export async function listTranscriptions() {
  const res = await fetch(API_BASE)
  if (!res.ok) throw new Error('failed to load history')
  return res.json()
}

export async function createTranscription(text, language) {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  })
  if (!res.ok) throw new Error('save failed')
  return res.json()
}

export async function updateTranscription(id, text) {
  const res = await fetch(`${API_BASE}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) throw new Error('update failed')
  return res.json()
}

export async function deleteTranscription(id) {
  const res = await fetch(`${API_BASE}/${id}`, { method: 'DELETE' })
  if (!res.ok && res.status !== 204) throw new Error('delete failed')
}

export async function synthesizeSpeech(text, lang) {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || 'text-to-speech request failed')
  }
  return res.blob()
}
