import { createRequire } from 'module';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';

const require = createRequire(import.meta.url);
const archiver = require('archiver') as (
  format: 'zip' | 'tar',
  options?: import('archiver').ArchiverOptions
) => import('archiver').Archiver;
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { db } from '../db/database.js';
import { PaperSpecificationSchema } from '../schemas/paperSpec.js';
import {
  BENCHMARK_PAPERS,
  getEvaluationOverview,
  runSandboxBenchmarkSuite,
} from '../services/evaluationService.js';
import { generateCorrelationId, logEvent } from '../services/logger.js';
import {
  assertSafeUploadPath,
  computeSha256,
  extractPdfDocument,
  MAX_PDF_BYTES,
  validatePdfBuffer,
} from '../services/pdfProcessor.js';
import { generateSamplePaperPdf, SAMPLE_PAPERS } from '../services/samplePapers.js';
import {
  approveAndResumeWorkflow,
  createAndStartAnalysisWorkflow,
  rejectWorkflowWithFeedback,
  resumePersistedWorkflow,
  updateSpecificationAsExpert,
} from '../services/workflowEngine.js';

export const apiV1Router = express.Router();

// Simple sliding-window in-memory rate limiter (120 req/min per IP)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 120) {
    res.status(429).json({
      error: 'rate_limit_exceeded',
      message: 'Too many requests. Please wait before retrying.',
    });
    return;
  }
  next();
}

// Correlation ID + optional API-Key middleware
apiV1Router.use((req: Request, res: Response, next: NextFunction) => {
  const correlationId =
    (req.headers['x-correlation-id'] as string | undefined) || generateCorrelationId();
  res.setHeader('X-Correlation-ID', correlationId);
  (req as Request & { correlationId: string }).correlationId = correlationId;

  const configuredKey = process.env.PAPER2MODULE_API_KEY;
  if (configuredKey && configuredKey.trim() !== '') {
    const provided = req.headers['x-api-key'];
    const isSameOriginBrowser = Boolean(req.headers.referer || req.headers.origin);
    if (!isSameOriginBrowser && provided !== configuredKey) {
      res.status(401).json({
        error: 'unauthorized',
        message: 'Valid X-API-Key header required.',
        correlation_id: correlationId,
      });
      return;
    }
  }
  next();
});

apiV1Router.use(rateLimitMiddleware);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES },
});

function getCorrelationId(req: Request): string {
  return (req as Request & { correlationId?: string }).correlationId ?? generateCorrelationId();
}

