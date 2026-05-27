# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Backend (Python / FastAPI)
```bash
# Install dependencies
cd backend && pip install -r requirements.txt

# Run dev server with hot reload (from repo root)
cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Lint / type-check
cd backend && python -m mypy app/
```

### Frontend (React / Vite)
```bash
# Install dependencies
cd frontend && npm install

# Dev server with hot reload (proxies /api/ → localhost:8000)
cd frontend && npm run dev

# Production build
cd frontend && npm run build

# Type-check without building
cd frontend && npx tsc --noEmit
```

### Full stack (podman-compose)
```bash
# Build and run both containers
podman-compose up --build

# Rebuild a single service
podman-compose up --build backend

# Tail logs
podman-compose logs -f
```

### Quadlets (production)
```bash
# Build images first
podman build -t localhost/stop-motion-backend:latest ./backend
podman build -t localhost/stop-motion-frontend:latest ./frontend

# Install quadlet files (user-level)
cp quadlets/* ~/.config/containers/systemd/
systemctl --user daemon-reload

# Start / stop
systemctl --user start stop-motion-frontend.service
systemctl --user stop stop-motion-frontend.service

# Logs
journalctl --user -u stop-motion-backend.service -f
```

## Architecture

### Two-container design
- **`backend/`** — Python FastAPI app on port 8000. Handles file uploads, session state, and FFMPEG jobs.
- **`frontend/`** — React SPA, built to static files and served by nginx on port 8080. nginx proxies `/api/` to the backend so the browser never talks directly to port 8000.

### Session model
Each browser session gets a UUID (`localStorage` key `stop-motion-session-id`). The backend stores all session data under `$DATA_DIR/<session-id>/`:
```
<session-id>/
  frames/         # uploaded image files, named <uuid>.<ext>
  exports/        # ffmpeg output files
  session.json    # ordered frame list with exclusion flags
```
Sessions auto-delete after `SESSION_TTL_HOURS` (default 24h). Set to `0` to delete everything on the next cleanup cycle (useful for testing).

### FFMPEG export flow
1. `POST /api/sessions/{id}/export` creates an in-memory `ExportJob` and fires `asyncio.create_task`.
2. `ffmpeg.py` builds a temp concat-demuxer file, then shells out to `ffmpeg`. GIF exports use a two-pass palettegen+paletteuse pipeline.
3. Progress is streamed to the browser via SSE (`GET …/progress`). The browser's `EventSource` reads `frame=N` output parsed from ffmpeg stderr.
4. When done, the browser is redirected to `…/download` which streams the file.

Quality is expressed as 1–100 (100 = best). The backend maps this to CRF 18–35 for video formats and 64–256 palette colors for GIF.

### Frontend state flow
- `App.tsx` owns the `frames` array and the session ID.
- Frame reorder and exclude-toggle changes are debounced 500 ms then synced to the backend via `PUT /api/sessions/{id}/order`.
- `CanvasPreview` preloads frames as `Image` objects and animates them with `requestAnimationFrame`. It only re-fetches when the set of active frame IDs changes.
- `ExportPanel` tracks its own `fps` and `quality` separately from the preview FPS.

### nginx proxy
`nginx.conf` distinguishes the SSE progress endpoint (buffering disabled) from regular API calls. The backend container is reachable at hostname `backend` because both containers share the `stop-motion` Podman network and the backend's `ContainerName=backend`.
