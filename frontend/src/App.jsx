import { useCallback, useEffect, useState } from 'react'
import Header from './components/Header'
import RecorderPanel from './components/RecorderPanel'
import TapeLog from './components/TapeLog'
import { useSpeechStream } from './useSpeechStream'
import { speak } from './speak'
import { listTranscriptions, createTranscription, updateTranscription, deleteTranscription } from './api'

export default function App() {
  const [language, setLanguage] = useState('en-IN')
  const [rows, setRows] = useState([])

  const {
    isListening,
    interimText,
    finalText,
    setFinalText,
    status,
    setStatus,
    ledState,
    startStreaming,
    stopStreaming,
    clear,
  } = useSpeechStream()

  const loadHistory = useCallback(async () => {
    try {
      const data = await listTranscriptions()
      setRows(data)
    } catch (err) {
      setStatus({ message: `Failed to load history: ${err.message}`, ok: false })
    }
  }, [setStatus])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const handlePlayback = () => {
    const text = finalText.trim()
    if (!text) {
      setStatus({ message: 'Nothing to speak.', ok: false })
      return
    }
    speak(text, language, (warning) => setStatus({ message: warning, ok: false }))
  }

  const handleSave = async () => {
    const text = finalText.trim()
    if (!text) {
      setStatus({ message: 'Nothing to save.', ok: false })
      return
    }
    try {
      await createTranscription(text, language)
      setStatus({ message: 'Logged.', ok: true })
      setFinalText('')
      loadHistory()
    } catch (err) {
      setStatus({ message: err.message, ok: false })
    }
  }

  const handleUpdate = async (id, text) => {
    try {
      await updateTranscription(id, text)
      setStatus({ message: `Updated #${id}.`, ok: true })
      loadHistory()
    } catch (err) {
      setStatus({ message: err.message, ok: false })
    }
  }

  const handleDelete = async (id) => {
    if (!confirm(`Delete transcription #${id}?`)) return
    try {
      await deleteTranscription(id)
      setStatus({ message: `Deleted #${id}.`, ok: true })
      loadHistory()
    } catch (err) {
      setStatus({ message: err.message, ok: false })
    }
  }

  return (
    <div className="deck">
      <Header ledState={ledState} />

      <RecorderPanel
        language={language}
        onLanguageChange={setLanguage}
        isListening={isListening}
        onStart={() => startStreaming(language)}
        onStop={stopStreaming}
        onClear={clear}
        interimText={interimText}
        finalText={finalText}
        onFinalTextChange={setFinalText}
        onPlayback={handlePlayback}
        onSave={handleSave}
        status={status}
      />

      <TapeLog
        rows={rows}
        onRefresh={loadHistory}
        onSpeak={(text) => speak(text, language, (warning) => setStatus({ message: warning, ok: false }))}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
      />
    </div>
  )
}