async function ingestPdfBuffer(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<{
  paper_id: string;
  project_id: string;
  extraction: Awaited<ReturnType<typeof extractPdfDocument>>;
}> {
  validatePdfBuffer(params.buffer, params.mimeType);
  const sha256 = computeSha256(params.buffer);
  const paperId = `pap_${crypto.randomBytes(6).toString('hex')}`;
  const projectId = `proj_${crypto.randomBytes(5).toString('hex')}`;
  const safeFilename = `${paperId}_${path.basename(params.originalName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const storagePath = assertSafeUploadPath(safeFilename);

  fs.writeFileSync(storagePath, params.buffer);
  const extraction = await extractPdfDocument(params.buffer);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO papers
      (id, project_id, filename, original_name, mime_type, size_bytes, sha256, storage_path, page_count, is_scanned, extraction_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    paperId,
    projectId,
    safeFilename,
    params.originalName,
    params.mimeType || 'application/pdf',
    params.buffer.length,
    sha256,
    storagePath,
    extraction.page_count,
    extraction.is_scanned ? 1 : 0,
    'extracted',
    now
  );

  db.prepare(
    `INSERT INTO document_extractions
      (id, paper_id, page_count, pages_json, tables_json, math_candidates_json, extraction_warnings_json, pdf_metadata_json, extracted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `ext_${crypto.randomBytes(6).toString('hex')}`,
    paperId,
    extraction.page_count,
    JSON.stringify(extraction.pages),
    JSON.stringify(extraction.tables),
    JSON.stringify(extraction.math_candidates),
    JSON.stringify(extraction.extraction_warnings),
    JSON.stringify(extraction.pdf_metadata),
    now
  );

  return { paper_id: paperId, project_id: projectId, extraction };
}

apiV1Router.get('/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get();
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      status: 'healthy',
      database: 'connected',
      python_sandbox: 'python3 -I ready',
      gemini_configured: geminiConfigured,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      status: 'unhealthy',
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

apiV1Router.get('/dashboard', (_req, res) => {
  const papersCount = (db.prepare('SELECT COUNT(*) as c FROM papers').get() as { c: number }).c;
  const workflows = db
    .prepare(
      `SELECT w.*, p.original_name, p.page_count, s.id as specification_id, s.current_version, s.expert_review_status, s.spec_json,
              v.overall_verdict, v.methodology_compliance_score
       FROM workflows w
       JOIN papers p ON w.paper_id = p.id
       LEFT JOIN specifications s ON s.workflow_id = w.id
       LEFT JOIN verification_reports v ON v.workflow_id = w.id
       ORDER BY w.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const formatted = workflows.map((w) => {
    let title = String(w.original_name);
    let domain = 'unassigned';
    if (typeof w.spec_json === 'string') {
      try {
        const parsed = JSON.parse(w.spec_json) as {
          paper_metadata?: { title?: string };
          domain?: string;
        };
        title = parsed.paper_metadata?.title || title;
        domain = parsed.domain || domain;
      } catch {
        // ignore
      }
    }
    return {
      workflow_id: w.id,
      paper_id: w.paper_id,
      project_id: w.project_id,
      title,
      original_name: w.original_name,
      domain,
      page_count: w.page_count,
      current_stage: w.current_stage,
      status: w.status,
      retry_count: w.retry_count,
      specification_id: w.specification_id,
      specification_version: w.current_version ?? 0,
      expert_review_status: w.expert_review_status ?? 'pending',
      overall_verdict: w.overall_verdict ?? null,
      methodology_compliance_score: w.methodology_compliance_score ?? null,
      error_message: w.error_message,
      token_usage: JSON.parse(String(w.token_usage_json || '{}')),
      created_at: w.created_at,
      updated_at: w.updated_at,
    };
  });

  const activeCount = formatted.filter((w) => w.status === 'RUNNING').length;
  const pendingReviewCount = formatted.filter(
    (w) => w.status === 'PAUSED' && w.current_stage === 'AWAITING_EXPERT_REVIEW'
  ).length;
  const completedCount = formatted.filter((w) => w.status === 'COMPLETED').length;
  const failedCount = formatted.filter(
    (w) =>
      w.status === 'FAILED' ||
      w.overall_verdict === 'DISCREPANCIES_FOUND' ||
      w.overall_verdict === 'UNVERIFIED'
  ).length;

  res.json({
    summary: {
      total_projects: papersCount,
      active_workflows: activeCount,
      pending_expert_reviews: pendingReviewCount,
      completed_implementations: completedCount,
      failed_tasks: failedCount,
    },
    workflows: formatted,
  });
});

apiV1Router.get('/samples', (_req, res) => {
  res.json({
    samples: SAMPLE_PAPERS.map(({ id, title, authors, domain, filename, summary, pages }) => ({
      id,
      title,
      authors,
      domain,
      filename,
      summary,
      page_count: pages.length,
    })),
  });
});

apiV1Router.post('/papers/sample', async (req, res) => {
  try {
    const bodySchema = z.object({ sample_id: z.string().min(1) });
    const { sample_id } = bodySchema.parse(req.body);
    const { sample, buffer } = generateSamplePaperPdf(sample_id);
    const result = await ingestPdfBuffer({
      buffer,
      originalName: sample.filename,
      mimeType: 'application/pdf',
    });
    res.status(201).json({
      ...result,
      filename: sample.filename,
      size_bytes: buffer.length,
    });
  } catch (err) {
    res.status(400).json({
      error: 'sample_ingest_failed',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

apiV1Router.post('/papers/upload', upload.single('file'), async (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    if (!req.file) {
      res.status(400).json({
        error: 'missing_file',
        message: 'Upload a PDF file using multipart field "file".',
        correlation_id: correlationId,
      });
      return;
    }

    const result = await ingestPdfBuffer({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    logEvent('info', 'paper_uploaded', `Uploaded and extracted ${req.file.originalname}`, {
      correlationId,
    });

    res.status(201).json({
      ...result,
      filename: req.file.originalname,
      size_bytes: req.file.size,
      correlation_id: correlationId,
    });
  } catch (err) {
    res.status(400).json({
      error: 'pdf_upload_error',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.get('/papers', (_req, res) => {
  const rows = db.prepare('SELECT * FROM papers ORDER BY created_at DESC').all();
  res.json({ papers: rows });
});

apiV1Router.get('/papers/:paper_id', (req, res) => {
  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(req.params.paper_id);
  if (!paper) {
    res.status(404).json({ error: 'not_found', message: 'Paper not found.' });
    return;
  }
  const extraction = db
    .prepare('SELECT * FROM document_extractions WHERE paper_id = ?')
    .get(req.params.paper_id) as Record<string, unknown> | undefined;

  res.json({
    paper,
    extraction: extraction
      ? {
          page_count: extraction.page_count,
          pages: JSON.parse(String(extraction.pages_json)),
          tables: JSON.parse(String(extraction.tables_json)),
          math_candidates: JSON.parse(String(extraction.math_candidates_json)),
          extraction_warnings: JSON.parse(String(extraction.extraction_warnings_json)),
          pdf_metadata: JSON.parse(String(extraction.pdf_metadata_json)),
          extracted_at: extraction.extracted_at,
        }
      : null,
  });
});

apiV1Router.post('/papers/:paper_id/analyze', (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const started = createAndStartAnalysisWorkflow(
      req.params.paper_id,
      idempotencyKey,
      correlationId
    );
    res.status(202).json({
      ...started,
      correlation_id: correlationId,
    });
  } catch (err) {
    res.status(404).json({
      error: 'analyze_failed',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.get('/workflows', (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 25) || 25, 100);
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0);
  const rows = db
    .prepare('SELECT * FROM workflows ORDER BY updated_at DESC LIMIT ? OFFSET ?')
    .all(limit, offset);
  const total = (db.prepare('SELECT COUNT(*) as c FROM workflows').get() as { c: number }).c;
  res.json({ total, limit, offset, workflows: rows });
});

apiV1Router.get('/workflows/:workflow_id/status', (req, res) => {
  const wf = db
    .prepare(
      'SELECT id, project_id, current_stage, status, retry_count, max_retries, paused_at, resumed_at, error_message, token_usage_json, updated_at FROM workflows WHERE id = ?'
    )
    .get(req.params.workflow_id) as Record<string, unknown> | undefined;
  if (!wf) {
    res.status(404).json({ error: 'not_found', message: 'Workflow not found.' });
    return;
  }
  res.json({
    ...wf,
    token_usage: JSON.parse(String(wf.token_usage_json || '{}')),
  });
});

apiV1Router.get('/workflows/:workflow_id', (req, res) => {
  const wf = db.prepare('SELECT * FROM workflows WHERE id = ?').get(req.params.workflow_id) as
    | Record<string, unknown>
    | undefined;
  if (!wf) {
    res.status(404).json({ error: 'not_found', message: 'Workflow not found.' });
    return;
  }

  const paper = db.prepare('SELECT * FROM papers WHERE id = ?').get(wf.paper_id);
  const extractionRow = db
    .prepare('SELECT * FROM document_extractions WHERE paper_id = ?')
    .get(wf.paper_id) as Record<string, unknown> | undefined;
  const specRow = db
    .prepare('SELECT * FROM specifications WHERE workflow_id = ?')
    .get(wf.id) as Record<string, unknown> | undefined;

  const versions = specRow
    ? (
        db
          .prepare('SELECT * FROM specification_versions WHERE specification_id = ? ORDER BY version DESC')
          .all(specRow.id) as Array<Record<string, unknown>>
      ).map((v) => ({
        ...v,
        diff: JSON.parse(String(v.diff_json)),
        specification: JSON.parse(String(v.spec_json)),
      }))
    : [];

  const reviews = db
    .prepare('SELECT * FROM expert_reviews WHERE workflow_id = ? ORDER BY created_at DESC')
    .all(wf.id);

  const files = db
    .prepare('SELECT id, relative_path, category, sha256, created_at FROM generated_files WHERE workflow_id = ? ORDER BY relative_path')
    .all(wf.id);

  const executions = (
    db
      .prepare('SELECT * FROM test_executions WHERE workflow_id = ? ORDER BY created_at DESC')
      .all(wf.id) as Array<Record<string, unknown>>
  ).map((e) => ({
    ...e,
    static_checks: JSON.parse(String(e.static_checks_json)),
    test_cases: JSON.parse(String(e.test_cases_json)),
    resource_usage: JSON.parse(String(e.resource_usage_json)),
  }));

  const verificationRow = db
    .prepare('SELECT * FROM verification_reports WHERE workflow_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(wf.id) as Record<string, unknown> | undefined;

  const finalReportRow = db
    .prepare('SELECT * FROM final_reports WHERE workflow_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(wf.id) as Record<string, unknown> | undefined;

  const audit = (
    db
      .prepare('SELECT * FROM audit_trail WHERE workflow_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(wf.id) as Array<Record<string, unknown>>
  ).map((a) => ({
    ...a,
    details: JSON.parse(String(a.details_json)),
  }));

  res.json({
    workflow: {
      ...wf,
      state: JSON.parse(String(wf.state_json)),
      token_usage: JSON.parse(String(wf.token_usage_json || '{}')),
    },
    paper,
    extraction: extractionRow
      ? {
          page_count: extractionRow.page_count,
          pages: JSON.parse(String(extractionRow.pages_json)),
          tables: JSON.parse(String(extractionRow.tables_json)),
          math_candidates: JSON.parse(String(extractionRow.math_candidates_json)),
          extraction_warnings: JSON.parse(String(extractionRow.extraction_warnings_json)),
          pdf_metadata: JSON.parse(String(extractionRow.pdf_metadata_json)),
        }
      : null,
    specification: specRow
      ? {
          id: specRow.id,
          current_version: specRow.current_version,
          expert_review_status: specRow.expert_review_status,
          data: JSON.parse(String(specRow.spec_json)),
          ai_baseline: JSON.parse(String(specRow.ai_baseline_json)),
          updated_at: specRow.updated_at,
        }
      : null,
    specification_versions: versions,
    expert_reviews: reviews,
    generated_files: files,
    test_executions: executions,
    verification_report: verificationRow
      ? {
          ...verificationRow,
          data: JSON.parse(String(verificationRow.report_json)),
        }
      : null,
    final_report: finalReportRow
      ? {
          id: finalReportRow.id,
          package_dir: finalReportRow.package_dir,
          documentation_md: finalReportRow.documentation_md,
          report: JSON.parse(String(finalReportRow.report_json)),
          created_at: finalReportRow.created_at,
        }
      : null,
    audit_trail: audit,
  });
});

apiV1Router.get('/specifications/:specification_id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM specifications WHERE id = ?')
    .get(req.params.specification_id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'not_found', message: 'Specification not found.' });
    return;
  }
  const versions = db
    .prepare('SELECT * FROM specification_versions WHERE specification_id = ? ORDER BY version DESC')
    .all(req.params.specification_id);
  res.json({
    id: row.id,
    workflow_id: row.workflow_id,
    current_version: row.current_version,
    expert_review_status: row.expert_review_status,
    specification: JSON.parse(String(row.spec_json)),
    versions,
  });
});

apiV1Router.put('/specifications/:specification_id', (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    const schema = z.object({
      specification: PaperSpecificationSchema,
      reviewer_label: z.string().min(1).default('Domain Expert'),
      change_summary: z.string().default('Expert edit'),
    });
    const parsed = schema.parse(req.body);
    const updated = updateSpecificationAsExpert(
      req.params.specification_id,
      parsed.specification,
      parsed.reviewer_label,
      parsed.change_summary,
      correlationId
    );
    res.json({ ...updated, correlation_id: correlationId });
  } catch (err) {
    res.status(400).json({
      error: 'specification_validation_error',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.post('/workflows/:workflow_id/approve', (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    const body = z
      .object({
        reviewer_label: z.string().default('Domain Expert'),
        comments: z.string().default('Approved for implementation.'),
      })
      .parse(req.body ?? {});
    const result = approveAndResumeWorkflow(
      req.params.workflow_id,
      body.reviewer_label,
      body.comments,
      correlationId
    );
    res.json({ ...result, correlation_id: correlationId });
  } catch (err) {
    res.status(400).json({
      error: 'approve_failed',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.post('/workflows/:workflow_id/reject', (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    const body = z
      .object({
        reviewer_label: z.string().default('Domain Expert'),
        comments: z.string().min(3, 'Provide concrete feedback comments when rejecting.'),
        target_stage: z.string().default('MATHEMATICAL_MODELING'),
      })
      .parse(req.body);
    const result = rejectWorkflowWithFeedback(
      req.params.workflow_id,
      body.reviewer_label,
      body.comments,
      body.target_stage,
      correlationId
    );
    res.json({ ...result, correlation_id: correlationId });
  } catch (err) {
    res.status(400).json({
      error: 'reject_failed',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.post('/workflows/:workflow_id/resume', (req, res) => {
  const correlationId = getCorrelationId(req);
  try {
    const result = resumePersistedWorkflow(req.params.workflow_id, correlationId);
    res.json({ ...result, correlation_id: correlationId });
  } catch (err) {
    res.status(400).json({
      error: 'resume_failed',
      message: err instanceof Error ? err.message : String(err),
      correlation_id: correlationId,
    });
  }
});

apiV1Router.get('/projects/:project_id/files', (req, res) => {
  const files = db
    .prepare(
      'SELECT id, relative_path, category, content, sha256, created_at FROM generated_files WHERE project_id = ? ORDER BY relative_path'
    )
    .all(req.params.project_id);
  res.json({ project_id: req.params.project_id, files });
});

apiV1Router.get('/projects/:project_id/tests', (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 20) || 20, 100);
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0);
  const rows = (
    db
      .prepare(
        'SELECT * FROM test_executions WHERE project_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
      )
      .all(req.params.project_id, limit, offset) as Array<Record<string, unknown>>
  ).map((e) => ({
    ...e,
    static_checks: JSON.parse(String(e.static_checks_json)),
    test_cases: JSON.parse(String(e.test_cases_json)),
    resource_usage: JSON.parse(String(e.resource_usage_json)),
  }));
  res.json({ project_id: req.params.project_id, executions: rows });
});

apiV1Router.get('/projects/:project_id/report', (req, res) => {
  const report = db
    .prepare('SELECT * FROM final_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(req.params.project_id) as Record<string, unknown> | undefined;
  const verification = db
    .prepare('SELECT * FROM verification_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(req.params.project_id) as Record<string, unknown> | undefined;

  if (!report && !verification) {
    res.status(404).json({ error: 'not_found', message: 'No report available for this project yet.' });
    return;
  }

  res.json({
    project_id: req.params.project_id,
    verification: verification ? JSON.parse(String(verification.report_json)) : null,
    final_report: report ? JSON.parse(String(report.report_json)) : null,
    documentation_md: report?.documentation_md ?? null,
  });
});

apiV1Router.get('/projects/:project_id/download', (req, res) => {
  const projectId = req.params.project_id;
  const artifact = String(req.query.artifact ?? 'package_zip');

  if (artifact === 'specification') {
    const wf = db
      .prepare('SELECT id FROM workflows WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(projectId) as { id: string } | undefined;
    const spec = wf
      ? (db.prepare('SELECT spec_json FROM specifications WHERE workflow_id = ?').get(wf.id) as
          | { spec_json: string }
          | undefined)
      : undefined;
    if (!spec) {
      res.status(404).json({ error: 'not_found', message: 'Specification not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="paper_${projectId}_specification.json"`);
    res.send(JSON.stringify(JSON.parse(spec.spec_json), null, 2));
    return;
  }

  if (artifact === 'verification') {
    const ver = db
      .prepare('SELECT report_json FROM verification_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(projectId) as { report_json: string } | undefined;
    if (!ver) {
      res.status(404).json({ error: 'not_found', message: 'Verification report not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="paper_${projectId}_verification.json"`);
    res.send(JSON.stringify(JSON.parse(ver.report_json), null, 2));
    return;
  }

  if (artifact === 'tests') {
    const tests = db
      .prepare('SELECT * FROM test_executions WHERE project_id = ? ORDER BY created_at DESC')
      .all(projectId);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="paper_${projectId}_tests.json"`);
    res.send(JSON.stringify(tests, null, 2));
    return;
  }

  if (artifact === 'documentation') {
    const rep = db
      .prepare('SELECT documentation_md FROM final_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(projectId) as { documentation_md: string } | undefined;
    if (!rep) {
      res.status(404).json({ error: 'not_found', message: 'Documentation not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="paper_${projectId}_notes.md"`);
    res.send(rep.documentation_md);
    return;
  }

  // Default: stream complete ZIP archive of generated Python package + reports
  const files = db
    .prepare('SELECT relative_path, content FROM generated_files WHERE project_id = ?')
    .all(projectId) as Array<{ relative_path: string; content: string }>;

  if (files.length === 0) {
    res.status(404).json({ error: 'not_found', message: 'No generated package files found.' });
    return;
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="paper_${projectId}_package.zip"`);

  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    res.status(500).end(err.message);
  });
  archive.pipe(res);

  for (const f of files) {
    archive.append(f.content, { name: `paper_${projectId}/${f.relative_path}` });
  }
  void archive.finalize();
});

apiV1Router.get('/evaluation', (_req, res) => {
  res.json({
    dataset: BENCHMARK_PAPERS.map(
      ({ id, title, domain, license, reference_source, expected_equations, expected_variables, expected_assumptions }) => ({
        id,
        title,
        domain,
        license,
        reference_source,
        expected_equations,
        expected_variables,
        expected_assumptions,
      })
    ),
    overview: getEvaluationOverview(),
  });
});

apiV1Router.post('/evaluation/run', async (req, res) => {
  try {
    const body = z
      .object({
        mode: z
          .enum([
            'reference_sandbox_suite',
            'full_multi_agent',
            'baseline_single_agent',
            'ablation_no_human_review',
            'ablation_no_verification',
          ])
          .default('reference_sandbox_suite'),
      })
      .parse(req.body ?? {});

    const run = await runSandboxBenchmarkSuite(body.mode);
    res.status(201).json(run);
  } catch (err) {
    res.status(400).json({
      error: 'evaluation_failed',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

apiV1Router.get('/evaluation/export', (req, res) => {
  const format = String(req.query.format ?? 'json');
  const overview = getEvaluationOverview();

  if (format === 'csv') {
    const headers = [
      'run_id',
      'run_name',
      'mode',
      'dataset_count',
      'doc_extraction_accuracy',
      'sandbox_pass_rate',
      'unit_test_pass_rate',
      'avg_runtime_ms',
      'created_at',
    ];
    const lines = [headers.join(',')];
    for (const r of overview.recorded_runs) {
      lines.push(
        [
          r.id,
          `"${r.run_name.replace(/"/g, '""')}"`,
          r.mode,
          r.dataset_count,
          r.metrics.document_extraction_accuracy ?? 'N/A',
          r.metrics.sandbox_execution_pass_rate ?? 'N/A',
          r.metrics.unit_test_pass_rate ?? 'N/A',
          r.metrics.avg_benchmark_runtime_ms ?? 'N/A',
          r.created_at,
        ].join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="paper2module_benchmark_report.csv"');
    res.send(lines.join('\n'));
    return;
  }

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="paper2module_benchmark_report.json"');
  res.send(JSON.stringify(overview, null, 2));
});
