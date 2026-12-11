"""
Persistent Project Store
Stores projects in a JSON file so projects and their settings survive server restarts.
"""

from __future__ import annotations
import os
import json
import uuid
import time
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Optional

STORE_DIR = Path(os.environ.get("UPLOAD_DIR", "./uploads"))
STORE_FILE = STORE_DIR / "projects.json"


@dataclass
class Project:
    project_id: str
    status: str = "created"        # created | files_uploaded | ready | rendering | done | failed
    audio_path: Optional[Path] = None
    lrc_path: Optional[Path] = None
    audio_filename: Optional[str] = None
    lrc_filename: Optional[str] = None
    output_path: Optional[Path] = None
    audio_duration: float = 0.0
    render_job_id: Optional[str] = None
    style: Optional[dict] = None
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)

    def touch(self):
        self.updated_at = time.time()
        _save_projects()

    def to_dict(self) -> dict:
        return {
            "project_id": self.project_id,
            "status": self.status,
            "audio_path": str(self.audio_path) if self.audio_path else None,
            "lrc_path": str(self.lrc_path) if self.lrc_path else None,
            "audio_filename": self.audio_filename,
            "lrc_filename": self.lrc_filename,
            "output_path": str(self.output_path) if self.output_path else None,
            "audio_duration": self.audio_duration,
            "render_job_id": self.render_job_id,
            "style": self.style,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: dict) -> Project:
        return cls(
            project_id=data["project_id"],
            status=data.get("status", "created"),
            audio_path=Path(data["audio_path"]) if data.get("audio_path") else None,
            lrc_path=Path(data["lrc_path"]) if data.get("lrc_path") else None,
            audio_filename=data.get("audio_filename"),
            lrc_filename=data.get("lrc_filename"),
            output_path=Path(data["output_path"]) if data.get("output_path") else None,
            audio_duration=float(data.get("audio_duration", 0.0)),
            render_job_id=data.get("render_job_id"),
            style=data.get("style"),
            created_at=float(data.get("created_at", time.time())),
            updated_at=float(data.get("updated_at", time.time())),
        )


_projects: dict[str, Project] = {}


def _save_projects():
    """Write current projects dictionary to JSON store."""
    try:
        STORE_DIR.mkdir(parents=True, exist_ok=True)
        raw = {pid: p.to_dict() for pid, p in _projects.items()}
        STORE_FILE.write_text(json.dumps(raw, indent=2), encoding="utf-8")
    except Exception as e:
        print(f"Error saving projects store: {e}")


def _load_projects():
    """Load projects from JSON store if present."""
    global _projects
    if STORE_FILE.exists():
        try:
            raw = json.loads(STORE_FILE.read_text(encoding="utf-8"))
            for pid, data in raw.items():
                _projects[pid] = Project.from_dict(data)
        except Exception as e:
            print(f"Error loading projects store: {e}")


# Initialize store on module load
_load_projects()


def create_project(project_id: Optional[str] = None) -> Project:
    pid = project_id or str(uuid.uuid4())
    p = Project(project_id=pid)
    _projects[pid] = p
    _save_projects()
    return p


def get_project(project_id: str) -> Optional[Project]:
    return _projects.get(project_id)


def list_projects() -> list[Project]:
    return sorted(_projects.values(), key=lambda p: p.created_at, reverse=True)


def delete_project(project_id: str) -> bool:
    p = _projects.pop(project_id, None)
    if p:
        for path in [p.audio_path, p.lrc_path, p.output_path]:
            if path and path.exists():
                try:
                    path.unlink()
                except Exception:
                    pass
        _save_projects()
        return True
    return False
