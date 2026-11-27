from __future__ import annotations

from enum import Enum
from typing import Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field


class DomainEnum(str, Enum):
    QUANTITATIVE_FINANCE = "quantitative_finance"
    MATHEMATICAL_MODELING = "mathematical_modeling"
    PHYSICS_SCIENTIFIC_COMPUTING = "physics_scientific_computing"
    NUMERICAL_OPTIMIZATION = "numerical_optimization"
    STATISTICAL_ALGORITHMS = "statistical_algorithms"
    OTHER = "other"


class ExpertReviewStatus(str, Enum):
    AI_DRAFT = "ai_draft"
    UNDER_REVIEW = "under_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    REVISED = "revised"


class PaperMetadata(BaseModel):
    title: str = Field(..., min_length=1)
    authors: List[str] = Field(default_factory=list)
    publication_year: Optional[Union[int, str]] = None
    venue: Optional[str] = None
    doi: Optional[str] = None
    arxiv_id: Optional[str] = None
    abstract: str = ""
    source_filename: str = ""
    page_count: int = Field(default=0, ge=0)


class ResearchContribution(BaseModel):
    claim: str
    page_reference: Optional[Union[int, str]] = None
    evidence_quote: str = ""
    is_explicit_fact: bool = True


class MathematicalEquation(BaseModel):
    equation_id: str
    name: str
    latex: str
    symbolic_expression: str = ""
    description: str = ""
    page_reference: Optional[Union[int, str]] = None
    interpretable: bool = True
    ambiguity_note: Optional[str] = None


class VariableSpec(BaseModel):
    symbol: str
    name: str
    description: str = ""
    type_hint: str = "float"
    domain_constraints: str = ""
    unit: Optional[str] = None
    page_reference: Optional[Union[int, str]] = None


class ConstantSpec(BaseModel):
    symbol: str
    name: str
    value: Optional[str] = None
    unit: Optional[str] = None
    page_reference: Optional[Union[int, str]] = None


class UnitSpec(BaseModel):
    quantity: str
    si_unit: str
    notes: str = ""


class AssumptionSpec(BaseModel):
    assumption_id: str
    statement: str
    category: str = "mathematical"
    page_reference: Optional[Union[int, str]] = None
    criticality: Literal["high", "medium", "low"] = "medium"


class BoundaryCondition(BaseModel):
    condition_id: str
    expression: str
    description: str = ""
    page_reference: Optional[Union[int, str]] = None


class AlgorithmStep(BaseModel):
    step_number: int = Field(..., ge=1)
    title: str
    description: str
    inputs: List[str] = Field(default_factory=list)
    outputs: List[str] = Field(default_factory=list)
    complexity: Optional[str] = None
    page_reference: Optional[Union[int, str]] = None


class ContractField(BaseModel):
    name: str
    dtype: str
    shape_or_domain: str = "scalar"
    constraints: str = ""
    description: str = ""


class ExperimentalMethodology(BaseModel):
    datasets_or_scenarios: List[str] = Field(default_factory=list)
    parameters: Dict[str, str] = Field(default_factory=dict)
    benchmark_metrics: List[str] = Field(default_factory=list)
    reported_results: List[str] = Field(default_factory=list)
    page_references: List[Union[int, str]] = Field(default_factory=list)


class ExpectedProperty(BaseModel):
    property_id: str
    description: str
    mathematical_invariant: str
    test_strategy: str = "property_based"


class SourcePageReference(BaseModel):
    page_number: int = Field(..., ge=1)
    section: str = ""
    excerpt: str
    linked_entity: str = ""


class UnresolvedQuestion(BaseModel):
    question_id: str
    issue: str
    severity: Literal["blocking", "moderate", "minor"] = "moderate"
    page_reference: Optional[Union[int, str]] = None


class PaperSpecification(BaseModel):
    paper_metadata: PaperMetadata
    research_objective: str
    domain: DomainEnum
    research_contributions: List[ResearchContribution] = Field(default_factory=list)
    methodology: str
    mathematical_equations: List[MathematicalEquation] = Field(default_factory=list)
    variables: List[VariableSpec] = Field(default_factory=list)
    constants: List[ConstantSpec] = Field(default_factory=list)
    units: List[UnitSpec] = Field(default_factory=list)
    assumptions: List[AssumptionSpec] = Field(default_factory=list)
    boundary_conditions: List[BoundaryCondition] = Field(default_factory=list)
    algorithm_steps: List[AlgorithmStep] = Field(default_factory=list)
    input_contracts: List[ContractField] = Field(default_factory=list)
    output_contracts: List[ContractField] = Field(default_factory=list)
    computational_dependencies: List[str] = Field(default_factory=list)
    experimental_methodology: ExperimentalMethodology = Field(default_factory=ExperimentalMethodology)
    expected_properties: List[ExpectedProperty] = Field(default_factory=list)
    source_page_references: List[SourcePageReference] = Field(default_factory=list)
    unresolved_questions: List[UnresolvedQuestion] = Field(default_factory=list)
    confidence_limitations: List[str] = Field(default_factory=list)
    expert_review_status: ExpertReviewStatus = ExpertReviewStatus.AI_DRAFT
    specification_version: int = Field(default=1, ge=1)
