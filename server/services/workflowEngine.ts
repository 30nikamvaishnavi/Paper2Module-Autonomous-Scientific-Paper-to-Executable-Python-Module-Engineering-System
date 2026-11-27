import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db } from '../db/database.js';
import {
  DocumentExtractionResult,
  ExpertReviewStatus,
  GeneratedFileItem,
  PaperSpecification,
  PaperSpecificationSchema,
  SandboxExecutionResult,
  VerificationReport,
  WorkflowStage,
  WorkflowStatus,
} from '../schemas/paperSpec.js';
import {
  assemblePaperSpecification,
  runAlgorithmArchitectAgent,
  runCodeCorrectionAgent,
  runDocumentationAgent,
  runFeedbackRevisionAgent,
  runMathematicalModelingAgent,
  runPythonCodeGeneratorAgent,
  runResearchPaperAnalyst,
  runResearchVerificationAgent,
  runTestEngineeringAgent,
} from './agents.js';
import type { GeminiUsage } from './geminiClient.js';
import { generateCorrelationId, logEvent } from './logger.js';
import { computeSha256 } from './pdfProcessor.js';
import { executePackageInSandbox } from './sandboxExecutor.js';

const GENERATED_ROOT = path.resolve(process.cwd(), 'generated_modules');
fs.mkdirSync(GENERATED_ROOT, { recursive: true });

const DEFAULT_MAX_RETRIES = Number.parseInt(process.env.MAX_WORKFLOW_RETRIES ?? '2', 10) || 2;

const activeExecutions = new Set<string>();

function nowIso(): string {
  return new Date().toISOString();
}

