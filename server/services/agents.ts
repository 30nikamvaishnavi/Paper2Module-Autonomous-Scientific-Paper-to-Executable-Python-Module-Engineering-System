import { Type } from '@google/genai';
import {
  DocumentExtractionResult,
  ExpertReviewStatus,
  GeneratedFileItem,
  PaperSpecification,
  PaperSpecificationSchema,
  SandboxExecutionResult,
  VerificationReport,
} from '../schemas/paperSpec.js';
import { generateStructuredJson, generateTextOutput, GeminiUsage } from './geminiClient.js';

function addUsage(a: GeminiUsage, b: GeminiUsage): GeminiUsage {
  return {
    prompt_tokens: a.prompt_tokens + b.prompt_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    total_tokens: a.total_tokens + b.total_tokens,
  };
}

function formatPagesForPrompt(extraction: DocumentExtractionResult): string {
  return extraction.pages
    .map((p) => `--- PAGE ${p.page_number} ---\n${p.text}`)
    .join('\n\n')
    .slice(0, 48000);
}

export interface Agent1Output {
  paper_metadata: PaperSpecification['paper_metadata'];
  research_objective: string;
  domain: PaperSpecification['domain'];
  research_contributions: PaperSpecification['research_contributions'];
  methodology: string;
  experimental_methodology: PaperSpecification['experimental_methodology'];
  source_page_references: PaperSpecification['source_page_references'];
  unresolved_questions: PaperSpecification['unresolved_questions'];
  confidence_limitations: string[];
}

export async function runResearchPaperAnalyst(
  extraction: DocumentExtractionResult,
  sourceFilename: string,
  workflowId: string,
  correlationId: string
): Promise<{ result: Agent1Output; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 1: Research Paper Analyst in the Paper2Module platform.
Your strict responsibility:
1. Extract title, authors, publication year, venue, DOI/arXiv ID (if stated), abstract, research objective, domain, contributions, methodology, and experimental methodology strictly from the provided PDF pages.
2. Preserve exact page_reference numbers for every contribution and source reference.
3. Clearly distinguish explicitly stated facts (is_explicit_fact: true) from interpretations (is_explicit_fact: false).
4. NEVER invent paper content, citations, datasets, or experimental numbers not present in the source text. If missing, record it in unresolved_questions or confidence_limitations.`;

  const prompt = `Analyze the following extracted academic paper (${sourceFilename}, ${extraction.page_count} pages).
PDF Metadata: ${JSON.stringify(extraction.pdf_metadata)}
Extraction Warnings: ${JSON.stringify(extraction.extraction_warnings)}

PAGE-INDEXED TEXT:
${formatPagesForPrompt(extraction)}

Return a JSON object matching the schema.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      paper_metadata: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          authors: { type: Type.ARRAY, items: { type: Type.STRING } },
          publication_year: { type: Type.STRING, nullable: true },
          venue: { type: Type.STRING, nullable: true },
          doi: { type: Type.STRING, nullable: true },
          arxiv_id: { type: Type.STRING, nullable: true },
          abstract: { type: Type.STRING },
          source_filename: { type: Type.STRING },
          page_count: { type: Type.INTEGER },
        },
        required: ['title', 'authors', 'abstract'],
      },
      research_objective: { type: Type.STRING },
      domain: {
        type: Type.STRING,
        enum: [
          'quantitative_finance',
          'mathematical_modeling',
          'physics_scientific_computing',
          'numerical_optimization',
          'statistical_algorithms',
          'other',
        ],
      },
      research_contributions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            claim: { type: Type.STRING },
            page_reference: { type: Type.INTEGER, nullable: true },
            evidence_quote: { type: Type.STRING },
            is_explicit_fact: { type: Type.BOOLEAN },
          },
          required: ['claim', 'evidence_quote', 'is_explicit_fact'],
        },
      },
      methodology: { type: Type.STRING },
      experimental_methodology: {
        type: Type.OBJECT,
        properties: {
          datasets_or_scenarios: { type: Type.ARRAY, items: { type: Type.STRING } },
          benchmark_metrics: { type: Type.ARRAY, items: { type: Type.STRING } },
          reported_results: { type: Type.ARRAY, items: { type: Type.STRING } },
          page_references: { type: Type.ARRAY, items: { type: Type.INTEGER } },
        },
      },
      source_page_references: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            page_number: { type: Type.INTEGER },
            section: { type: Type.STRING },
            excerpt: { type: Type.STRING },
            linked_entity: { type: Type.STRING },
          },
          required: ['page_number', 'excerpt'],
        },
      },
      unresolved_questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question_id: { type: Type.STRING },
            issue: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['blocking', 'moderate', 'minor'] },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['question_id', 'issue', 'severity'],
        },
      },
      confidence_limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['paper_metadata', 'research_objective', 'domain', 'methodology'],
  };

  const { data, usage } = await generateStructuredJson<Agent1Output>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'ResearchPaperAnalyst',
    workflowId,
    correlationId,
  });

  data.paper_metadata.source_filename = sourceFilename;
  data.paper_metadata.page_count = extraction.page_count;
  if (!data.experimental_methodology) {
    data.experimental_methodology = {
      datasets_or_scenarios: [],
      parameters: {},
      benchmark_metrics: [],
      reported_results: [],
      page_references: [],
    };
  } else if (!data.experimental_methodology.parameters) {
    data.experimental_methodology.parameters = {};
  }

  return { result: data, usage };
}

