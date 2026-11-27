# System Architecture

Paper2Module separates **document ingestion**, **multi-agent reasoning**, **human review checkpoints**, **sandboxed code execution**, and **independent research verification** across strict typed boundaries.

## Core Layers

1. **Ingestion & Evidence Layer**: Validates `%PDF-` binary signatures, enforces 25 MB size limits, extracts page-indexed text and tables, flags scanned documents, and maintains verbatim page references.
2. **Multi-Agent Reasoning Layer**: Seven specialized agents collaborate using structured JSON schemas validated against `PaperSpecification`.
3. **Persistence & State Layer**: Relational SQLite/PostgreSQL storage tracks `papers`, `workflows`, `specifications`, `specification_versions`, `expert_reviews`, `generated_files`, `test_executions`, `verification_reports`, and `audit_trail`.
4. **Isolated Execution Layer**: Generated Python code never executes inside the API or UI process. It runs in `python3 -I` (scrubbed env, `RLIMIT_AS`, `RLIMIT_CPU`, AST security scan) locally or inside `--network=none --read-only --user 65534:65534` Docker containers in production.
5. **Verification & Packaging Layer**: Independently audits equations, assumptions, and algorithm steps, distinguishing passing tests from true methodology reproduction.
