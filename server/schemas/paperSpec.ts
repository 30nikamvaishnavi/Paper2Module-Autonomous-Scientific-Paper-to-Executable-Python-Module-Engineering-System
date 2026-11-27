import { z } from 'zod';

export enum WorkflowStage {
  DOCUMENT_EXTRACTION = 'DOCUMENT_EXTRACTION',
  RESEARCH_ANALYSIS = 'RESEARCH_ANALYSIS',
  MATHEMATICAL_MODELING = 'MATHEMATICAL_MODELING',
  ALGORITHM_DESIGN = 'ALGORITHM_DESIGN',
  AWAITING_EXPERT_REVIEW = 'AWAITING_EXPERT_REVIEW',
  FEEDBACK_REVISION = 'FEEDBACK_REVISION',
  CODE_GENERATION = 'CODE_GENERATION',
  TEST_ENGINEERING = 'TEST_ENGINEERING',
  SANDBOX_EXECUTION = 'SANDBOX_EXECUTION',
  FAILURE_ANALYSIS = 'FAILURE_ANALYSIS',
  CODE_CORRECTION = 'CODE_CORRECTION',
  RESEARCH_VERIFICATION = 'RESEARCH_VERIFICATION',
  DOCUMENTATION_PACKAGING = 'DOCUMENTATION_PACKAGING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum WorkflowStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum ExpertReviewStatus {
  AI_DRAFT = 'ai_draft',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  REVISED = 'revised',
}

export const PaperMetadataSchema = z.object({
  title: z.string().min(1),
  authors: z.array(z.string()).default([]),
  publication_year: z.union([z.number().int(), z.string(), z.null()]).optional().default(null),
  venue: z.string().nullable().optional().default(null),
  doi: z.string().nullable().optional().default(null),
  arxiv_id: z.string().nullable().optional().default(null),
  abstract: z.string().default(''),
  source_filename: z.string().default(''),
  page_count: z.number().int().nonnegative().default(0),
});

export const ResearchContributionSchema = z.object({
  claim: z.string(),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
  evidence_quote: z.string().default(''),
  is_explicit_fact: z.boolean().default(true),
});

export const MathematicalEquationSchema = z.object({
  equation_id: z.string(),
  name: z.string(),
  latex: z.string(),
  symbolic_expression: z.string().default(''),
  description: z.string().default(''),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
  interpretable: z.boolean().default(true),
  ambiguity_note: z.string().nullable().optional().default(null),
});

export const VariableSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  description: z.string().default(''),
  type_hint: z.string().default('float'),
  domain_constraints: z.string().default(''),
  unit: z.string().nullable().optional().default(null),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
});

export const ConstantSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  value: z.string().nullable().optional().default(null),
  unit: z.string().nullable().optional().default(null),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
});

export const UnitSpecSchema = z.object({
  quantity: z.string(),
  si_unit: z.string(),
  notes: z.string().default(''),
});

export const AssumptionSchema = z.object({
  assumption_id: z.string(),
  statement: z.string(),
  category: z.string().default('mathematical'),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
  criticality: z.enum(['high', 'medium', 'low']).default('medium'),
});

export const BoundaryConditionSchema = z.object({
  condition_id: z.string(),
  expression: z.string(),
  description: z.string().default(''),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
});

export const AlgorithmStepSchema = z.object({
  step_number: z.number().int().positive(),
  title: z.string(),
  description: z.string(),
  inputs: z.array(z.string()).default([]),
  outputs: z.array(z.string()).default([]),
  complexity: z.string().nullable().optional().default(null),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
});

export const ContractFieldSchema = z.object({
  name: z.string(),
  dtype: z.string(),
  shape_or_domain: z.string().default('scalar'),
  constraints: z.string().default(''),
  description: z.string().default(''),
});

export const ExperimentalMethodologySchema = z.object({
  datasets_or_scenarios: z.array(z.string()).default([]),
  parameters: z.record(z.string(), z.string()).default({}),
  benchmark_metrics: z.array(z.string()).default([]),
  reported_results: z.array(z.string()).default([]),
  page_references: z.array(z.union([z.number().int().positive(), z.string()])).default([]),
});

export const ExpectedPropertySchema = z.object({
  property_id: z.string(),
  description: z.string(),
  mathematical_invariant: z.string(),
  test_strategy: z.string().default('property_based'),
});

export const SourcePageReferenceSchema = z.object({
  page_number: z.number().int().positive(),
  section: z.string().default(''),
  excerpt: z.string(),
  linked_entity: z.string().default(''),
});