function recordAudit(
  workflowId: string,
  actor: string,
  action: string,
  details: Record<string, unknown>,
  correlationId: string
): void {
  db.prepare(
    `INSERT INTO audit_trail (id, workflow_id, actor, action, details_json, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `aud_${crypto.randomBytes(6).toString('hex')}`,
    workflowId,
    actor,
    action,
    JSON.stringify(details),
    correlationId,
    nowIso()
  );
}

function addTokenUsage(workflowId: string, usage: GeminiUsage): void {
  const row = db
    .prepare('SELECT token_usage_json FROM workflows WHERE id = ?')
    .get(workflowId) as { token_usage_json: string } | undefined;
  const current: GeminiUsage = row
    ? (JSON.parse(row.token_usage_json) as GeminiUsage)
    : { prompt_tokens: 0, output_tokens: 0, total_tokens: 0 };
  const updated: GeminiUsage = {
    prompt_tokens: current.prompt_tokens + usage.prompt_tokens,
    output_tokens: current.output_tokens + usage.output_tokens,
    total_tokens: current.total_tokens + usage.total_tokens,
  };
  db.prepare('UPDATE workflows SET token_usage_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(updated),
    nowIso(),
    workflowId
  );
}

function updateWorkflowState(
  workflowId: string,
  patch: {
    current_stage?: WorkflowStage;
    status?: WorkflowStatus;
    retry_count?: number;
    paused_at?: string | null;
    resumed_at?: string | null;
    error_message?: string | null;
    state_merge?: Record<string, unknown>;
  }
): void {
  const existing = db
    .prepare('SELECT state_json FROM workflows WHERE id = ?')
    .get(workflowId) as { state_json: string } | undefined;
  const currentState = existing ? (JSON.parse(existing.state_json) as Record<string, unknown>) : {};
  const nextState = patch.state_merge ? { ...currentState, ...patch.state_merge } : currentState;

  const fields: string[] = ['updated_at = ?', 'state_json = ?'];
  const values: unknown[] = [nowIso(), JSON.stringify(nextState)];

  if (patch.current_stage !== undefined) {
    fields.push('current_stage = ?');
    values.push(patch.current_stage);
  }
  if (patch.status !== undefined) {
    fields.push('status = ?');
    values.push(patch.status);
  }
  if (patch.retry_count !== undefined) {
    fields.push('retry_count = ?');
    values.push(patch.retry_count);
  }
  if (patch.paused_at !== undefined) {
    fields.push('paused_at = ?');
    values.push(patch.paused_at);
  }
  if (patch.resumed_at !== undefined) {
    fields.push('resumed_at = ?');
    values.push(patch.resumed_at);
  }
  if (patch.error_message !== undefined) {
    fields.push('error_message = ?');
    values.push(patch.error_message);
  }

  values.push(workflowId);
  db.prepare(`UPDATE workflows SET ${fields.join(', ')} WHERE id = ?`).run(...values);
}

function getExtractionForPaper(paperId: string): DocumentExtractionResult {
  const row = db
    .prepare('SELECT * FROM document_extractions WHERE paper_id = ?')
    .get(paperId) as
    | {
        page_count: number;
        pages_json: string;
        tables_json: string;
        math_candidates_json: string;
        extraction_warnings_json: string;
        pdf_metadata_json: string;
      }
    | undefined;

  if (!row) {
    throw new Error(`No extracted document found for paper ${paperId}`);
  }

  const paper = db
    .prepare('SELECT is_scanned FROM papers WHERE id = ?')
    .get(paperId) as { is_scanned: number } | undefined;

  return {
    page_count: row.page_count,
    is_scanned: Boolean(paper?.is_scanned),
    pages: JSON.parse(row.pages_json),
    tables: JSON.parse(row.tables_json),
    math_candidates: JSON.parse(row.math_candidates_json),
    extraction_warnings: JSON.parse(row.extraction_warnings_json),
    pdf_metadata: JSON.parse(row.pdf_metadata_json),
  };
}

function saveGeneratedPackageFiles(
  projectId: string,
  workflowId: string,
  files: GeneratedFileItem[]
): string {
  const safeProjectFolder = `paper_${projectId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const packageDir = path.resolve(GENERATED_ROOT, safeProjectFolder);
  if (!packageDir.startsWith(GENERATED_ROOT + path.sep)) {
    throw new Error('Invalid generated package path');
  }

  fs.mkdirSync(packageDir, { recursive: true });
  db.prepare('DELETE FROM generated_files WHERE workflow_id = ?').run(workflowId);

  const insertStmt = db.prepare(
    `INSERT INTO generated_files (id, project_id, workflow_id, relative_path, category, content, sha256, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const file of files) {
    const cleanRel = file.relative_path.replace(/^\/+/, '');
    const target = path.resolve(packageDir, cleanRel);
    if (!target.startsWith(packageDir + path.sep)) {
      throw new Error(`Unsafe generated file path: ${file.relative_path}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');

    insertStmt.run(
      `gf_${crypto.randomBytes(6).toString('hex')}`,
      projectId,
      workflowId,
      cleanRel,
      file.category,
      file.content,
      computeSha256(file.content),
      nowIso()
    );
  }

  return packageDir;
}

function computeSpecDiff(prev: PaperSpecification, next: PaperSpecification): Record<string, unknown> {
  const changedSections: string[] = [];
  const keys = Object.keys(next) as Array<keyof PaperSpecification>;
  for (const k of keys) {
    if (k === 'specification_version' || k === 'expert_review_status') continue;
    if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) {
      changedSections.push(k);
    }
  }
  return {
    changed_sections: changedSections,
    equations_count_before: prev.mathematical_equations.length,
    equations_count_after: next.mathematical_equations.length,
    assumptions_count_before: prev.assumptions.length,
    assumptions_count_after: next.assumptions.length,
    algorithm_steps_before: prev.algorithm_steps.length,
    algorithm_steps_after: next.algorithm_steps.length,
  };
}

export function createAndStartAnalysisWorkflow(
  paperId: string,
  idempotencyKey?: string,
  correlationId: string = generateCorrelationId()
): { workflowId: string; projectId: string; status: string } {
  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT id, project_id, status FROM workflows WHERE paper_id = ? AND idempotency_key = ?')
      .get(paperId, idempotencyKey) as { id: string; project_id: string; status: string } | undefined;
    if (existing) {
      return { workflowId: existing.id, projectId: existing.project_id, status: existing.status };
    }
  }

  const paper = db
    .prepare('SELECT id, project_id, original_name FROM papers WHERE id = ?')
    .get(paperId) as { id: string; project_id: string; original_name: string } | undefined;
  if (!paper) {
    throw new Error(`Paper ${paperId} not found`);
  }

  const workflowId = `wf_${crypto.randomBytes(6).toString('hex')}`;
  const now = nowIso();
  const initialState = {
    started_at: now,
    stage_history: [
      { stage: WorkflowStage.DOCUMENT_EXTRACTION, status: 'completed', timestamp: now },
    ],
    agent_notes: [],
  };

  db.prepare(
    `INSERT INTO workflows
      (id, paper_id, project_id, current_stage, status, retry_count, max_retries, state_json, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
  ).run(
    workflowId,
    paperId,
    paper.project_id,
    WorkflowStage.RESEARCH_ANALYSIS,
    WorkflowStatus.RUNNING,
    DEFAULT_MAX_RETRIES,
    JSON.stringify(initialState),
    idempotencyKey ?? null,
    now,
    now
  );

  recordAudit(
    workflowId,
    'system',
    'workflow_started',
    { paper_id: paperId, project_id: paper.project_id },
    correlationId
  );

  void runPreReviewPipeline(workflowId, correlationId);

  return { workflowId, projectId: paper.project_id, status: WorkflowStatus.RUNNING };
}

async function runPreReviewPipeline(workflowId: string, correlationId: string): Promise<void> {
  if (activeExecutions.has(workflowId)) return;
  activeExecutions.add(workflowId);

  try {
    const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(workflowId) as {
      id: string;
      paper_id: string;
      project_id: string;
      state_json: string;
    };
    const paper = db
      .prepare('SELECT original_name FROM papers WHERE id = ?')
      .get(wf.paper_id) as { original_name: string };
    const extraction = getExtractionForPaper(wf.paper_id);
    const state = JSON.parse(wf.state_json) as {
      stage_history: Array<{ stage: string; status: string; timestamp: string }>;
      agent_notes: string[];
    };

    // Stage 1: Research Paper Analyst
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.RESEARCH_ANALYSIS,
      status: WorkflowStatus.RUNNING,
      error_message: null,
    });
    const a1 = await runResearchPaperAnalyst(
      extraction,
      paper.original_name,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, a1.usage);
    state.stage_history.push({
      stage: WorkflowStage.RESEARCH_ANALYSIS,
      status: 'completed',
      timestamp: nowIso(),
    });
    state.agent_notes.push(
      `ResearchPaperAnalyst extracted ${a1.result.research_contributions.length} contributions across ${extraction.page_count} pages.`
    );

    // Stage 2: Mathematical Modeling Agent
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.MATHEMATICAL_MODELING,
      state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
    });
    const a2 = await runMathematicalModelingAgent(
      extraction,
      a1.result,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, a2.usage);
    state.stage_history.push({
      stage: WorkflowStage.MATHEMATICAL_MODELING,
      status: 'completed',
      timestamp: nowIso(),
    });
    state.agent_notes.push(
      `MathematicalModelingAgent extracted ${a2.result.mathematical_equations.length} equations and ${a2.result.assumptions.length} assumptions.`
    );

    // Stage 3: Algorithm Architect Agent
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.ALGORITHM_DESIGN,
      state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
    });
    const a3 = await runAlgorithmArchitectAgent(
      a1.result,
      a2.result,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, a3.usage);
    state.stage_history.push({
      stage: WorkflowStage.ALGORITHM_DESIGN,
      status: 'completed',
      timestamp: nowIso(),
    });
    state.agent_notes.push(
      `AlgorithmArchitectAgent designed ${a3.result.algorithm_steps.length} algorithm steps and ${a3.result.expected_properties.length} invariant properties.`
    );

    // Assemble & validate strict PaperSpecification
    const spec = assemblePaperSpecification(a1.result, a2.result, a3.result);
    const specId = `spec_${crypto.randomBytes(6).toString('hex')}`;
    const specJson = JSON.stringify(spec);
    const now = nowIso();

    db.prepare(
      `INSERT INTO specifications
        (id, workflow_id, paper_id, current_version, expert_review_status, spec_json, ai_baseline_json, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)`
    ).run(specId, workflowId, wf.paper_id, spec.expert_review_status, specJson, specJson, now, now);

    db.prepare(
      `INSERT INTO specification_versions
        (id, specification_id, version, authored_by, author_type, status, change_summary, diff_json, spec_json, created_at)
       VALUES (?, ?, 1, ?, 'ai', ?, ?, ?, ?, ?)`
    ).run(
      `sv_${crypto.randomBytes(6).toString('hex')}`,
      specId,
      'Multi-Agent Pipeline (Agents 1-3)',
      spec.expert_review_status,
      'Initial AI-extracted PaperSpecification from PDF evidence',
      JSON.stringify({ changed_sections: ['initial_generation'] }),
      specJson,
      now
    );

    // Human-in-the-Loop Interrupt: PAUSE workflow and persist checkpoint
    state.stage_history.push({
      stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
      status: 'paused',
      timestamp: now,
    });
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
      status: WorkflowStatus.PAUSED,
      paused_at: now,
      state_merge: {
        specification_id: specId,
        stage_history: state.stage_history,
        agent_notes: state.agent_notes,
      },
    });

    recordAudit(
      workflowId,
      'system',
      'workflow_paused_for_expert_review',
      { specification_id: specId, version: 1 },
      correlationId
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logEvent('error', 'pre_review_pipeline_failed', msg, { workflowId, correlationId });
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.FAILED,
      status: WorkflowStatus.FAILED,
      error_message: msg,
    });
    recordAudit(workflowId, 'system', 'workflow_failed', { error: msg }, correlationId);
  } finally {
    activeExecutions.delete(workflowId);
  }
}

export function updateSpecificationAsExpert(
  specId: string,
  updatedSpecInput: unknown,
  reviewerLabel: string,
  changeSummary: string,
  correlationId: string = generateCorrelationId()
): { specificationId: string; version: number; specification: PaperSpecification } {
  const row = db
    .prepare('SELECT * FROM specifications WHERE id = ?')
    .get(specId) as
    | {
        id: string;
        workflow_id: string;
        current_version: number;
        spec_json: string;
      }
    | undefined;

  if (!row) {
    throw new Error(`Specification ${specId} not found`);
  }

  const prevSpec = PaperSpecificationSchema.parse(JSON.parse(row.spec_json));
  const nextVersion = row.current_version + 1;

  const validated = PaperSpecificationSchema.parse({
    ...(updatedSpecInput as Record<string, unknown>),
    specification_version: nextVersion,
    expert_review_status: ExpertReviewStatus.UNDER_REVIEW,
  });

  const diff = computeSpecDiff(prevSpec, validated);
  const now = nowIso();
  const nextJson = JSON.stringify(validated);

  db.prepare(
    `UPDATE specifications
     SET current_version = ?, expert_review_status = ?, spec_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextVersion, validated.expert_review_status, nextJson, now, specId);

  db.prepare(
    `INSERT INTO specification_versions
      (id, specification_id, version, authored_by, author_type, status, change_summary, diff_json, spec_json, created_at)
     VALUES (?, ?, ?, ?, 'expert', ?, ?, ?, ?, ?)`
  ).run(
    `sv_${crypto.randomBytes(6).toString('hex')}`,
    specId,
    nextVersion,
    reviewerLabel || 'Domain Expert',
    validated.expert_review_status,
    changeSummary || 'Expert modification to specification',
    JSON.stringify(diff),
    nextJson,
    now
  );

  recordAudit(
    row.workflow_id,
    reviewerLabel || 'Domain Expert',
    'specification_edited',
    { specification_id: specId, version: nextVersion, diff },
    correlationId
  );

  return { specificationId: specId, version: nextVersion, specification: validated };
}

