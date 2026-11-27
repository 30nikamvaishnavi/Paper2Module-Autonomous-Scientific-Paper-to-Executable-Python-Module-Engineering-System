# Code Execution Security

Generated code is untrusted model output and **never** runs inside the Express, FastAPI, or Streamlit process.

## Controls Enforced

1. **Level 1 AST & Secret Scan**: Parses every `.py` file with Python `ast.parse` and blocks dangerous imports (`subprocess`, `socket`, `urllib`, `http`, `ctypes`, `pty`, `requests`) and calls (`eval`, `exec`, `__import__`, `compile`, `.system()`).
2. **Process Isolation**:
   - Local Node runtime sandbox: `python3 -I` (isolated mode, no user site-packages), scrubbed environment (no `GEMINI_API_KEY` or server secrets), `RLIMIT_AS` memory cap (256 MB), `RLIMIT_CPU` cap, wall-clock timeout, stdout/stderr buffer cap, and immediate temporary workspace cleanup.
   - Docker Compose runtime: `--network=none`, `--read-only`, `--user 65534:65534`, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`.
3. **Path Confinement**: All upload and generated module file writes normalize via `path.resolve` and assert strict directory containment.
