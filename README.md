# Stop Motion Studio

A self-hosted web application for assembling stop-motion animations from image sequences. Upload frames, verify and reorder them, exclude unwanted shots, preview the animation in the browser, then export via FFMPEG in your chosen format.

Designed to run as Podman quadlets in a homelab environment.

## Features

- **Drag-and-drop upload** — add individual files or an entire folder at once; frames are automatically sorted by filename
- **Frame management** — reorder frames by dragging, exclude individual shots without deleting them, remove frames entirely
- **Live canvas preview** — browser-side animation at an adjustable FPS; no server round-trip needed
- **Flexible export** — MP4 (H.264), GIF (two-pass palettegen), WebM (VP9), or MOV (ProRes) via FFMPEG, with configurable FPS and quality
- **Real-time progress** — export progress streamed to the browser via Server-Sent Events
- **Multi-session** — multiple users can work concurrently with no login required; each browser gets an isolated session
- **Automatic cleanup** — sessions and uploaded files are purged after a configurable TTL

## Architecture

```
┌─────────────────────────────────────────────┐
│  Browser                                    │
│  React SPA (canvas preview, dnd reorder)    │
└───────────┬─────────────────────────────────┘
            │ HTTP / SSE
┌───────────▼─────────────────────────────────┐
│  frontend container (nginx :80)             │
│  • serves compiled React SPA                │
│  • proxies /api/ → backend                  │
└───────────┬─────────────────────────────────┘
            │ internal network
┌───────────▼─────────────────────────────────┐
│  backend container (FastAPI :8000)          │
│  • session management                       │
│  • file storage                             │
│  • async FFMPEG jobs                        │
└───────────┬─────────────────────────────────┘
            │ volume mount
┌───────────▼─────────────────────────────────┐
│  /data/sessions/<uuid>/                     │
│    frames/   exports/   session.json        │
└─────────────────────────────────────────────┘
```

The two containers share a Podman network. nginx proxies `/api/` to the backend so the browser communicates with a single origin on port 80/8080. The backend exposes a REST API and an SSE endpoint for export progress.

## Quick start (podman-compose)

```bash
podman-compose up --build
```

The app is available at **http://localhost:8081**.

> Port 8081 is used by default in `compose.yaml` to avoid conflicts. Change the host port there if needed.

## Production deployment (Podman quadlets)

Quadlets are systemd unit files that manage containers as native services.

### 1. Build images

```bash
podman build -t localhost/stop-motion-backend:latest ./backend
podman build -t localhost/stop-motion-frontend:latest ./frontend
```

### 2. Install quadlet files

```bash
# User-level (rootless, recommended)
cp quadlets/* ~/.config/containers/systemd/

# Or system-level
sudo cp quadlets/* /etc/containers/systemd/
```

### 3. Enable and start

```bash
systemctl --user daemon-reload
systemctl --user enable --now stop-motion-frontend.service

# Verify
systemctl --user status stop-motion-backend.service
systemctl --user status stop-motion-frontend.service
```

The frontend will be available on port **8080** (change `PublishPort` in the `.container` file to suit your setup).

### 4. Logs

```bash
journalctl --user -u stop-motion-backend.service -f
journalctl --user -u stop-motion-frontend.service -f
```

## Configuration

All backend settings are environment variables. Set them in `compose.yaml` or in the quadlet `.container` file.

| Variable | Default | Description |
|---|---|---|
| `SESSION_TTL_HOURS` | `24` | Hours before an idle session and its files are deleted. Set to `0` to expire everything immediately (useful for testing). |
| `MAX_UPLOAD_MB` | `50` | Maximum size per uploaded file in MB. |
| `DATA_DIR` | `/data/sessions` | Root path for session storage. Mount a volume here for persistence. |
| `CORS_ORIGIN` | `*` | Restrict the CORS allowed origin to your frontend's URL in production, e.g. `http://homelab.local:8080`. |

## Export formats & quality

| Format | Codec | Quality mapping |
|---|---|---|
| MP4 | libx264 | Quality 1–100 → CRF 35–18 |
| WebM | libvpx-vp9 | Quality 1–100 → CRF 35–18 |
| MOV | prores_ks (profile 3) | Quality setting ignored |
| GIF | palettegen + paletteuse | Quality 1–100 → 64–256 palette colors |

Higher quality values always mean better output. GIF uses a two-pass FFMPEG pipeline for optimal colour accuracy.

## Development

### Backend

```bash
# Install dependencies
cd backend && pip install -r requirements.txt

# Run with hot reload (sessions stored in /tmp for dev)
DATA_DIR=/tmp/stop-motion-dev uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend && npm install

# Dev server — proxies /api/ to localhost:8000
npm run dev
```

The Vite dev server starts on **http://localhost:5173** and proxies all `/api/` requests to the backend running on port 8000.

### Type checking

```bash
cd frontend && npx tsc --noEmit
```

## License

GPL-3.0 — see [LICENSE](LICENSE).
