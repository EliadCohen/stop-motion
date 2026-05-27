import { useState } from 'react'
import { api, ExportProgress } from '../api/client'

interface Props {
  sessionId: string
  fps: number
  activeFrameCount: number
}

export default function ExportPanel({ sessionId, fps, activeFrameCount }: Props) {
  const [format, setFormat] = useState('mp4')
  const [exportFps, setExportFps] = useState(fps)
  const [quality, setQuality] = useState(75)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  async function startExport() {
    if (!activeFrameCount) return
    setExporting(true)
    setProgress({ status: 'pending', frame: 0, total: activeFrameCount, pct: 0 })
    setJobId(null)

    try {
      const { job_id } = await api.startExport(sessionId, { format, fps: exportFps, quality })
      setJobId(job_id)

      const source = new EventSource(api.progressUrl(sessionId, job_id))
      source.onmessage = e => {
        const data: ExportProgress = JSON.parse(e.data)
        setProgress(data)
        if (data.status === 'done' || data.status === 'error') {
          source.close()
          setExporting(false)
        }
      }
      source.onerror = () => {
        source.close()
        setExporting(false)
        setProgress(p => p ? { ...p, status: 'error', error: 'Connection lost' } : null)
      }
    } catch (e) {
      setExporting(false)
      setProgress({ status: 'error', frame: 0, total: 0, pct: 0, error: (e as Error).message })
    }
  }

  const isDone = progress?.status === 'done'
  const isError = progress?.status === 'error'

  return (
    <div className="export-panel">
      <h2>Export</h2>
      <div className="export-fields">
        <div className="field">
          <label>Format</label>
          <select value={format} onChange={e => setFormat(e.target.value)} disabled={exporting}>
            <option value="mp4">MP4 (H.264)</option>
            <option value="gif">GIF</option>
            <option value="webm">WebM (VP9)</option>
            <option value="mov">MOV (ProRes)</option>
          </select>
        </div>
        <div className="field">
          <label>FPS</label>
          <input
            type="number"
            min={1}
            max={120}
            value={exportFps}
            onChange={e => setExportFps(Number(e.target.value))}
            disabled={exporting}
          />
        </div>
        <div className="field">
          <label>Quality</label>
          <div className="quality-row">
            <input
              type="range"
              min={1}
              max={100}
              value={quality}
              onChange={e => setQuality(Number(e.target.value))}
              disabled={exporting}
            />
            <span>{quality}</span>
          </div>
        </div>
      </div>

      <div className="export-actions">
        <button
          className="btn-primary"
          onClick={startExport}
          disabled={exporting || activeFrameCount === 0}
        >
          {exporting ? 'Exporting…' : 'Export'}
        </button>

        {progress && (
          <div className="progress-wrap">
            <div className="progress-bar-track">
              <div className="progress-bar-fill" style={{ width: `${progress.pct}%` }} />
            </div>
            <div className={`progress-label ${isDone ? 'done' : isError ? 'error' : ''}`}>
              {isDone
                ? 'Done'
                : isError
                  ? `Error: ${progress.error}`
                  : `${progress.frame} / ${progress.total} frames`}
            </div>
          </div>
        )}

        {isDone && jobId && (
          <a
            href={api.downloadUrl(sessionId, jobId)}
            download={`animation.${format}`}
            className="btn-secondary"
            style={{ textDecoration: 'none', display: 'inline-block' }}
          >
            Download
          </a>
        )}
      </div>
    </div>
  )
}
