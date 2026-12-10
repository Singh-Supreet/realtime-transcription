import { synthesizeSpeech } from './api'

// Devanagari script range covers Hindi (and a few other Indic languages).
// Mixed "Hinglish" transcripts contain both Devanagari and Latin-script
// runs, and a single voice/lang can't read both correctly. So instead of
// tagging the whole utterance with one language, split it into
// script-homogeneous chunks and tag each chunk with the language its
// script actually is.
const DEVANAGARI_RUN = /[ऀ-ॿ][ऀ-ॿ\s.,!?;:'"()-]*/g

function splitByScript(text, fallbackLang) {
  const segments = []
  let lastIndex = 0
  let match

  DEVANAGARI_RUN.lastIndex = 0
  while ((match = DEVANAGARI_RUN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const chunk = text.slice(lastIndex, match.index).trim()
      if (chunk) segments.push({ text: chunk, lang: fallbackLang })
    }
    const chunk = match[0].trim()
    if (chunk) segments.push({ text: chunk, lang: 'hi' })
    lastIndex = DEVANAGARI_RUN.lastIndex
  }
  if (lastIndex < text.length) {
    const chunk = text.slice(lastIndex).trim()
    if (chunk) segments.push({ text: chunk, lang: fallbackLang })
  }
  return segments
}

let voicesPromise = null
function getBrowserVoices() {
  if (voicesPromise) return voicesPromise
  voicesPromise = new Promise((resolve) => {
    const existing = window.speechSynthesis.getVoices()
    if (existing.length) {
      resolve(existing)
      return
    }
    const timer = setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000)
    window.speechSynthesis.onvoiceschanged = () => {
      clearTimeout(timer)
      resolve(window.speechSynthesis.getVoices())
    }
  })
  return voicesPromise
}

function pickBrowserVoice(voices, lang) {
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0])) ||
    null
  )
}

// Falls back to the browser's built-in SpeechSynthesis only if the server
// TTS call itself fails (e.g. network issue, no API key configured) —
// the browser voice may not exist for `lang` either, but it's a last resort.
async function speakWithBrowserVoice(text, lang) {
  const voices = await getBrowserVoices()
  const voice = pickBrowserVoice(voices, lang)
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = lang
    if (voice) utterance.voice = voice
    utterance.onend = resolve
    utterance.onerror = resolve
    window.speechSynthesis.speak(utterance)
  })
}

function playAudioBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.onended = () => {
      URL.revokeObjectURL(url)
      resolve()
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('audio playback failed'))
    }
    audio.play().catch(reject)
  })
}

// `onWarning(message)` is called at most once, if any segment had to fall
// back to a browser voice because the server TTS call failed for it.
export async function speak(text, lang, onWarning) {
  window.speechSynthesis.cancel()
  const fallbackLang = (lang || 'en-US').split('-')[0]
  const segments = splitByScript(text, fallbackLang)
  let fellBack = false

  for (const { text: chunk, lang: chunkLang } of segments) {
    try {
      const blob = await synthesizeSpeech(chunk, chunkLang)
      await playAudioBlob(blob)
    } catch (err) {
      console.error('Server TTS failed, falling back to browser voice:', err.message)
      fellBack = true
      await speakWithBrowserVoice(chunk, chunkLang)
    }
  }

  if (fellBack && onWarning) {
    onWarning('Server text-to-speech was unavailable for part of this — used your browser\'s voices instead.')
  }
}
