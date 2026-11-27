from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker


class Base(DeclarativeBase):
    pass


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class PaperRecord(Base):
    __tablename__ = "papers"
    id = Column(String(64), primary_key=True)
    project_id = Column(String(64), unique=True, nullable=False)
    filename = Column(String(255), nullable=False)
    original_name = Column(String(255), nullable=False)
    mime_type = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    sha256 = Column(String(64), nullable=False)
    storage_path = Column(Text, nullable=False)
    page_count = Column(Integer, default=0)
    is_scanned = Column(Integer, default=0)
    extraction_status = Column(String(32), default="pending")
    created_at = Column(DateTime, default=utc_now)


class WorkflowRecord(Base):
    __tablename__ = "workflows"
    id = Column(String(64), primary_key=True)
    paper_id = Column(String(64), ForeignKey("papers.id"), nullable=False)
    project_id = Column(String(64), nullable=False)
    current_stage = Column(String(64), nullable=False)
    status = Column(String(32), nullable=False)
    retry_count = Column(Integer, default=0)
    max_retries = Column(Integer, default=2)
    state_json = Column(Text, nullable=False)
    paused_at = Column(DateTime, nullable=True)
    resumed_at = Column(DateTime, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class SpecificationRecord(Base):
    __tablename__ = "specifications"
    id = Column(String(64), primary_key=True)
    workflow_id = Column(String(64), ForeignKey("workflows.id"), nullable=False)
    paper_id = Column(String(64), ForeignKey("papers.id"), nullable=False)
    current_version = Column(Integer, default=1)
    expert_review_status = Column(String(32), nullable=False)
    spec_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class SpecificationVersionRecord(Base):
    __tablename__ = "specification_versions"
    id = Column(String(64), primary_key=True)
    specification_id = Column(String(64), ForeignKey("specifications.id"), nullable=False)
    version = Column(Integer, nullable=False)
    authored_by = Column(String(128), nullable=False)
    author_type = Column(String(32), nullable=False)
    change_summary = Column(Text, nullable=False)
    spec_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now)


class TestExecutionRecord(Base):
    __tablename__ = "test_executions"
    id = Column(String(64), primary_key=True)
    execution_id = Column(String(64), unique=True, nullable=False)
    project_id = Column(String(64), nullable=False)
    workflow_id = Column(String(64), ForeignKey("workflows.id"), nullable=False)
    status = Column(String(32), nullable=False)
    exit_code = Column(Integer, nullable=False)
    runtime_ms = Column(Integer, nullable=False)
    passed_count = Column(Integer, default=0)
    failed_count = Column(Integer, default=0)
    stdout = Column(Text, default="")
    stderr = Column(Text, default="")
    created_at = Column(DateTime, default=utc_now)


class VerificationReportRecord(Base):
    __tablename__ = "verification_reports"
    id = Column(String(64), primary_key=True)
    project_id = Column(String(64), nullable=False)
    workflow_id = Column(String(64), ForeignKey("workflows.id"), nullable=False)
    overall_verdict = Column(String(32), nullable=False)
    compliance_score = Column(Float, default=0.0)
    report_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now)


def create_session_factory(database_url: str = "sqlite:///./data/paper2module.db"):
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    engine = create_engine(database_url, connect_args=connect_args, future=True)
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False)
