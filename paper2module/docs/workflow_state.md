# Persisted Workflow State & Human-in-the-Loop Recovery

## State Machine

- `DOCUMENT_EXTRACTION` -> `RESEARCH_ANALYSIS` -> `MATHEMATICAL_MODELING` -> `ALGORITHM_DESIGN` -> `AWAITING_EXPERT_REVIEW` (`PAUSED`)
- On **Reject**: `FEEDBACK_REVISION` -> `AWAITING_EXPERT_REVIEW` (`PAUSED`) without restarting prior extraction.
- On **Approve**: `CODE_GENERATION` -> `TEST_ENGINEERING` -> `SANDBOX_EXECUTION`
- On **Sandbox Failure**: `FAILURE_ANALYSIS` -> `CODE_CORRECTION` -> `SANDBOX_EXECUTION` (up to `max_retries`). If retries are exhausted, pauses at `AWAITING_EXPERT_REVIEW` with failure evidence.
- On **Sandbox Pass**: `RESEARCH_VERIFICATION` -> `DOCUMENTATION_PACKAGING` -> `COMPLETED`

## Crash & Restart Recovery

All checkpoints and specification versions are persisted in SQLite/PostgreSQL. If the server restarts while a workflow is paused at `AWAITING_EXPERT_REVIEW`, state remains intact and resumes cleanly upon expert approval or `/workflows/{workflow_id}/resume`.