export interface Agent2Output {
  mathematical_equations: PaperSpecification['mathematical_equations'];
  variables: PaperSpecification['variables'];
  constants: PaperSpecification['constants'];
  units: PaperSpecification['units'];
  assumptions: PaperSpecification['assumptions'];
  boundary_conditions: PaperSpecification['boundary_conditions'];
  additional_questions: PaperSpecification['unresolved_questions'];
}

export async function runMathematicalModelingAgent(
  extraction: DocumentExtractionResult,
  analysis: Agent1Output,
  workflowId: string,
  correlationId: string
): Promise<{ result: Agent2Output; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 2: Mathematical Modeling Agent in the Paper2Module platform.
Your responsibilities:
1. Extract every mathematical equation, variable, constant, physical/dimensionless unit, assumption, and boundary condition from the paper.
2. Provide clean LaTeX AND a Python/SymPy-compatible symbolic_expression (e.g. "C = S * norm_cdf(d1) - K * exp(-r * T) * norm_cdf(d2)").
3. Preserve page_reference for each equation, variable, assumption, and boundary condition.
4. If an equation is ambiguous, incomplete, or OCR-garbled, set interpretable: false and document ambiguity_note rather than fabricating LaTeX.`;

  const prompt = `Paper Title: ${analysis.paper_metadata.title}
Domain: ${analysis.domain}
Methodology Summary: ${analysis.methodology}

Detected Equation Candidates from PDF Layout:
${JSON.stringify(extraction.math_candidates.slice(0, 60))}

Full Page-Indexed Text:
${formatPagesForPrompt(extraction)}

Extract the formal mathematical model in JSON.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      mathematical_equations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            equation_id: { type: Type.STRING },
            name: { type: Type.STRING },
            latex: { type: Type.STRING },
            symbolic_expression: { type: Type.STRING },
            description: { type: Type.STRING },
            page_reference: { type: Type.INTEGER, nullable: true },
            interpretable: { type: Type.BOOLEAN },
            ambiguity_note: { type: Type.STRING, nullable: true },
          },
          required: ['equation_id', 'name', 'latex', 'interpretable'],
        },
      },
      variables: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            symbol: { type: Type.STRING },
            name: { type: Type.STRING },
            description: { type: Type.STRING },
            type_hint: { type: Type.STRING },
            domain_constraints: { type: Type.STRING },
            unit: { type: Type.STRING, nullable: true },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['symbol', 'name', 'type_hint'],
        },
      },
      constants: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            symbol: { type: Type.STRING },
            name: { type: Type.STRING },
            value: { type: Type.STRING, nullable: true },
            unit: { type: Type.STRING, nullable: true },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['symbol', 'name'],
        },
      },
      units: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            quantity: { type: Type.STRING },
            si_unit: { type: Type.STRING },
            notes: { type: Type.STRING },
          },
          required: ['quantity', 'si_unit'],
        },
      },
      assumptions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            assumption_id: { type: Type.STRING },
            statement: { type: Type.STRING },
            category: { type: Type.STRING },
            page_reference: { type: Type.INTEGER, nullable: true },
            criticality: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          },
          required: ['assumption_id', 'statement', 'criticality'],
        },
      },
      boundary_conditions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            condition_id: { type: Type.STRING },
            expression: { type: Type.STRING },
            description: { type: Type.STRING },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['condition_id', 'expression'],
        },
      },
      additional_questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question_id: { type: Type.STRING },
            issue: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['blocking', 'moderate', 'minor'] },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['question_id', 'issue', 'severity'],
        },
      },
    },
    required: ['mathematical_equations', 'variables', 'assumptions'],
  };

  const { data, usage } = await generateStructuredJson<Agent2Output>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'MathematicalModelingAgent',
    workflowId,
    correlationId,
  });

  return { result: data, usage };
}

