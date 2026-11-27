from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Any, Dict

import docker

from app.core.config import settings


def execute_in_restricted_docker(package_dir: Path) -> Dict[str, Any]:
    """Run pytest inside an isolated, network-disabled, non-root Docker container."""
    execution_id = f"exec_{uuid.uuid4().hex[:10]}"
    client = docker.from_env()
    start = time.perf_counter()

    container = None
    try:
        container = client.containers.run(
            image=settings.sandbox_image,
            command=[
                "python",
                "-I",
                "-m",
                "pytest",
                "/workspace/tests",
                "-q",
                "--tb=short",
            ],
            detach=True,
            network_disabled=True,
            read_only=True,
            user="65534:65534",
            mem_limit=settings.sandbox_memory_limit,
            cpu_quota=settings.sandbox_cpu_quota,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges:true"],
            environment={
                "PYTHONPATH": "/workspace/src",
                "PYTHONDONTWRITEBYTECODE": "1",
                "HOME": "/tmp",
            },
            tmpfs={"/tmp": "rw,noexec,nosuid,size=64m"},
            volumes={str(package_dir.resolve()): {"bind": "/workspace", "mode": "ro"}},
        )
        result = container.wait(timeout=settings.sandbox_timeout_sec)
        logs = container.logs(stdout=True, stderr=True).decode("utf-8", errors="replace")[:65536]
        exit_code = int(result.get("StatusCode", 1))
        runtime_ms = int((time.perf_counter() - start) * 1000)

        return {
            "execution_id": execution_id,
            "status": "passed" if exit_code == 0 else "failed",
            "exit_code": exit_code,
            "runtime_ms": runtime_ms,
            "output": logs,
        }
    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except Exception:
                pass
