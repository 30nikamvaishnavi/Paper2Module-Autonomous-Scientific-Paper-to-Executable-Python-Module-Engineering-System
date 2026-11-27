from __future__ import annotations

from enum import Enum
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field
from crewai.flow.flow import Flow, listen, router, start


class FlowStage(str, Enum):
    DOCUMENT_EXTRACTION = "DOCUMENT_EXTRACTION"
    RESEARCH_ANALYSIS = "RESEARCH_ANALYSIS"
    MATHEMATICAL_MODELING = "MATHEMATICAL_MODELING"
    ALGORITHM_DESIGN = "ALGORITHM_DESIGN"
    AWAITING_EXPERT_REVIEW = "AWAITING_EXPERT_REVIEW"
    CODE_GENERATION = "CODE_GENERATION"
    TEST_ENGINEERING = "TEST_ENGINEERING"
    SANDBOX_EXECUTION = "SANDBOX_EXECUTION"
    RESEARCH_VERIFICATION = "RESEARCH_VERIFICATION"
    DOCUMENTATION_PACKAGING = "DOCUMENTATION_PACKAGING"
    COMPLETED = "COMPLETED"


class PaperWorkflowState(BaseModel):
    workflow_id: str = ""
    paper_id: str = ""
    project_id: str = ""
    current_stage: FlowStage = FlowStage.DOCUMENT_EXTRACTION
    expert_approved: bool = False
    expert_rejected: bool = False
    retry_count: int = 0
    max_retries: int = 2
    specification_version: int = 1
    specification_json: Optional[Dict[str, Any]] = None
    execution_passed: bool = False


class Paper2ModuleFlow(Flow[PaperWorkflowState]):
    """Persisted CrewAI Flow supporting human-in-the-loop pause/resume."""

    @start()
    def extract_and_analyze(self):
        self.state.current_stage = FlowStage.RESEARCH_ANALYSIS
        return self.state

    @listen(extract_and_analyze)
    def model_mathematics(self):
        self.state.current_stage = FlowStage.MATHEMATICAL_MODELING
        return self.state

    @listen(model_mathematics)
    def design_algorithm(self):
        self.state.current_stage = FlowStage.AWAITING_EXPERT_REVIEW
        return "awaiting_human_review"

    @router(design_algorithm)
    def expert_gate(self):
        if self.state.expert_approved:
            return "approved"
        if self.state.expert_rejected:
            return "rejected"
        return "paused"

    @listen("approved")
    def generate_and_verify(self):
        self.state.current_stage = FlowStage.CODE_GENERATION
        return self.state