export interface Agent3Output {
  algorithm_steps: PaperSpecification['algorithm_steps'];
  input_contracts: PaperSpecification['input_contracts'];
  output_contracts: PaperSpecification['output_contracts'];
  computational_dependencies: string[];
  expected_properties: PaperSpecification['expected_properties'];
}

export async function runAlgorithmArchitectAgent(
  analysis: Agent1Output,
  mathModel: Agent2Output,
  workflowId: string,
  correlationId: string
): Promise<{ result: Agent3Output; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 3: Algorithm Architect Agent in the Paper2Module platform.
Convert the mathematical model and research methodology into a precise software implementation plan:
1. Decompose the method into ordered, deterministic algorithm_steps with inputs, outputs, complexity, and page references.
2. Define strict input_contracts and output_contracts (dtype, domain/shape, constraints).
3. Define expected_properties (mathematical invariants, conservation laws, monotonicity, boundary limits, reproducibility) that independent property-based tests can verify.
4. Keep computational_dependencies clean and Python 3.11 compatible.`;

  const prompt = `Paper Title: ${analysis.paper_metadata.title}
Objective: ${analysis.research_objective}
Methodology: ${analysis.methodology}
Equations: ${JSON.stringify(mathModel.mathematical_equations)}
Variables: ${JSON.stringify(mathModel.variables)}
Assumptions: ${JSON.stringify(mathModel.assumptions)}
Boundary Conditions: ${JSON.stringify(mathModel.boundary_conditions)}

Produce the algorithm architecture specification in JSON.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      algorithm_steps: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            step_number: { type: Type.INTEGER },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            inputs: { type: Type.ARRAY, items: { type: Type.STRING } },
            outputs: { type: Type.ARRAY, items: { type: Type.STRING } },
            complexity: { type: Type.STRING, nullable: true },
            page_reference: { type: Type.INTEGER, nullable: true },
          },
          required: ['step_number', 'title', 'description'],
        },
      },
      input_contracts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            dtype: { type: Type.STRING },
            shape_or_domain: { type: Type.STRING },
            constraints: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          required: ['name', 'dtype', 'description'],
        },
      },
      output_contracts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            dtype: { type: Type.STRING },
            shape_or_domain: { type: Type.STRING },
            constraints: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          required: ['name', 'dtype', 'description'],
        },
      },
      computational_dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
      expected_properties: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            property_id: { type: Type.STRING },
            description: { type: Type.STRING },
            mathematical_invariant: { type: Type.STRING },
            test_strategy: { type: Type.STRING },
          },
          required: ['property_id', 'description', 'mathematical_invariant'],
        },
      },
    },
    required: ['algorithm_steps', 'input_contracts', 'output_contracts', 'expected_properties'],
  };

  const { data, usage } = await generateStructuredJson<Agent3Output>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'AlgorithmArchitectAgent',
    workflowId,
    correlationId,
  });

  return { result: data, usage };
}

export function assemblePaperSpecification(
  a1: Agent1Output,
  a2: Agent2Output,
  a3: Agent3Output
): PaperSpecification {
  const raw = {
    paper_metadata: a1.paper_metadata,
    research_objective: a1.research_objective,
    domain: a1.domain,
    research_contributions: a1.research_contributions ?? [],
    methodology: a1.methodology,
    mathematical_equations: a2.mathematical_equations ?? [],
    variables: a2.variables ?? [],
    constants: a2.constants ?? [],
    units: a2.units ?? [],
    assumptions: a2.assumptions ?? [],
    boundary_conditions: a2.boundary_conditions ?? [],
    algorithm_steps: a3.algorithm_steps ?? [],
    input_contracts: a3.input_contracts ?? [],
    output_contracts: a3.output_contracts ?? [],
    computational_dependencies: a3.computational_dependencies ?? [],
    experimental_methodology: a1.experimental_methodology,
    expected_properties: a3.expected_properties ?? [],
    source_page_references: a1.source_page_references ?? [],
    unresolved_questions: [
      ...(a1.unresolved_questions ?? []),
      ...(a2.additional_questions ?? []),
    ],
    confidence_limitations: a1.confidence_limitations ?? [],
    expert_review_status: ExpertReviewStatus.UNDER_REVIEW,
    specification_version: 1,
  };

  return PaperSpecificationSchema.parse(raw);
}

