import { useEffect, useRef, useState } from 'react'
import { Frame, api } from '../api/client'

interface Props {
  frames: Frame[]
  sessionId: string
  fps: number
  onFpsChange: (fps: number) => void
}

export default function CanvasPreview({ frames, sessionId, fps, onFpsChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imagesRef = useRef<HTMLImageElement[]>([])
  const frameIndexRef = useRef(0)
  const lastDrawRef = useRef(0)
  const rafRef = useRef(0)
  const [playing, setPlaying] = useState(true)
  const [loadedCount, setLoadedCount] = useState(0)

  const activeFrames = frames.filter(f => !f.excluded)

  // Reload images when the active frame list changes
  useEffect(() => {
    imagesRef.current = []
    frameIndexRef.current = 0
    setLoadedCount(0)

    if (!activeFrames.length) return

    let loaded = 0
    const imgs = activeFrames.map(frame => {
      const img = new Image()
      img.src = api.frameUrl(sessionId, frame.id)
      img.onload = () => {
        loaded++
        setLoadedCount(loaded)
      }
      return img
    })
    imagesRef.current = imgs
  }, [activeFrames.map(f => f.id).join(','), sessionId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Animation loop
  useEffect(() => {
    if (!canvasRef.current || !activeFrames.length) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')!
    const interval = 1000 / Math.max(fps, 1)

    function draw(ts: number) {
      if (!playing) {
        rafRef.current = requestAnimationFrame(draw)
        return
      }

      const imgs = imagesRef.current
      if (!imgs.length) {
        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (ts - lastDrawRef.current >= interval) {
        const img = imgs[frameIndexRef.current % imgs.length]
        if (img?.complete && img.naturalWidth > 0) {
          canvas.width = img.naturalWidth
          canvas.height = img.naturalHeight
          ctx.drawImage(img, 0, 0)
          frameIndexRef.current = (frameIndexRef.current + 1) % imgs.length
        }
        lastDrawRef.current = ts
      }

      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [activeFrames.length, fps, playing])

  const totalActive = activeFrames.length
  const isLoading = loadedCount < totalActive && totalActive > 0

  return (
    <div className="preview-panel">
      <div className="preview-header">
        <button className="btn-ghost" onClick={() => setPlaying(p => !p)}>
          {playing ? '⏸' : '▶'}
        </button>
        <div className="fps-control">
          <label>FPS</label>
          <input
            type="range"
            min={1}
            max={60}
            value={fps}
            onChange={e => onFpsChange(Number(e.target.value))}
          />
          <span className="fps-value">{fps}</span>
        </div>
        <span>
          {isLoading
            ? `Loading ${loadedCount}/${totalActive}…`
            : totalActive > 0
              ? `${totalActive} frame${totalActive !== 1 ? 's' : ''}`
              : ''}
        </span>
      </div>
      <div className="preview-canvas-wrap">
        {totalActive === 0 ? (
          <div className="preview-empty">No active frames to preview</div>
        ) : (
          <canvas ref={canvasRef} className="preview-canvas" />
        )}
      </div>
    </div>
  )
}
