export type NavTab =
  | 'dashboard'
  | 'upload'
  | 'analysis'
  | 'review'
  | 'code'
  | 'testing'
  | 'verification'
  | 'package'
  | 'evaluation';

export interface DashboardSummary {
  total_projects: number;
  active_workflows: number;
  pending_expert_reviews: number;
  completed_implementations: number;
  failed_tasks: number;
}

export interface WorkflowSummaryItem {
  workflow_id: string;
  paper_id: string;
  project_id: string;
  title: string;
  original_name: string;
  domain: string;
  page_count: number;
  current_stage: string;
  status: string;
  retry_count: number;
  specification_id: string | null;
  specification_version: number;
  expert_review_status: string;
  overall_verdict: string | null;
  methodology_compliance_score: number | null;
  error_message: string | null;
  token_usage: { prompt_tokens?: number; output_tokens?: number; total_tokens?: number };
  created_at: string;
  updated_at: string;
}

export interface PaperSpecification {
  paper_metadata: {
    title: string;
    authors: string[];
    publication_year?: number | string | null;
    venue?: string | null;
    doi?: string | null;
    arxiv_id?: string | null;
    abstract: string;
    source_filename: string;
    page_count: number;
  };
  research_objective: string;
  domain:
    | 'quantitative_finance'
    | 'mathematical_modeling'
    | 'physics_scientific_computing'
    | 'numerical_optimization'
    | 'statistical_algorithms'
    | 'other';
  research_contributions: Array<{
    claim: string;
    page_reference: number | string | null;
    evidence_quote: string;
    is_explicit_fact: boolean;
  }>;
  methodology: string;
  mathematical_equations: Array<{
    equation_id: string;
    name: string;
    latex: string;
    symbolic_expression: string;
    description: string;
    page_reference: number | string | null;
    interpretable: boolean;
    ambiguity_note?: string | null;
  }>;
  variables: Array<{
    symbol: string;
    name: string;
    description: string;
    type_hint: string;
    domain_constraints: string;
    unit?: string | null;
    page_reference: number | string | null;
  }>;
  constants: Array<{
    symbol: string;
    name: string;
    value?: string | null;
    unit?: string | null;
    page_reference: number | string | null;
  }>;
  units: Array<{
    quantity: string;
    si_unit: string;
    notes: string;
  }>;
  assumptions: Array<{
    assumption_id: string;
    statement: string;
    category: string;
    page_reference: number | string | null;
    criticality: 'high' | 'medium' | 'low';
  }>;
  boundary_conditions: Array<{
    condition_id: string;
    expression: string;
    description: string;
    page_reference: number | string | null;
  }>;
  algorithm_steps: Array<{
    step_number: number;
    title: string;
    description: string;
    inputs: string[];
    outputs: string[];
    complexity?: string | null;
    page_reference: number | string | null;
  }>;
  input_contracts: Array<{
    name: string;
    dtype: string;
    shape_or_domain: string;
    constraints: string;
    description: string;
  }>;
  output_contracts: Array<{
    name: string;
    dtype: string;
    shape_or_domain: string;
    constraints: string;
    description: string;
  }>;
  computational_dependencies: string[];
  experimental_methodology: {
    datasets_or_scenarios: string[];
    parameters: Record<string, string>;
    benchmark_metrics: string[];
    reported_results: string[];
    page_references: Array<number | string>;
  };
  expected_properties: Array<{
    property_id: string;
    description: string;
    mathematical_invariant: string;
    test_strategy: string;
  }>;
  source_page_references: Array<{
    page_number: number;
    section: string;
    excerpt: string;
    linked_entity: string;
  }>;
  unresolved_questions: Array<{
    question_id: string;
    issue: string;
    severity: 'blocking' | 'moderate' | 'minor';
    page_reference: number | string | null;
  }>;
  confidence_limitations: string[];
  expert_review_status: string;
  specification_version: number;
}

export interface WorkflowDetailPayload {
  workflow: {
    id: string;
    paper_id: string;
    project_id: string;
    current_stage: string;
    status: string;
    retry_count: number;
    max_retries: number;
    paused_at: string | null;
    resumed_at: string | null;
    error_message: string | null;
    state: {
      started_at?: string;
      stage_history?: Array<{ stage: string; status: string; timestamp: string }>;
      agent_notes?: string[];
      package_dir?: string;
    };
    token_usage: { prompt_tokens?: number; output_tokens?: number; total_tokens?: number };
    created_at: string;
    updated_at: string;
  };
  paper: {
    id: string;
    project_id: string;
    original_name: string;
    size_bytes: number;
    sha256: string;
    page_count: number;
    is_scanned: number;
    extraction_status: string;
    created_at: string;
  };
  extraction: {
    page_count: number;
    pages: Array<{ page_number: number; text: string; char_count: number; line_count: number }>;
    tables: Array<{ page_number: number; preview: string; row_count: number }>;
    math_candidates: Array<{ page_number: number; expression: string }>;
    extraction_warnings: string[];
    pdf_metadata: Record<string, string>;
  } | null;
  specification: {
    id: string;
    current_version: number;
    expert_review_status: string;
    data: PaperSpecification;
    ai_baseline: PaperSpecification;
    updated_at: string;
  } | null;
  specification_versions: Array<{
    id: string;
    version: number;
    authored_by: string;
    author_type: string;
    status: string;
    change_summary: string;
    diff: Record<string, unknown>;
    specification: PaperSpecification;
    created_at: string;
  }>;
  expert_reviews: Array<{
    id: string;
    version_reviewed: number;
    reviewer_label: string;
    decision: string;
    comments: string;
    target_stage: string | null;
    created_at: string;
  }>;
  generated_files: Array<{
    id: string;
    relative_path: string;
    category: string;
    sha256: string;
    created_at: string;
  }>;
  test_executions: Array<{
    id: string;
    execution_id: string;
    attempt_number: number;
    status: string;
    exit_code: number;
    runtime_ms: number;
    passed_count: number;
    failed_count: number;
    total_count: number;
    static_checks: {
      syntax_valid: boolean;
      syntax_errors: string[];
      security_scan_passed: boolean;
      security_findings: string[];
      import_audit_passed: boolean;
      imports_detected: string[];
      ruff_style_warnings: string[];
    };
    test_cases: Array<{
      name: string;
      classname: string;
      status: string;
      duration_ms: number;
      message?: string;
    }>;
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
    created_at: string;
  }>;
  verification_report: {
    overall_verdict: string;
    tests_passed: number;
    methodology_reproduced: number;
    methodology_compliance_score: number;
    data: {
      overall_verdict: string;
      tests_passed: boolean;
      methodology_reproduced: boolean;
      methodology_compliance_score: number;
      equation_checks: Array<{
        equation_id: string;
        name: string;
        status: string;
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
    };
  } | null;
  final_report: {
    id: string;
    package_dir: string;
    documentation_md: string;
    report: Record<string, unknown>;
    created_at: string;
  } | null;
  audit_trail: Array<{
    id: string;
    actor: string;
    action: string;
    details: Record<string, unknown>;
    correlation_id: string;
    created_at: string;
  }>;
}

export interface SamplePaperItem {
  id: string;
  title: string;
  authors: string;
  domain: string;
  filename: string;
  summary: string;
  page_count: number;
}

export interface EvaluationDatasetItem {
  id: string;
  title: string;
  domain: string;
  license: string;
  reference_source: string;
  expected_equations: number;
  expected_variables: number;
  expected_assumptions: number;
}