export async function runFeedbackRevisionAgent(
  currentSpec: PaperSpecification,
  extraction: DocumentExtractionResult,
  reviewerComments: string,
  targetStage: string,
  workflowId: string,
  correlationId: string
): Promise<{ revisedSpec: PaperSpecification; changeSummary: string; usage: GeminiUsage }> {
  const systemInstruction = `You are revising a PaperSpecification after Human Expert rejection.
Targeted Stage: ${targetStage}
Rules:
1. Address every expert comment faithfully using evidence from the paper text.
2. Preserve all accurate fields from the existing specification without erasing valid work.
3. Increment specification_version by 1 and set expert_review_status to "revised".
4. Return JSON with { "change_summary": "...", "specification": { ...full PaperSpecification... } }.`;

  const prompt = `Expert Reviewer Feedback (${targetStage}):
${reviewerComments}

Current PaperSpecification (v${currentSpec.specification_version}):
${JSON.stringify(currentSpec)}

Paper Source Pages (excerpt):
${formatPagesForPrompt(extraction).slice(0, 20000)}`;

  const { data, usage } = await generateStructuredJson<{
    change_summary: string;
    specification: PaperSpecification;
  }>({
    systemInstruction,
    prompt,
    agentName: 'FeedbackRevisionAgent',
    workflowId,
    correlationId,
  });

  const validated = PaperSpecificationSchema.parse({
    ...currentSpec,
    ...data.specification,
    expert_review_status: ExpertReviewStatus.REVISED,
    specification_version: currentSpec.specification_version + 1,
  });

  return {
    revisedSpec: validated,
    changeSummary: data.change_summary || 'Revised per expert feedback',
    usage,
  };
}

