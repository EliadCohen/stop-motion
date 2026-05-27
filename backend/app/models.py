from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel


class Frame(BaseModel):
    id: str
    filename: str
    excluded: bool = False


class Session(BaseModel):
    id: str
    created_at: datetime
    frames: List[Frame] = []


class OrderUpdate(BaseModel):
    frames: List[Frame]


class ExportRequest(BaseModel):
    format: str = "mp4"
    fps: int = 12
    # Unified 1-100 quality (100=best). Backend maps to CRF for video, colors for GIF.
    quality: int = 75
    codec: Optional[str] = None


class ExportJob(BaseModel):
    id: str
    session_id: str
    status: str  # pending | running | done | error
    format: str
    output_path: Optional[str] = None
    error: Optional[str] = None
    total_frames: int = 0
    current_frame: int = 0