export function approveAndResumeWorkflow(
  workflowId: string,
  reviewerLabel: string,
  comments: string,
  correlationId: string = generateCorrelationId()
): { workflowId: string; status: string; resumedFrom: string } {
  const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(workflowId) as
    | { id: string; current_stage: string; status: string }
    | undefined;
  if (!wf) throw new Error(`Workflow ${workflowId} not found`);
  if (
    wf.status !== WorkflowStatus.PAUSED &&
    wf.current_stage !== WorkflowStage.AWAITING_EXPERT_REVIEW
  ) {
    throw new Error(
      `Workflow ${workflowId} cannot be approved from state (${wf.status} / ${wf.current_stage}).`
    );
  }

  const specRow = db
    .prepare('SELECT * FROM specifications WHERE workflow_id = ?')
    .get(workflowId) as
    | { id: string; current_version: number; spec_json: string }
    | undefined;
  if (!specRow) {
    throw new Error(`No specification associated with workflow ${workflowId}`);
  }

  const spec = PaperSpecificationSchema.parse(JSON.parse(specRow.spec_json));
  spec.expert_review_status = ExpertReviewStatus.APPROVED;
  const now = nowIso();
  const approvedJson = JSON.stringify(spec);

  db.prepare(
    'UPDATE specifications SET expert_review_status = ?, spec_json = ?, updated_at = ? WHERE id = ?'
  ).run(ExpertReviewStatus.APPROVED, approvedJson, now, specRow.id);

  db.prepare(
    `INSERT INTO expert_reviews
      (id, workflow_id, specification_id, version_reviewed, reviewer_label, decision, comments, target_stage, created_at)
     VALUES (?, ?, ?, ?, ?, 'approved', ?, NULL, ?)`
  ).run(
    `rev_${crypto.randomBytes(6).toString('hex')}`,
    workflowId,
    specRow.id,
    specRow.current_version,
    reviewerLabel || 'Domain Expert',
    comments || 'Approved for code generation and verification.',
    now
  );

  updateWorkflowState(workflowId, {
    current_stage: WorkflowStage.CODE_GENERATION,
    status: WorkflowStatus.RUNNING,
    resumed_at: now,
    error_message: null,
  });

  recordAudit(
    workflowId,
    reviewerLabel || 'Domain Expert',
    'specification_approved_and_resumed',
    { specification_id: specRow.id, version: specRow.current_version, comments },
    correlationId
  );

  void runPostApprovalPipeline(workflowId, correlationId);

  return {
    workflowId,
    status: WorkflowStatus.RUNNING,
    resumedFrom: WorkflowStage.AWAITING_EXPERT_REVIEW,
  };
}