export async function runPythonCodeGeneratorAgent(
  approvedSpec: PaperSpecification,
  projectId: string,
  workflowId: string,
  correlationId: string
): Promise<{ files: GeneratedFileItem[]; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 4: Python Code Generation Agent in the Paper2Module platform.
Generate a clean, modular, production-grade Python 3.11 package strictly implementing the EXPERT-APPROVED PaperSpecification.

CRITICAL RUNTIME & ARCHITECTURE RULES:
1. Generate these exact files:
   - src/paper_module/__init__.py
   - src/paper_module/models.py (dataclasses & typed input/output containers + explicit validation)
   - src/paper_module/equations.py (pure mathematical equations implemented cleanly with docstrings)
   - src/paper_module/algorithms.py (step-by-step algorithm implementation calling equations & validation)
   - src/paper_module/computation.py (high-level solver/simulator entrypoints with configurable numerical tolerance & deterministic seed)
   - src/paper_module/validation.py (domain constraint, boundary condition, NaN/Inf, and assumption validation raising clear ValueError/TypeError)
   - examples/basic_usage.py (reproducible runnable script with fixed seed printing JSON/structured numerical results)
   - pyproject.toml
2. IMPORTANT COMPATIBILITY RULE: All runtime Python code in src/paper_module/ and examples/ MUST run cleanly using Python 3.11 standard library (math, statistics, random, dataclasses, typing, json, decimal) WITHOUT requiring third-party packages like numpy, scipy, pydantic, or sympy at import time! You may write clean pure-Python numerical helpers (e.g., erf-based normal CDF, RK4/Euler ODE integration, linear algebra helpers, bisection/Newton solvers) or optional try/except imports with pure-Python stdlib implementations so the package executes cleanly in an isolated Python 3.11 sandbox!
3. Never embed API keys, network calls, subprocess, eval, exec, or fabricated benchmark data.
4. Keep line lengths <= 115 characters and include full type annotations and docstrings.`;

  const prompt = `Project ID: ${projectId}
Approved PaperSpecification (v${approvedSpec.specification_version}, status=${approvedSpec.expert_review_status}):
${JSON.stringify(approvedSpec)}

Return JSON: { "files": [ { "relative_path": "...", "category": "source"|"example"|"config", "content": "..." } ] }`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      files: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            relative_path: { type: Type.STRING },
            category: { type: Type.STRING, enum: ['source', 'example', 'config'] },
            content: { type: Type.STRING },
          },
          required: ['relative_path', 'category', 'content'],
        },
      },
    },
    required: ['files'],
  };

  const { data, usage } = await generateStructuredJson<{ files: GeneratedFileItem[] }>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'PythonCodeGenerationAgent',
    workflowId,
    correlationId,
  });

  return { files: data.files, usage };
}

export async function runTestEngineeringAgent(
  approvedSpec: PaperSpecification,
  sourceFiles: GeneratedFileItem[],
  workflowId: string,
  correlationId: string
): Promise<{ testFiles: GeneratedFileItem[]; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 5: Test Engineering Agent in the Paper2Module platform.
Generate independent, rigorous Python test suites strictly grounded in the approved PaperSpecification:
1. Generate these exact 4 files:
   - tests/__init__.py (can be empty comment)
   - tests/test_equations.py (independent mathematical formula & boundary verification using unittest.TestCase)
   - tests/test_algorithms.py (algorithm contract, convergence, reproducibility with fixed seeds, and reference checks using unittest.TestCase)
   - tests/test_properties.py (deterministic 50-100 trial property-based invariant tests using random.Random(42) testing monotonicity, conservation/bounds, symmetry, scaling, or put-call/residual invariants from expected_properties)
   - tests/test_edge_cases.py (invalid inputs, zero/negative/extreme boundaries, NaN/Inf rejection, tolerance checks using unittest.TestCase)
2. CRITICAL COMPATIBILITY RULE: Tests MUST use Python 3.11 standard library unittest (import unittest, random, math) and import from paper_module (with src/ on sys.path handled by the test runner). Do NOT require pytest or hypothesis to be installed at import time so every test runs cleanly inside the isolated python3 -I sandbox!
3. Never just echo implementation constants — derive independent reference assertions (e.g., finite-difference checks, mathematical identities, known analytical limits, conservation invariants).`;

  const srcSummary = sourceFiles
    .filter((f) => f.relative_path.endsWith('.py'))
    .map((f) => `### ${f.relative_path}\n${f.content}`)
    .join('\n\n');

  const prompt = `Approved PaperSpecification:
${JSON.stringify({
  paper_metadata: approvedSpec.paper_metadata,
  mathematical_equations: approvedSpec.mathematical_equations,
  variables: approvedSpec.variables,
  assumptions: approvedSpec.assumptions,
  boundary_conditions: approvedSpec.boundary_conditions,
  input_contracts: approvedSpec.input_contracts,
  output_contracts: approvedSpec.output_contracts,
  expected_properties: approvedSpec.expected_properties,
  experimental_methodology: approvedSpec.experimental_methodology,
})}

Generated Source Signatures & Modules:
${srcSummary.slice(0, 28000)}

Return JSON: { "test_files": [ { "relative_path": "...", "category": "test", "content": "..." } ] }`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      test_files: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            relative_path: { type: Type.STRING },
            category: { type: Type.STRING, enum: ['test'] },
            content: { type: Type.STRING },
          },
          required: ['relative_path', 'category', 'content'],
        },
      },
    },
    required: ['test_files'],
  };

  const { data, usage } = await generateStructuredJson<{ test_files: GeneratedFileItem[] }>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'TestEngineeringAgent',
    workflowId,
    correlationId,
  });

  return { testFiles: data.test_files, usage };
}

export async function runCodeCorrectionAgent(
  approvedSpec: PaperSpecification,
  currentFiles: GeneratedFileItem[],
  executionResult: SandboxExecutionResult,
  workflowId: string,
  correlationId: string
): Promise<{ updatedFiles: GeneratedFileItem[]; diagnosis: string; usage: GeminiUsage }> {
  const systemInstruction = `You are repairing a generated Python 3.11 module/test suite after sandbox failure.
Analyze the exact static errors, test failure tracebacks, and stderr.
Fix root causes in the affected Python files while keeping strict fidelity to the approved PaperSpecification.
Ensure pure Python 3.11 stdlib compatibility (no external pip dependencies required at runtime).`;

  const prompt = `Sandbox Status: ${executionResult.status} (exit_code=${executionResult.exit_code})
Static Checks: ${JSON.stringify(executionResult.static_checks)}
Failed Test Cases: ${JSON.stringify(executionResult.test_cases.filter((c) => c.status !== 'passed'))}
STDERR: ${executionResult.stderr.slice(0, 4000)}
STDOUT: ${executionResult.stdout.slice(0, 4000)}

Approved Equations & Contracts:
${JSON.stringify({
  mathematical_equations: approvedSpec.mathematical_equations,
  input_contracts: approvedSpec.input_contracts,
  output_contracts: approvedSpec.output_contracts,
})}

Current Files:
${currentFiles
  .filter((f) => f.relative_path.endsWith('.py'))
  .map((f) => `### ${f.relative_path}\n${f.content}`)
  .join('\n\n')
  .slice(0, 32000)}

