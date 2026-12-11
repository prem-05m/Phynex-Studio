"""
In-memory render job registry.
"""

from __future__ import annotations
import threading
import time
from dataclasses import dataclass, field
from typing import Optional

from app.services.video_renderer import RenderJob


_jobs: dict[str, RenderJob] = {}
_lock = threading.Lock()


def register_job(job: RenderJob) -> None:
    with _lock:
        _jobs[job.job_id] = job


def get_job(job_id: str) -> Optional[RenderJob]:
    with _lock:
        return _jobs.get(job_id)


def get_job_for_project(project_id: str) -> Optional[RenderJob]:
    with _lock:
        return _jobs.get(project_id)
