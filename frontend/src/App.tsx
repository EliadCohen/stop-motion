import { useEffect, useRef, useState } from 'react'
import { Frame, api } from './api/client'
import CanvasPreview from './components/CanvasPreview'
import ExportPanel from './components/ExportPanel'
import FileUploader from './components/FileUploader'
import FrameList from './components/FrameList'

const SESSION_KEY = 'stop-motion-session-id'

export default function App() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [frames, setFrames] = useState<Frame[]>([])
  const [fps, setFps] = useState(12)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Init session on mount
  useEffect(() => {
    async function init() {
      const stored = localStorage.getItem(SESSION_KEY)
      if (stored) {
        try {
          const session = await api.getSession(stored)
          setSessionId(session.id)
          setFrames(session.frames)
          return
        } catch {
          // Session expired or not found — create new
        }
      }
      const session = await api.createSession()
      localStorage.setItem(SESSION_KEY, session.id)
      setSessionId(session.id)
      setFrames([])
    }
    init()
  }, [])

  // Debounced sync of frame order/exclusions to backend
  function scheduleSync(sid: string, nextFrames: Frame[]) {
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(() => {
      api.updateOrder(sid, nextFrames).catch(console.error)
    }, 500)
  }

  async function handleFiles(files: File[]) {
    if (!sessionId) return
    const added = await api.uploadFiles(sessionId, files)
    setFrames(prev => {
      const next = [...prev, ...added]
      scheduleSync(sessionId, next)
      return next
    })
  }

  function handleFramesChange(next: Frame[]) {
    if (!sessionId) return
    setFrames(next)
    scheduleSync(sessionId, next)
  }

  async function handleDelete(frameId: string) {
    if (!sessionId) return
    await api.deleteFile(sessionId, frameId)
    setFrames(prev => {
      const next = prev.filter(f => f.id !== frameId)
      scheduleSync(sessionId, next)
      return next
    })
  }

  async function newSession() {
    if (!confirm('Start a new session? This will clear your current frames.')) return
    const session = await api.createSession()
    localStorage.setItem(SESSION_KEY, session.id)
    setSessionId(session.id)
    setFrames([])
  }

  const activeCount = frames.filter(f => !f.excluded).length

  return (
    <>
      <header className="header">
        <h1>Stop Motion Studio</h1>
        {sessionId && (
          <span className="session-id">{sessionId.slice(0, 8)}…</span>
        )}
        <button className="btn-ghost new-session-btn" onClick={newSession}>
          New session
        </button>
      </header>

      <main className="main">
        <div className="left-panel">
          <FileUploader onFiles={handleFiles} disabled={!sessionId} />
          {sessionId && (
            <FrameList
              frames={frames}
              sessionId={sessionId}
              onChange={handleFramesChange}
              onDelete={handleDelete}
            />
          )}
        </div>

        <div className="right-panel">
          {sessionId && (
            <>
              <CanvasPreview
                frames={frames}
                sessionId={sessionId}
                fps={fps}
                onFpsChange={setFps}
              />
              <ExportPanel
                sessionId={sessionId}
                fps={fps}
                activeFrameCount={activeCount}
              />
            </>
          )}
        </div>
      </main>
    </>
  )
}