export function rejectWorkflowWithFeedback(
  workflowId: string,
  reviewerLabel: string,
  comments: string,
  targetStage: string = 'MATHEMATICAL_MODELING',
  correlationId: string = generateCorrelationId()
): { workflowId: string; status: string } {
  const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(workflowId) as
    | { id: string; paper_id: string; status: string }
    | undefined;
  if (!wf) throw new Error(`Workflow ${workflowId} not found`);

  const specRow = db
    .prepare('SELECT * FROM specifications WHERE workflow_id = ?')
    .get(workflowId) as
    | { id: string; current_version: number; spec_json: string }
    | undefined;
  if (!specRow) throw new Error(`Specification not found for workflow ${workflowId}`);

  const now = nowIso();
  db.prepare(
    `INSERT INTO expert_reviews
      (id, workflow_id, specification_id, version_reviewed, reviewer_label, decision, comments, target_stage, created_at)
     VALUES (?, ?, ?, ?, ?, 'rejected', ?, ?, ?)`
  ).run(
    `rev_${crypto.randomBytes(6).toString('hex')}`,
    workflowId,
    specRow.id,
    specRow.current_version,
    reviewerLabel || 'Domain Expert',
    comments,
    targetStage,
    now
  );

  db.prepare('UPDATE specifications SET expert_review_status = ?, updated_at = ? WHERE id = ?').run(
    ExpertReviewStatus.REJECTED,
    now,
    specRow.id
  );

  updateWorkflowState(workflowId, {
    current_stage: WorkflowStage.FEEDBACK_REVISION,
    status: WorkflowStatus.RUNNING,
    error_message: null,
  });

  recordAudit(
    workflowId,
    reviewerLabel || 'Domain Expert',
    'specification_rejected_for_revision',
    { specification_id: specRow.id, version: specRow.current_version, targetStage, comments },
    correlationId
  );

  void runTargetedRevisionPipeline(workflowId, specRow.id, comments, targetStage, correlationId);

  return { workflowId, status: WorkflowStatus.RUNNING };
}

