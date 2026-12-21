import { prepareOffline } from './workspace/Offline'
import { useEffect, useState } from 'react'
import { Notebook, message } from './core/store'
import Workspace from './workspace/Workspace'
import { Mark } from './ui'
import { desktop } from './core/disk'

export default function App() {
  const [book, setBook] = useState<Notebook>()
  const [error, setError] = useState('')
  useEffect(() => {
    document.title = 'Mininote'
    void prepareOffline()
    void Notebook.open()
      .then(setBook)
      .catch((e) => setError(message(e)))
    if (!desktop && 'storage' in navigator) void navigator.storage.persist?.().catch(() => {})
  }, [])
  if (error)
    return (
      <main className="boot">
        <Mark size={44} />
        <h1>Unable to open the vault</h1>
        <p>{error}</p>
        <button className="button" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    )
  if (!book)
    return (
      <div className="boot">
        <Mark size={44} />
      </div>
    )
  return <Workspace book={book} />
}
