export default function Header({ ledState }) {
  return (
    <header className="plate-header">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true"></span>
        <div>
          <h1>Speech-to-Text Deck</h1>
          <p className="subtitle">Multilingual transcription · mixed Hindi/English handled live</p>
        </div>
      </div>
      <div className="led" data-state={ledState.state}>
        <span className="led-dot"></span>
        <span className="led-label">{ledState.label}</span>
      </div>
    </header>
  )
}