async function runTargetedRevisionPipeline(
  workflowId: string,
  specId: string,
  comments: string,
  targetStage: string,
  correlationId: string
): Promise<void> {
  if (activeExecutions.has(workflowId)) return;
  activeExecutions.add(workflowId);

  try {
    const wf = db.prepare('SELECT paper_id, state_json FROM workflows WHERE id = ?').get(workflowId) as {
      paper_id: string;
      state_json: string;
    };
    const specRow = db.prepare('SELECT spec_json FROM specifications WHERE id = ?').get(specId) as {
      spec_json: string;
    };

    const currentSpec = PaperSpecificationSchema.parse(JSON.parse(specRow.spec_json));
    const extraction = getExtractionForPaper(wf.paper_id);

    const { revisedSpec, changeSummary, usage } = await runFeedbackRevisionAgent(
      currentSpec,
      extraction,
      comments,
      targetStage,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, usage);

    const diff = computeSpecDiff(currentSpec, revisedSpec);
    const now = nowIso();
    const revisedJson = JSON.stringify(revisedSpec);

    db.prepare(
      `UPDATE specifications
       SET current_version = ?, expert_review_status = ?, spec_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(revisedSpec.specification_version, revisedSpec.expert_review_status, revisedJson, now, specId);

    db.prepare(
      `INSERT INTO specification_versions
        (id, specification_id, version, authored_by, author_type, status, change_summary, diff_json, spec_json, created_at)
       VALUES (?, ?, ?, ?, 'ai_revised', ?, ?, ?, ?, ?)`
    ).run(
      `sv_${crypto.randomBytes(6).toString('hex')}`,
      specId,
      revisedSpec.specification_version,
      `FeedbackRevisionAgent (${targetStage})`,
      revisedSpec.expert_review_status,
      changeSummary,
      JSON.stringify(diff),
      revisedJson,
      now
    );

    const state = JSON.parse(wf.state_json) as {
      stage_history: Array<{ stage: string; status: string; timestamp: string }>;
      agent_notes: string[];
    };
    state.stage_history.push({
      stage: WorkflowStage.FEEDBACK_REVISION,
      status: 'completed',
      timestamp: now,
    });
    state.stage_history.push({
      stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
      status: 'paused',
      timestamp: now,
    });
    state.agent_notes.push(`Revised spec to v${revisedSpec.specification_version}: ${changeSummary}`);

    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
      status: WorkflowStatus.PAUSED,
      paused_at: now,
      state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
    });

    recordAudit(
      workflowId,
      'system',
      'specification_revised_and_paused',
      { version: revisedSpec.specification_version, changeSummary },
      correlationId
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.FAILED,
      status: WorkflowStatus.FAILED,
      error_message: msg,
    });
  } finally {
    activeExecutions.delete(workflowId);
  }
}

async function runPostApprovalPipeline(workflowId: string, correlationId: string): Promise<void> {
  if (activeExecutions.has(workflowId)) return;
  activeExecutions.add(workflowId);

  try {
    const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(workflowId) as {
      id: string;
      paper_id: string;
      project_id: string;
      current_stage: string;
      retry_count: number;
      max_retries: number;
      state_json: string;
    };
    const specRow = db
      .prepare('SELECT * FROM specifications WHERE workflow_id = ?')
      .get(workflowId) as { id: string; spec_json: string };
    const approvedSpec = PaperSpecificationSchema.parse(JSON.parse(specRow.spec_json));
    const state = JSON.parse(wf.state_json) as {
      stage_history: Array<{ stage: string; status: string; timestamp: string }>;
      agent_notes: string[];
    };

    // Check if files already exist (for resume from later stages)
    let existingFiles = db
      .prepare('SELECT relative_path, category, content FROM generated_files WHERE workflow_id = ?')
      .all(workflowId) as GeneratedFileItem[];

    let files: GeneratedFileItem[] = existingFiles;

    if (
      files.filter((f) => f.category === 'source').length === 0 ||
      wf.current_stage === WorkflowStage.CODE_GENERATION
    ) {
      updateWorkflowState(workflowId, { current_stage: WorkflowStage.CODE_GENERATION });
      const gen = await runPythonCodeGeneratorAgent(
        approvedSpec,
        wf.project_id,
        workflowId,
        correlationId
      );
      addTokenUsage(workflowId, gen.usage);
      files = gen.files;
      saveGeneratedPackageFiles(wf.project_id, workflowId, files);
      state.stage_history.push({
        stage: WorkflowStage.CODE_GENERATION,
        status: 'completed',
        timestamp: nowIso(),
      });
      state.agent_notes.push(`Generated ${files.length} Python source & config files.`);
    }

    if (
      files.filter((f) => f.category === 'test').length === 0 ||
      wf.current_stage === WorkflowStage.CODE_GENERATION ||
      wf.current_stage === WorkflowStage.TEST_ENGINEERING
    ) {
      updateWorkflowState(workflowId, {
        current_stage: WorkflowStage.TEST_ENGINEERING,
        state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
      });
      const testsGen = await runTestEngineeringAgent(
        approvedSpec,
        files,
        workflowId,
        correlationId
      );
      addTokenUsage(workflowId, testsGen.usage);
      // Merge test files without duplicating
      files = [...files.filter((f) => f.category !== 'test'), ...testsGen.testFiles];
      saveGeneratedPackageFiles(wf.project_id, workflowId, files);
      state.stage_history.push({
        stage: WorkflowStage.TEST_ENGINEERING,
        status: 'completed',
        timestamp: nowIso(),
      });
      state.agent_notes.push(`Generated ${testsGen.testFiles.length} independent test modules.`);
    }

    // Sandbox execution + controlled retry/correction loop
    let lastExecution: SandboxExecutionResult | null = null;
    let attempt = 1;
    let retriesUsed = wf.retry_count;

    while (true) {
      updateWorkflowState(workflowId, {
        current_stage: WorkflowStage.SANDBOX_EXECUTION,
        retry_count: retriesUsed,
        state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
      });

      const execResult = await executePackageInSandbox(files);
      lastExecution = execResult;

      db.prepare(
        `INSERT INTO test_executions
          (id, execution_id, project_id, workflow_id, attempt_number, status, exit_code, runtime_ms,
           passed_count, failed_count, total_count, static_checks_json, test_cases_json,
           example_output, stdout, stderr, resource_usage_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `te_${crypto.randomBytes(6).toString('hex')}`,
        execResult.execution_id,
        wf.project_id,
        workflowId,
        attempt,
        execResult.status,
        execResult.exit_code,
        execResult.runtime_ms,
        execResult.passed_count,
        execResult.failed_count,
        execResult.total_count,
        JSON.stringify(execResult.static_checks),
        JSON.stringify(execResult.test_cases),
        execResult.example_output,
        execResult.stdout,
        execResult.stderr,
        JSON.stringify(execResult.resource_usage),
        nowIso()
      );

      if (execResult.status === 'passed') {
        state.stage_history.push({
          stage: WorkflowStage.SANDBOX_EXECUTION,
          status: 'completed',
          timestamp: nowIso(),
        });
        state.agent_notes.push(
          `Sandbox execution ${execResult.execution_id} passed ${execResult.passed_count}/${execResult.total_count} tests in ${execResult.runtime_ms}ms.`
        );
        break;
      }

      if (retriesUsed >= wf.max_retries) {
        // Exhausted retries -> pause for human expert review with failure evidence
        const pauseTs = nowIso();
        state.stage_history.push({
          stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
          status: 'paused_with_failures',
          timestamp: pauseTs,
        });
        state.agent_notes.push(
          `Sandbox failed after ${retriesUsed} correction retries (${execResult.failed_count} failing tests). Paused for expert inspection.`
        );
        updateWorkflowState(workflowId, {
          current_stage: WorkflowStage.AWAITING_EXPERT_REVIEW,
          status: WorkflowStatus.PAUSED,
          paused_at: pauseTs,
          error_message: `Sandbox tests failed after ${retriesUsed} retries: ${execResult.stderr.slice(0, 300)}`,
          state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
        });
        recordAudit(
          workflowId,
          'system',
          'paused_after_sandbox_failures',
          { execution_id: execResult.execution_id, retriesUsed },
          correlationId
        );
        return;
      }

      retriesUsed += 1;
      attempt += 1;

      updateWorkflowState(workflowId, {
        current_stage: WorkflowStage.FAILURE_ANALYSIS,
        retry_count: retriesUsed,
      });
      updateWorkflowState(workflowId, {
        current_stage: WorkflowStage.CODE_CORRECTION,
      });

      const correction = await runCodeCorrectionAgent(
        approvedSpec,
        files,
        execResult,
        workflowId,
        correlationId
      );
      addTokenUsage(workflowId, correction.usage);
      files = correction.updatedFiles;
      saveGeneratedPackageFiles(wf.project_id, workflowId, files);
      state.agent_notes.push(`Retry ${retriesUsed} code correction: ${correction.diagnosis}`);
    }

    // Stage 6: Independent Research Verification Agent
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.RESEARCH_VERIFICATION,
      state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
    });
    const verificationRes = await runResearchVerificationAgent(
      approvedSpec,
      files,
      lastExecution,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, verificationRes.usage);
    const vReport: VerificationReport = verificationRes.report;

    db.prepare(
      `INSERT INTO verification_reports
        (id, project_id, workflow_id, specification_version, overall_verdict,
         tests_passed, methodology_reproduced, methodology_compliance_score, report_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `ver_${crypto.randomBytes(6).toString('hex')}`,
      wf.project_id,
      workflowId,
      approvedSpec.specification_version,
      vReport.overall_verdict,
      vReport.tests_passed ? 1 : 0,
      vReport.methodology_reproduced ? 1 : 0,
      vReport.methodology_compliance_score,
      JSON.stringify(vReport),
      nowIso()
    );

    state.stage_history.push({
      stage: WorkflowStage.RESEARCH_VERIFICATION,
      status: 'completed',
      timestamp: nowIso(),
    });
    state.agent_notes.push(
      `ResearchVerificationAgent verdict: ${vReport.overall_verdict} (compliance ${Math.round(vReport.methodology_compliance_score * 100)}%).`
    );

    // Stage 7: Documentation & Package Assembly
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.DOCUMENTATION_PACKAGING,
      state_merge: { stage_history: state.stage_history, agent_notes: state.agent_notes },
    });

    const docs = await runDocumentationAgent(
      approvedSpec,
      files,
      lastExecution,
      vReport,
      workflowId,
      correlationId
    );
    addTokenUsage(workflowId, docs.usage);

    const finalFiles: GeneratedFileItem[] = [
      ...files.filter(
        (f) => f.relative_path !== 'docs/implementation_notes.md' && f.relative_path !== 'README.md'
      ),
      { relative_path: 'docs/implementation_notes.md', category: 'docs', content: docs.docsMd },
      { relative_path: 'README.md', category: 'docs', content: docs.readmeMd },
      {
        relative_path: 'paper_specification.json',
        category: 'config',
        content: JSON.stringify(approvedSpec, null, 2),
      },
      {
        relative_path: 'verification_report.json',
        category: 'docs',
        content: JSON.stringify(vReport, null, 2),
      },
    ];

    const packageDir = saveGeneratedPackageFiles(wf.project_id, workflowId, finalFiles);

    const finalReportPayload = {
      project_id: wf.project_id,
      workflow_id: workflowId,
      paper_title: approvedSpec.paper_metadata.title,
      specification_version: approvedSpec.specification_version,
      expert_review_status: approvedSpec.expert_review_status,
      sandbox_execution: {
        execution_id: lastExecution.execution_id,
        passed_count: lastExecution.passed_count,
        total_count: lastExecution.total_count,
        runtime_ms: lastExecution.runtime_ms,
        example_output: lastExecution.example_output,
      },
      verification_report: vReport,
      generated_at: nowIso(),
    };

    db.prepare(
      `INSERT INTO final_reports (id, project_id, workflow_id, package_dir, documentation_md, report_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `rep_${crypto.randomBytes(6).toString('hex')}`,
      wf.project_id,
      workflowId,
      packageDir,
      docs.docsMd,
      JSON.stringify(finalReportPayload),
      nowIso()
    );

    state.stage_history.push({
      stage: WorkflowStage.COMPLETED,
      status: 'completed',
      timestamp: nowIso(),
    });

    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.COMPLETED,
      status: WorkflowStatus.COMPLETED,
      state_merge: {
        package_dir: packageDir,
        stage_history: state.stage_history,
        agent_notes: state.agent_notes,
      },
    });

    recordAudit(
      workflowId,
      'system',
      'workflow_completed',
      {
        project_id: wf.project_id,
        verdict: vReport.overall_verdict,
        tests_passed: lastExecution.passed_count,
      },
      correlationId
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logEvent('error', 'post_approval_pipeline_failed', msg, { workflowId, correlationId });
    updateWorkflowState(workflowId, {
      current_stage: WorkflowStage.FAILED,
      status: WorkflowStatus.FAILED,
      error_message: msg,
    });
    recordAudit(workflowId, 'system', 'workflow_failed', { error: msg }, correlationId);
  } finally {
    activeExecutions.delete(workflowId);
  }
}

