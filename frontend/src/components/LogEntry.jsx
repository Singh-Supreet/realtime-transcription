import { useState } from 'react'

export default function LogEntry({ row, onSpeak, onUpdate, onDelete }) {
  const [text, setText] = useState(row.text)

  return (
    <div className="log-entry">
      <div className="meta">
        <span>
          <span className="idx">#{row.id}</span> {row.language} {row.created_at}
        </span>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <div className="item-actions">
        <button className="btn btn-ghost" onClick={() => onSpeak(text)}>
          Play
        </button>
        <button className="btn btn-ghost" onClick={() => onUpdate(row.id, text)}>
          Update
        </button>
        <button className="btn btn-rec" onClick={() => onDelete(row.id)}>
          Delete
        </button>
      </div>
    </div>
  )
}