export const UnresolvedQuestionSchema = z.object({
  question_id: z.string(),
  issue: z.string(),
  severity: z.enum(['blocking', 'moderate', 'minor']).default('moderate'),
  page_reference: z.union([z.number().int().positive(), z.string(), z.null()]).default(null),
});

export const PaperSpecificationSchema = z.object({
  paper_metadata: PaperMetadataSchema,
  research_objective: z.string(),
  domain: z.enum([
    'quantitative_finance',
    'mathematical_modeling',
    'physics_scientific_computing',
    'numerical_optimization',
    'statistical_algorithms',
    'other',
  ]),
  research_contributions: z.array(ResearchContributionSchema).default([]),
  methodology: z.string(),
  mathematical_equations: z.array(MathematicalEquationSchema).default([]),
  variables: z.array(VariableSchema).default([]),
  constants: z.array(ConstantSchema).default([]),
  units: z.array(UnitSpecSchema).default([]),
  assumptions: z.array(AssumptionSchema).default([]),
  boundary_conditions: z.array(BoundaryConditionSchema).default([]),
  algorithm_steps: z.array(AlgorithmStepSchema).default([]),
  input_contracts: z.array(ContractFieldSchema).default([]),
  output_contracts: z.array(ContractFieldSchema).default([]),
  computational_dependencies: z.array(z.string()).default([]),
  experimental_methodology: ExperimentalMethodologySchema.default({
    datasets_or_scenarios: [],
    parameters: {},
    benchmark_metrics: [],
    reported_results: [],
    page_references: [],
  }),
  expected_properties: z.array(ExpectedPropertySchema).default([]),
  source_page_references: z.array(SourcePageReferenceSchema).default([]),
  unresolved_questions: z.array(UnresolvedQuestionSchema).default([]),
  confidence_limitations: z.array(z.string()).default([]),
  expert_review_status: z.nativeEnum(ExpertReviewStatus).default(ExpertReviewStatus.AI_DRAFT),
  specification_version: z.number().int().positive().default(1),
});

export type PaperSpecification = z.infer<typeof PaperSpecificationSchema>;

export interface ExtractedPage {
  page_number: number;
  text: string;
  char_count: number;
  line_count: number;
}

export interface DocumentExtractionResult {
  page_count: number;
  is_scanned: boolean;
  pages: ExtractedPage[];
  tables: Array<{ page_number: number; preview: string; row_count: number }>;
  math_candidates: Array<{ page_number: number; expression: string }>;
  extraction_warnings: string[];
  pdf_metadata: Record<string, string>;
}

export interface GeneratedFileItem {
  relative_path: string;
  category: 'source' | 'test' | 'example' | 'docs' | 'config';
  content: string;
}

export interface SandboxTestCase {
  name: string;
  classname: string;
  status: 'passed' | 'failed' | 'error' | 'skipped';
  duration_ms: number;
  message?: string;
}

export interface StaticCheckResult {
  syntax_valid: boolean;
  syntax_errors: string[];
  security_scan_passed: boolean;
  security_findings: string[];
  import_audit_passed: boolean;
  imports_detected: string[];
  ruff_style_warnings: string[];
}

export interface SandboxExecutionResult {
  execution_id: string;
  status: 'passed' | 'failed' | 'timeout' | 'static_error';
  exit_code: number;
  runtime_ms: number;
  passed_count: number;
  failed_count: number;
  total_count: number;
  static_checks: StaticCheckResult;
  test_cases: SandboxTestCase[];
  example_output: string;
  stdout: string;
  stderr: string;
  resource_usage: {
    isolation_mode: string;
    memory_limit_mb: number;
    timeout_ms: number;
    network_disabled: boolean;
    env_scrubbed: boolean;
  };
}

export interface VerificationReport {
  overall_verdict: 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'DISCREPANCIES_FOUND' | 'UNVERIFIED';
  tests_passed: boolean;
  methodology_reproduced: boolean;
  methodology_compliance_score: number;
  equation_checks: Array<{
    equation_id: string;
    name: string;
    status: 'verified' | 'partial' | 'missing' | 'deviates';
    evidence: string;
  }>;
  assumption_checks: Array<{
    assumption_id: string;
    statement: string;
    enforced_in_code: boolean;
    notes: string;
  }>;
  algorithm_checks: Array<{
    step_number: number;
    title: string;
    implemented: boolean;
    notes: string;
  }>;
  numerical_comparisons: Array<{
    metric: string;
    paper_reference_value: string;
    observed_value: string;
    within_tolerance: boolean;
    notes: string;
  }>;
  unsupported_decisions: string[];
  discrepancies: string[];
  summary: string;
}
