# REST API Reference (`/api/v1`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Database, sandbox, and Gemini configuration status |
| `POST` | `/api/v1/papers/upload` | Multipart PDF upload & page-level extraction |
| `GET` | `/api/v1/papers/{paper_id}` | Paper metadata and extracted evidence |
| `POST` | `/api/v1/papers/{paper_id}/analyze` | Start persisted multi-agent analysis (`Idempotency-Key` supported) |
| `GET` | `/api/v1/workflows/{workflow_id}` | Full workflow state, spec versions, tests, verification, audit |
| `GET` | `/api/v1/workflows/{workflow_id}/status` | Lightweight status polling endpoint |
| `GET` | `/api/v1/specifications/{specification_id}` | Retrieve specification & version history |
| `PUT` | `/api/v1/specifications/{specification_id}` | Save expert modification (creates new version) |
| `POST` | `/api/v1/workflows/{workflow_id}/approve` | Approve specification and resume persisted workflow |
| `POST` | `/api/v1/workflows/{workflow_id}/reject` | Reject with comments for targeted stage revision |
| `POST` | `/api/v1/workflows/{workflow_id}/resume` | Resume paused/interrupted workflow |
| `GET` | `/api/v1/projects/{project_id}/files` | List & read generated Python package files |
| `GET` | `/api/v1/projects/{project_id}/tests` | Paginated isolated sandbox execution logs |
| `GET` | `/api/v1/projects/{project_id}/report` | Verification report & Markdown documentation |
| `GET` | `/api/v1/projects/{project_id}/download` | Download `.zip` package or JSON/MD artifacts |

## Example Request

```bash
curl -X POST http://localhost:3000/api/v1/papers/upload \
  -F "file=@paper.pdf"
```
