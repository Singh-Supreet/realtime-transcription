import LogEntry from './LogEntry'

export default function TapeLog({ rows, onRefresh, onSpeak, onUpdate, onDelete }) {
  return (
    <section className="unit" aria-label="Transcript log">
      <div className="unit-row log-header">
        <h2>Tape log</h2>
        <button className="btn btn-ghost btn-small" onClick={onRefresh}>
          Refresh
        </button>
      </div>
      <div className="log-list">
        {rows.length === 0 ? (
          <p className="empty-state">Nothing logged yet. Record a line and save it to start the log.</p>
        ) : (
          rows.map((row) => (
            <LogEntry key={row.id} row={row} onSpeak={onSpeak} onUpdate={onUpdate} onDelete={onDelete} />
          ))
        )}
      </div>
    </section>
  )
}
