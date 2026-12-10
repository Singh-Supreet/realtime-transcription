// Devanagari script range covers Hindi (and a few other Indic languages).
// Mixed "Hinglish" transcripts contain both Devanagari and Latin-script
// runs, and a single browser voice/lang can't read both correctly — an
// en-IN voice will skip or mangle Devanagari text. So instead of tagging
// the whole utterance with one language, split it into script-homogeneous
// chunks and tag each chunk with the language its script actually is.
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
    if (chunk) segments.push({ text: chunk, lang: 'hi-IN' })
    lastIndex = DEVANAGARI_RUN.lastIndex
  }
  if (lastIndex < text.length) {
    const chunk = text.slice(lastIndex).trim()
    if (chunk) segments.push({ text: chunk, lang: fallbackLang })
  }
  return segments
}

let voicesPromise = null
function getVoices() {
  if (voicesPromise) return voicesPromise
  voicesPromise = new Promise((resolve) => {
    const existing = window.speechSynthesis.getVoices()
    if (existing.length) {
      resolve(existing)
      return
    }
    // Voice lists load asynchronously in Chrome/Edge — getVoices() can
    // return [] on first call even though voices exist. Some browsers
    // never fire voiceschanged at all, so fall back after a short wait
    // instead of hanging forever.
    const timer = setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000)
    window.speechSynthesis.onvoiceschanged = () => {
      clearTimeout(timer)
      resolve(window.speechSynthesis.getVoices())
    }
  })
  return voicesPromise
}

function pickVoice(voices, lang) {
  const prefix = lang.split('-')[0]
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  )
}

export async function speak(text, lang) {
  window.speechSynthesis.cancel()
  const fallbackLang = lang || 'en-US'
  const segments = splitByScript(text, fallbackLang)
  const voices = await getVoices()

  segments.forEach(({ text: chunk, lang: chunkLang }) => {
    const utterance = new SpeechSynthesisUtterance(chunk)
    utterance.lang = chunkLang
    const voice = pickVoice(voices, chunkLang)
    if (voice) utterance.voice = voice
    window.speechSynthesis.speak(utterance)
  })
}
