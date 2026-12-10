import { LANGUAGES } from '../constants'

export default function RecorderPanel({
  language,
  onLanguageChange,
  isListening,
  onStart,
  onStop,
  onClear,
  interimText,
  finalText,
  onFinalTextChange,
  onPlayback,
  onSave,
  status,
}) {
  return (
    <section className="unit" aria-label="Recorder">
      <div className="unit-row controls">
        <label className="field">
          <span className="field-label">Input language</span>
          <select
            value={language}
            disabled={isListening}
            onChange={(e) => onLanguageChange(e.target.value)}
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <div className="transport">
          <button className="btn btn-rec" onClick={onStart} disabled={isListening}>
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <circle cx="8" cy="8" r="6" fill="currentColor" />
            </svg>
            Record
          </button>
          <button className="btn btn-stop" onClick={onStop} disabled={!isListening}>
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <rect x="3" y="3" width="10" height="10" fill="currentColor" />
            </svg>
            Stop
          </button>
          <button className="btn btn-ghost" onClick={onClear}>
            Clear
          </button>
        </div>
      </div>

      <div className="screen">
        <div className="interim">{interimText}</div>
        <textarea
          value={finalText}
          onChange={(e) => onFinalTextChange(e.target.value)}
          placeholder="Transcript will print here once you hit Record…"
        />
      </div>

      <div className="unit-row actions">
        <button className="btn btn-ghost" onClick={onPlayback}>
          Play back
        </button>
        <button className="btn btn-primary" onClick={onSave}>
          Log transcript
        </button>
        <span className="status" style={{ color: status.ok ? '#5c7a3f' : '#b3351f' }}>
          {status.message}
        </span>
      </div>
    </section>
  )
}
