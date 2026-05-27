export interface Frame {
  id: string
  filename: string
  excluded: boolean
}

export interface Session {
  id: string
  created_at: string
  frames: Frame[]
}

export interface ExportRequest {
  format: string
  fps: number
  quality: number
  codec?: string
}

export interface ExportProgress {
  status: 'pending' | 'running' | 'done' | 'error'
  frame: number
  total: number
  pct: number
  error?: string
}

const BASE = '/api'

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init)
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`${res.status}: ${text}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  createSession: () =>
    req<Session>('/sessions', { method: 'POST' }),

  getSession: (id: string) =>
    req<Session>(`/sessions/${id}`),

  deleteSession: (id: string) =>
    req<unknown>(`/sessions/${id}`, { method: 'DELETE' }),

  uploadFiles: (sessionId: string, files: File[]) => {
    const form = new FormData()
    for (const f of files) form.append('files', f)
    return req<Frame[]>(`/sessions/${sessionId}/files`, { method: 'POST', body: form })
  },

  deleteFile: (sessionId: string, frameId: string) =>
    req<unknown>(`/sessions/${sessionId}/files/${frameId}`, { method: 'DELETE' }),

  updateOrder: (sessionId: string, frames: Frame[]) =>
    req<Session>(`/sessions/${sessionId}/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ frames }),
    }),

  frameUrl: (sessionId: string, frameId: string) =>
    `${BASE}/sessions/${sessionId}/frames/${frameId}`,

  startExport: (sessionId: string, request: ExportRequest) =>
    req<{ job_id: string }>(`/sessions/${sessionId}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    }),

  progressUrl: (sessionId: string, jobId: string) =>
    `${BASE}/sessions/${sessionId}/export/${jobId}/progress`,

  downloadUrl: (sessionId: string, jobId: string) =>
    `${BASE}/sessions/${sessionId}/export/${jobId}/download`,
}