export function resumePersistedWorkflow(
  workflowId: string,
  correlationId: string = generateCorrelationId()
): { workflowId: string; stage: string; status: string } {
  const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(workflowId) as
    | {
        id: string;
        current_stage: WorkflowStage;
        status: WorkflowStatus;
      }
    | undefined;
  if (!wf) throw new Error(`Workflow ${workflowId} not found`);

  if (wf.status === WorkflowStatus.COMPLETED) {
    return { workflowId, stage: wf.current_stage, status: wf.status };
  }

  const now = nowIso();
  updateWorkflowState(workflowId, {
    status: WorkflowStatus.RUNNING,
    resumed_at: now,
    error_message: null,
  });
  recordAudit(
    workflowId,
    'system',
    'workflow_resumed_from_persisted_state',
    { stage: wf.current_stage },
    correlationId
  );

  const preReviewStages = new Set<WorkflowStage>([
    WorkflowStage.DOCUMENT_EXTRACTION,
    WorkflowStage.RESEARCH_ANALYSIS,
    WorkflowStage.MATHEMATICAL_MODELING,
    WorkflowStage.ALGORITHM_DESIGN,
  ]);

  if (preReviewStages.has(wf.current_stage)) {
    void runPreReviewPipeline(workflowId, correlationId);
  } else if (wf.current_stage === WorkflowStage.AWAITING_EXPERT_REVIEW) {
    // Check if already approved
    const spec = db
      .prepare('SELECT expert_review_status FROM specifications WHERE workflow_id = ?')
      .get(workflowId) as { expert_review_status: string } | undefined;
    if (spec?.expert_review_status === ExpertReviewStatus.APPROVED) {
      updateWorkflowState(workflowId, { current_stage: WorkflowStage.CODE_GENERATION });
      void runPostApprovalPipeline(workflowId, correlationId);
    } else {
      updateWorkflowState(workflowId, { status: WorkflowStatus.PAUSED });
    }
  } else {
    void runPostApprovalPipeline(workflowId, correlationId);
  }

  return { workflowId, stage: wf.current_stage, status: WorkflowStatus.RUNNING };
}

export function recoverInterruptedWorkflowsOnBoot(): void {
  const interrupted = db
    .prepare("SELECT id, current_stage FROM workflows WHERE status = 'RUNNING'")
    .all() as Array<{ id: string; current_stage: string }>;

  for (const wf of interrupted) {
    logEvent('warn', 'workflow_boot_recovery', `Recovering workflow ${wf.id} from ${wf.current_stage}`, {
      workflowId: wf.id,
      stage: wf.current_stage,
    });
    updateWorkflowState(wf.id, {
      status: WorkflowStatus.PAUSED,
      paused_at: nowIso(),
      error_message: 'Server restarted during background execution. Click Resume Workflow to continue from persisted checkpoint.',
    });
  }
}
