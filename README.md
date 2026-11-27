# Paper2Module — Autonomous Research Paper-to-Executable Python Module Engineering Platform

Paper2Module converts scientific research papers (PDF) into modular, verified, reproducible Python software packages with persisted human-in-the-loop expert approval.

## Architecture Overview

```
PDF Upload ──▶ Page-Level Extractor ──▶ Agent 1: Research Paper Analyst
                                              │
                                              ▼
                                        Agent 2: Mathematical Modeling
                                              │
                                              ▼
                                        Agent 3: Algorithm Architect
                                              │
                                              ▼
                        ┌─────── [HUMAN REVIEW INTERRUPT] ◄───────────┐
                        │        (Persisted SQLite/PG State)          │
                        │                                             │
                 Expert Approves                               Expert Rejects
                        │                                             │
                        ▼                                             │
           Agent 4: Python Code Gen ──▶ Agent 5: Test Engineering     │
                        │                                             │
                        ▼                                             │
           Isolated Python Sandbox (python3 -I / Docker --network=none)
                        │                                             │
                 Tests Pass? ── No (Retries Exhausted) ───────────────┘
                        │ Yes
                        ▼
           Agent 6: Research Verification (Methodology Audit)
                        │
                        ▼
           Agent 7: Documentation & ZIP Package Assembly
```

## Key Capabilities

1. **Live Full-Stack Web Workbench (Port 3000)**:
   - Express + SQLite + Gemini API (`@google/genai`) + `pdfjs-dist` + isolated `python3 -I` sandbox + React workbench.
   - Real PDF upload and 3 built-in benchmark scientific PDF generators.
   - Interactive Expert Review Workbench with structured + JSON specification editing, version diffs, and persisted pause/resume.
   - Downloadable `.zip` Python package, `.json` specification, test logs, verification report, and Markdown documentation.
2. **Python FastAPI + CrewAI + Docker + Streamlit Reference Stack (`/paper2module/`)**:
   - Complete Python 3.11 repository with Pydantic v2 `PaperSpecification`, CrewAI 7-agent flow, PyMuPDF/pdfplumber extraction, SymPy verification, restricted Docker executor, Streamlit UI, and Docker Compose deployment.

## Setup & Running Locally

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in `.env` (or AI Studio Secrets) to enable live Gemini multi-agent reasoning.

See `paper2module/docs/` for detailed architecture, security, workflow state, and API documentation.
