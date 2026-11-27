import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
  : path.join(DATA_DIR, 'paper2module.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 0,
      is_scanned INTEGER NOT NULL DEFAULT 0,
      extraction_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_extractions (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL UNIQUE,
      page_count INTEGER NOT NULL,
      pages_json TEXT NOT NULL,
      tables_json TEXT NOT NULL,
      math_candidates_json TEXT NOT NULL,
      extraction_warnings_json TEXT NOT NULL,
      pdf_metadata_json TEXT NOT NULL,
      extracted_at TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workflows (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      current_stage TEXT NOT NULL,
      status TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 2,
      paused_at TEXT,
      resumed_at TEXT,
      error_message TEXT,
      state_json TEXT NOT NULL,
      idempotency_key TEXT,
      token_usage_json TEXT NOT NULL DEFAULT '{"prompt_tokens":0,"output_tokens":0,"total_tokens":0}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS specifications (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      paper_id TEXT NOT NULL,
      current_version INTEGER NOT NULL DEFAULT 1,
      expert_review_status TEXT NOT NULL,
      spec_json TEXT NOT NULL,
      ai_baseline_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS specification_versions (
      id TEXT PRIMARY KEY,
      specification_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      authored_by TEXT NOT NULL,
      author_type TEXT NOT NULL,
      status TEXT NOT NULL,
      change_summary TEXT NOT NULL,
      diff_json TEXT NOT NULL,
      spec_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (specification_id) REFERENCES specifications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expert_reviews (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      specification_id TEXT NOT NULL,
      version_reviewed INTEGER NOT NULL,
      reviewer_label TEXT NOT NULL,
      decision TEXT NOT NULL,
      comments TEXT NOT NULL,
      target_stage TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE,
      FOREIGN KEY (specification_id) REFERENCES specifications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS generated_files (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_executions (
      id TEXT PRIMARY KEY,
      execution_id TEXT NOT NULL UNIQUE,
      project_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      attempt_number INTEGER NOT NULL,
      status TEXT NOT NULL,
      exit_code INTEGER NOT NULL,
      runtime_ms INTEGER NOT NULL,
      passed_count INTEGER NOT NULL,
      failed_count INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      static_checks_json TEXT NOT NULL,
      test_cases_json TEXT NOT NULL,
      example_output TEXT NOT NULL,
      stdout TEXT NOT NULL,
      stderr TEXT NOT NULL,
      resource_usage_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verification_reports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      specification_version INTEGER NOT NULL,
      overall_verdict TEXT NOT NULL,
      tests_passed INTEGER NOT NULL,
      methodology_reproduced INTEGER NOT NULL,
      methodology_compliance_score REAL NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS final_reports (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      package_dir TEXT NOT NULL,
      documentation_md TEXT NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_trail (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS evaluation_runs (
      id TEXT PRIMARY KEY,
      run_name TEXT NOT NULL,
      mode TEXT NOT NULL,
      dataset_count INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      results_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workflows_paper ON workflows(paper_id);
    CREATE INDEX IF NOT EXISTS idx_workflows_status ON workflows(status);
    CREATE INDEX IF NOT EXISTS idx_specs_workflow ON specifications(workflow_id);
    CREATE INDEX IF NOT EXISTS idx_genfiles_project ON generated_files(project_id);
    CREATE INDEX IF NOT EXISTS idx_tests_project ON test_executions(project_id);
    CREATE INDEX IF NOT EXISTS idx_audit_workflow ON audit_trail(workflow_id);
  `);
}

export function getDbPath(): string {
  return DB_PATH;
}
