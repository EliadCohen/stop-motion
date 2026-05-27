import asyncio
import json
import os
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from .models import Frame, Session

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data/sessions"))
SESSION_TTL_HOURS = int(os.environ.get("SESSION_TTL_HOURS", "24"))
_CLEANUP_INTERVAL = 30 * 60  # seconds


def session_path(session_id: str) -> Path:
    return DATA_DIR / session_id


def frames_path(session_id: str) -> Path:
    return session_path(session_id) / "frames"


def exports_path(session_id: str) -> Path:
    return session_path(session_id) / "exports"


def _json_path(session_id: str) -> Path:
    return session_path(session_id) / "session.json"


def load_session(session_id: str) -> Optional[Session]:
    p = _json_path(session_id)
    if not p.exists():
        return None
    with open(p) as f:
        return Session(**json.load(f))


def save_session(session: Session) -> None:
    with open(_json_path(session.id), "w") as f:
        json.dump(session.model_dump(mode="json"), f, default=str)


def create_session() -> Session:
    session_id = str(uuid.uuid4())
    frames_path(session_id).mkdir(parents=True, exist_ok=True)
    exports_path(session_id).mkdir(parents=True, exist_ok=True)
    session = Session(id=session_id, created_at=datetime.now(timezone.utc))
    save_session(session)
    return session


def delete_session(session_id: str) -> None:
    p = session_path(session_id)
    if p.exists():
        shutil.rmtree(p)


def _run_cleanup() -> None:
    if not DATA_DIR.exists():
        return
    cutoff = datetime.now(timezone.utc).timestamp() - SESSION_TTL_HOURS * 3600
    for entry in DATA_DIR.iterdir():
        if not entry.is_dir():
            continue
        json_p = entry / "session.json"
        if not json_p.exists():
            continue
        try:
            with open(json_p) as f:
                data = json.load(f)
            created = datetime.fromisoformat(data["created_at"]).timestamp()
            if created < cutoff:
                shutil.rmtree(entry)
        except Exception:
            pass


async def cleanup_loop() -> None:
    while True:
        await asyncio.sleep(_CLEANUP_INTERVAL)
        _run_cleanup()
