from __future__ import annotations

from fastapi import FastAPI
from app.api.routes import router as api_v1_router

app = FastAPI(
    title="Paper2Module API",
    version="1.0.0",
    description="Autonomous Research Paper-to-Executable Python Module Engineering Platform",
)

app.include_router(api_v1_router)
