export const LANGUAGES = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { value: 'en-IN', label: 'English (India) — handles Hinglish well' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'fr-FR', label: 'French' },
]

export const DEEPGRAM_LANG_MAP = {
  'en-US': 'en',
  'en-IN': 'multi', // attempts Hindi/English code-switching
  'hi-IN': 'hi',
  'es-ES': 'es',
  'fr-FR': 'fr',
}

export const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
]

export function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined') return null
  return PREFERRED_MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || ''
}
