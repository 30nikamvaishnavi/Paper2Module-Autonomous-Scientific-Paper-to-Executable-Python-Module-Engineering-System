from __future__ import annotations

import os
from pydantic import BaseModel


class Settings(BaseModel):
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-4-hydrogen")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./data/paper2module.db")
    max_upload_bytes: int = int(os.getenv("MAX_UPLOAD_MB", "25")) * 1024 * 1024
    sandbox_timeout_sec: int = int(os.getenv("SANDBOX_TIMEOUT_SEC", "15"))
    sandbox_memory_limit: str = os.getenv("SANDBOX_MEMORY_LIMIT", "256m")
    sandbox_cpu_quota: int = int(os.getenv("SANDBOX_CPU_QUOTA", "50000"))
    sandbox_image: str = os.getenv("SANDBOX_IMAGE", "python:3.11-slim")
    max_workflow_retries: int = int(os.getenv("MAX_WORKFLOW_RETRIES", "2"))


settings = Settings()
