from __future__ import annotations

import hashlib
import uuid
from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.models import (
    PaperRecord,
    SpecificationRecord,
    SpecificationVersionRecord,
    TestExecutionRecord,
    VerificationReportRecord,
    WorkflowRecord,
    create_session_factory,
)
from app.document_processing.pdf_extractor import extract_pdf_with_evidence
from app.schemas.paper_specification import ExpertReviewStatus, PaperSpecification

router = APIRouter(prefix="/api/v1")
SessionLocal = create_session_factory(settings.database_url)
UPLOADS_DIR = Path("uploads").resolve()
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class ReviewDecisionBody(BaseModel):
    reviewer_label: str = "Domain Expert"
    comments: str = ""
    target_stage: str = "MATHEMATICAL_MODELING"


@router.get("/health")
def health(db: Session = Depends(get_db)) -> Dict[str, Any]:
    db.execute("SELECT 1")
    return {"status": "healthy", "database": "ok"}


@router.post("/papers/upload", status_code=201)
async def upload_paper(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")
    content = await file.read()
    if len(content) > settings.max_upload_bytes or not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid or oversized PDF file.")

    paper_id = f"pap_{uuid.uuid4().hex[:10]}"
    project_id = f"proj_{uuid.uuid4().hex[:8]}"
    safe_name = f"{paper_id}_{Path(file.filename).name}"
    dest = (UPLOADS_DIR / safe_name).resolve()
    if not str(dest).startswith(str(UPLOADS_DIR)):
        raise HTTPException(status_code=400, detail="Invalid file path.")

    dest.write_bytes(content)
    extracted = extract_pdf_with_evidence(dest)

    record = PaperRecord(
        id=paper_id,
        project_id=project_id,
        filename=safe_name,
        original_name=file.filename,
        mime_type=file.content_type or "application/pdf",
        size_bytes=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        storage_path=str(dest),
        page_count=extracted["page_count"],
        is_scanned=1 if extracted["is_scanned"] else 0,
        extraction_status="extracted",
    )
    db.add(record)
    db.commit()
    return {"paper_id": paper_id, "project_id": project_id, "extraction": extracted}


@router.get("/papers/{paper_id}")
def get_paper(paper_id: str, db: Session = Depends(get_db)):
    paper = db.query(PaperRecord).filter(PaperRecord.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found.")
    return paper


@router.post("/papers/{paper_id}/analyze", status_code=202)
def analyze_paper(
    paper_id: str,
    background_tasks: BackgroundTasks,
    idempotency_key: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    paper = db.query(PaperRecord).filter(PaperRecord.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found.")
    workflow_id = f"wf_{uuid.uuid4().hex[:10]}"
    wf = WorkflowRecord(
        id=workflow_id,
        paper_id=paper_id,
        project_id=paper.project_id,
        current_stage="RESEARCH_ANALYSIS",
        status="RUNNING",
        state_json="{}",
    )
    db.add(wf)
    db.commit()
    return {"workflow_id": workflow_id, "project_id": paper.project_id, "status": "RUNNING"}


@router.get("/workflows/{workflow_id}")
def get_workflow(workflow_id: str, db: Session = Depends(get_db)):
    wf = db.query(WorkflowRecord).filter(WorkflowRecord.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return wf


@router.get("/workflows/{workflow_id}/status")
def get_workflow_status(workflow_id: str, db: Session = Depends(get_db)):
    wf = db.query(WorkflowRecord).filter(WorkflowRecord.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return {
        "workflow_id": wf.id,
        "current_stage": wf.current_stage,
        "status": wf.status,
        "retry_count": wf.retry_count,
    }


@router.get("/specifications/{specification_id}")
def get_specification(specification_id: str, db: Session = Depends(get_db)):
    spec = db.query(SpecificationRecord).filter(SpecificationRecord.id == specification_id).first()
    if not spec:
        raise HTTPException(status_code=404, detail="Specification not found.")
    return spec


@router.put("/specifications/{specification_id}")
def update_specification(
    specification_id: str,
    specification: PaperSpecification,
    reviewer_label: str = "Domain Expert",
    db: Session = Depends(get_db),
):
    spec = db.query(SpecificationRecord).filter(SpecificationRecord.id == specification_id).first()
    if not spec:
        raise HTTPException(status_code=404, detail="Specification not found.")
    next_version = spec.current_version + 1
    specification.specification_version = next_version
    spec_json = specification.model_dump_json()
    spec.current_version = next_version
    spec.spec_json = spec_json
    db.add(
        SpecificationVersionRecord(
            id=f"sv_{uuid.uuid4().hex[:10]}",
            specification_id=specification_id,
            version=next_version,
            authored_by=reviewer_label,
            author_type="expert",
            change_summary="Expert specification edit",
            spec_json=spec_json,
        )
    )
    db.commit()
    return {"specification_id": specification_id, "version": next_version}


@router.post("/workflows/{workflow_id}/approve")
def approve_workflow(workflow_id: str, body: ReviewDecisionBody, db: Session = Depends(get_db)):
    wf = db.query(WorkflowRecord).filter(WorkflowRecord.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    spec = db.query(SpecificationRecord).filter(SpecificationRecord.workflow_id == workflow_id).first()
    if spec:
        spec.expert_review_status = ExpertReviewStatus.APPROVED.value
    wf.current_stage = "CODE_GENERATION"
    wf.status = "RUNNING"
    db.commit()
    return {"workflow_id": workflow_id, "status": "RUNNING"}


@router.post("/workflows/{workflow_id}/reject")
def reject_workflow(workflow_id: str, body: ReviewDecisionBody, db: Session = Depends(get_db)):
    wf = db.query(WorkflowRecord).filter(WorkflowRecord.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    wf.current_stage = "FEEDBACK_REVISION"
    wf.status = "RUNNING"
    db.commit()
    return {"workflow_id": workflow_id, "status": "RUNNING", "target_stage": body.target_stage}


@router.post("/workflows/{workflow_id}/resume")
def resume_workflow(workflow_id: str, db: Session = Depends(get_db)):
    wf = db.query(WorkflowRecord).filter(WorkflowRecord.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    wf.status = "RUNNING"
    db.commit()
    return {"workflow_id": workflow_id, "current_stage": wf.current_stage, "status": "RUNNING"}


@router.get("/projects/{project_id}/tests")
def get_project_tests(project_id: str, db: Session = Depends(get_db)):
    rows = db.query(TestExecutionRecord).filter(TestExecutionRecord.project_id == project_id).all()
    return {"project_id": project_id, "executions": rows}


@router.get("/projects/{project_id}/report")
def get_project_report(project_id: str, db: Session = Depends(get_db)):
    row = (
        db.query(VerificationReportRecord)
        .filter(VerificationReportRecord.project_id == project_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Verification report not found.")
    return row
