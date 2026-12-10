import { useCallback, useRef, useState } from 'react'
import { DEEPGRAM_LANG_MAP, pickSupportedMimeType } from './constants'

// The browser only captures raw microphone audio with MediaRecorder, which
// is supported consistently in Chrome, Edge, Brave and Firefox (unlike the
// native SpeechRecognition API, which Brave disables and Firefox never
// implemented). Audio chunks are streamed over a WebSocket to our own
// backend, which relays them to Deepgram's real-time transcription API and
// streams the resulting transcript text back here.
export function useSpeechStream() {
  const [isListening, setIsListening] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [finalText, setFinalText] = useState('')
  const [status, setStatus] = useState({ message: '', ok: true })
  const [ledState, setLedState] = useState({ state: 'idle', label: 'IDLE' })

  const mediaStreamRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const socketRef = useRef(null)
  const listeningRef = useRef(false)

  const resetControls = useCallback(() => {
    listeningRef.current = false
    setIsListening(false)
    setInterimText('')
  }, [])

  const stopStreaming = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
    }
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.close()
    }
    resetControls()
    setStatus({ message: 'Stopped.', ok: true })
    setLedState({ state: 'idle', label: 'IDLE' })
  }, [resetControls])

  const startStreaming = useCallback(async (language) => {
    if (listeningRef.current) return // guard against double-click races

    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setStatus({ message: 'Microphone recording is not supported in this browser.', ok: false })
      setLedState({ state: 'error', label: 'NO MIC' })
      return
    }

    const mimeType = pickSupportedMimeType()
    if (mimeType === null) {
      setStatus({ message: 'MediaRecorder is not available in this browser.', ok: false })
      setLedState({ state: 'error', label: 'NO MIC' })
      return
    }

    try {
      mediaStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      setStatus({ message: `Mic permission denied: ${err.message}`, ok: false })
      setLedState({ state: 'error', label: 'DENIED' })
      return
    }

    const dgLanguage = DEEPGRAM_LANG_MAP[language] || 'en'
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
    const socket = new WebSocket(`${protocol}://${location.host}/stream?language=${dgLanguage}`)
    socketRef.current = socket

    socket.onopen = () => {
      const mediaRecorder = new MediaRecorder(mediaStreamRef.current, mimeType ? { mimeType } : undefined)
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0 && socket.readyState === WebSocket.OPEN) {
          socket.send(e.data)
        }
      }
      mediaRecorder.start(250) // flush a chunk every 250ms for low latency
      mediaRecorderRef.current = mediaRecorder
      listeningRef.current = true
      setIsListening(true)
      setStatus({ message: 'Listening...', ok: true })
      setLedState({ state: 'listening', label: 'REC' })
    }

    socket.onmessage = (event) => {
      let msg
      try {
        msg = JSON.parse(event.data)
      } catch {
        return
      }
      if (msg.error) {
        setStatus({ message: msg.error, ok: false })
        setLedState({ state: 'error', label: 'ERROR' })
        return
      }
      const alt = msg.channel && msg.channel.alternatives && msg.channel.alternatives[0]
      if (!alt) return
      if (msg.is_final) {
        if (alt.transcript) {
          setFinalText((prev) => (prev + ' ' + alt.transcript).trim() + ' ')
        }
        setInterimText('')
      } else {
        setInterimText(alt.transcript)
      }
    }

    socket.onerror = () => {
      setStatus({ message: 'Connection error talking to transcription server.', ok: false })
      setLedState({ state: 'error', label: 'ERROR' })
      stopStreaming()
    }

    socket.onclose = () => {
      if (listeningRef.current) {
        setStatus({ message: 'Transcription connection closed.', ok: false })
        setLedState({ state: 'idle', label: 'IDLE' })
        resetControls()
      }
    }
  }, [resetControls, stopStreaming])

  const clear = useCallback(() => {
    setFinalText('')
    setInterimText('')
    setStatus({ message: '', ok: true })
  }, [])

  return {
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
  }
}