Return JSON: { "diagnosis": "...", "patched_files": [ { "relative_path": "...", "category": "source"|"test"|"example", "content": "..." } ] }`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      diagnosis: { type: Type.STRING },
      patched_files: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            relative_path: { type: Type.STRING },
            category: { type: Type.STRING, enum: ['source', 'test', 'example'] },
            content: { type: Type.STRING },
          },
          required: ['relative_path', 'category', 'content'],
        },
      },
    },
    required: ['diagnosis', 'patched_files'],
  };

  const { data, usage } = await generateStructuredJson<{
    diagnosis: string;
    patched_files: GeneratedFileItem[];
  }>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'CodeCorrectionAgent',
    workflowId,
    correlationId,
  });

  const merged = [...currentFiles];
  for (const patched of data.patched_files) {
    const idx = merged.findIndex((f) => f.relative_path === patched.relative_path);
    if (idx >= 0) {
      merged[idx] = patched;
    } else {
      merged.push(patched);
    }
  }

  return { updatedFiles: merged, diagnosis: data.diagnosis, usage };
}

export async function runResearchVerificationAgent(
  approvedSpec: PaperSpecification,
  files: GeneratedFileItem[],
  executionResult: SandboxExecutionResult,
  workflowId: string,
  correlationId: string
): Promise<{ report: VerificationReport; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 6: Research Verification Agent in the Paper2Module platform.
CRITICAL PRINCIPLE: Passing generated unit tests does NOT automatically mean the module faithfully reproduces the original paper's research methodology!
Independently audit:
1. Every equation in approvedSpec.mathematical_equations against src/paper_module/equations.py & algorithms.py.
2. Every assumption in approvedSpec.assumptions against src/paper_module/validation.py.
3. Every algorithm step against src/paper_module/algorithms.py.
4. Any unsupported implementation decisions or deviations.
5. Whether numerical results in examples/basic_usage.py or tests align with reported results in the paper (if the paper provided numeric benchmarks; if the paper did not provide numeric benchmarks, explicitly note that empirical reproduction cannot be confirmed beyond symbolic/structural alignment).`;

  const codeDump = files
    .filter((f) => f.relative_path.startsWith('src/') || f.relative_path.startsWith('examples/'))
    .map((f) => `### ${f.relative_path}\n${f.content}`)
    .join('\n\n');

  const prompt = `Approved PaperSpecification:
${JSON.stringify(approvedSpec)}

Real Sandbox Execution Result:
Status: ${executionResult.status}, Passed: ${executionResult.passed_count}/${executionResult.total_count}
Example Output: ${executionResult.example_output}

Generated Implementation Files:
${codeDump.slice(0, 28000)}

Produce the structured VerificationReport JSON.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      overall_verdict: {
        type: Type.STRING,
        enum: ['VERIFIED', 'PARTIALLY_VERIFIED', 'DISCREPANCIES_FOUND', 'UNVERIFIED'],
      },
      tests_passed: { type: Type.BOOLEAN },
      methodology_reproduced: { type: Type.BOOLEAN },
      methodology_compliance_score: { type: Type.NUMBER },
      equation_checks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            equation_id: { type: Type.STRING },
            name: { type: Type.STRING },
            status: { type: Type.STRING, enum: ['verified', 'partial', 'missing', 'deviates'] },
            evidence: { type: Type.STRING },
          },
          required: ['equation_id', 'name', 'status', 'evidence'],
        },
      },
      assumption_checks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            assumption_id: { type: Type.STRING },
            statement: { type: Type.STRING },
            enforced_in_code: { type: Type.BOOLEAN },
            notes: { type: Type.STRING },
          },
          required: ['assumption_id', 'statement', 'enforced_in_code', 'notes'],
        },
      },
      algorithm_checks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            step_number: { type: Type.INTEGER },
            title: { type: Type.STRING },
            implemented: { type: Type.BOOLEAN },
            notes: { type: Type.STRING },
          },
          required: ['step_number', 'title', 'implemented', 'notes'],
        },
      },
      numerical_comparisons: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            metric: { type: Type.STRING },
            paper_reference_value: { type: Type.STRING },
            observed_value: { type: Type.STRING },
            within_tolerance: { type: Type.BOOLEAN },
            notes: { type: Type.STRING },
          },
          required: ['metric', 'paper_reference_value', 'observed_value', 'within_tolerance', 'notes'],
        },
      },
      unsupported_decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
      discrepancies: { type: Type.ARRAY, items: { type: Type.STRING } },
      summary: { type: Type.STRING },
    },
    required: [
      'overall_verdict',
      'tests_passed',
      'methodology_reproduced',
      'methodology_compliance_score',
      'equation_checks',
      'summary',
    ],
  };

  const { data, usage } = await generateStructuredJson<VerificationReport>({
    systemInstruction,
    prompt,
    responseSchema,
    agentName: 'ResearchVerificationAgent',
    workflowId,
    correlationId,
  });

  return { report: data, usage };
}

export async function runDocumentationAgent(
  approvedSpec: PaperSpecification,
  files: GeneratedFileItem[],
  executionResult: SandboxExecutionResult,
  verification: VerificationReport,
  workflowId: string,
  correlationId: string
): Promise<{ docsMd: string; readmeMd: string; usage: GeminiUsage }> {
  const systemInstruction = `You are Agent 7: Documentation Agent in the Paper2Module platform.
