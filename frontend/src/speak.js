export function speak(text, lang) {
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang || 'en-US'
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
}