Write comprehensive technical documentation in Markdown covering:
- Paper attribution and approved specification version
- Mathematical equations, variables, assumptions, and boundary conditions
- Module architecture and function signatures
- Reproducibility instructions (Python 3.11+, fixed random seeds, expected output)
- Known deviations, verification verdict, and limitations.`;

  const prompt = `Paper: ${approvedSpec.paper_metadata.title} (Spec v${approvedSpec.specification_version})
Verification Verdict: ${verification.overall_verdict} (Compliance: ${verification.methodology_compliance_score})
Sandbox Test Summary: ${executionResult.passed_count}/${executionResult.total_count} passed in ${executionResult.runtime_ms}ms
Files: ${files.map((f) => f.relative_path).join(', ')}

Specification:
${JSON.stringify({
  research_objective: approvedSpec.research_objective,
  mathematical_equations: approvedSpec.mathematical_equations,
  assumptions: approvedSpec.assumptions,
  algorithm_steps: approvedSpec.algorithm_steps,
  input_contracts: approvedSpec.input_contracts,
  output_contracts: approvedSpec.output_contracts,
})}

Verification Summary:
${JSON.stringify(verification)}

Write crisp, accurate Markdown implementation notes (docs/implementation_notes.md).`;

  const { text: docsMd, usage: u1 } = await generateTextOutput({
    systemInstruction,
    prompt,
    agentName: 'DocumentationAgent',
    workflowId,
    correlationId,
  });

  const readmeMd = `# ${approvedSpec.paper_metadata.title} — Executable Python Module

Generated by **Paper2Module** from expert-approved specification \`v${approvedSpec.specification_version}\`.

- **Domain**: ${approvedSpec.domain}
- **Authors**: ${approvedSpec.paper_metadata.authors.join(', ') || 'Not specified'}
- **Verification Verdict**: ${verification.overall_verdict} (Tests passed: ${executionResult.passed_count}/${executionResult.total_count})

## Research Objective
${approvedSpec.research_objective}

## Package Structure
\`\`\`
src/paper_module/
  __init__.py
  models.py
  equations.py
  algorithms.py
  computation.py
  validation.py
tests/
  test_equations.py
  test_algorithms.py
  test_properties.py
  test_edge_cases.py
examples/
  basic_usage.py
docs/
  implementation_notes.md
\`\`\`

## Quick Start & Reproducibility
\`\`\`bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
PYTHONPATH=src python3 examples/basic_usage.py
\`\`\`

## Observed Example Output
\`\`\`
${executionResult.example_output || 'See docs/implementation_notes.md'}
\`\`\`
`;

  return { docsMd, readmeMd, usage: addUsage(u1, { prompt_tokens: 0, output_tokens: 0, total_tokens: 0 }) };
}
