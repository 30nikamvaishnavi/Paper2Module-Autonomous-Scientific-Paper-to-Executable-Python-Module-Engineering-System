import type {
  DashboardSummary,
  EvaluationDatasetItem,
  PaperSpecification,
  SamplePaperItem,
  WorkflowDetailPayload,
  WorkflowSummaryItem,
} from '../types/paper2module';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected response from ${url}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    const errObj = parsed as { message?: string; error?: string };
    throw new Error(errObj.message || errObj.error || `Request failed (${res.status})`);
  }
  return parsed as T;
}

export const api = {
  getHealth: () =>
    requestJson<{
      status: string;
      database: string;
      python_sandbox: string;
      gemini_configured: boolean;
      timestamp: string;
    }>('/api/v1/health'),

  getDashboard: () =>
    requestJson<{ summary: DashboardSummary; workflows: WorkflowSummaryItem[] }>(
      '/api/v1/dashboard'
    ),

  getSamples: () => requestJson<{ samples: SamplePaperItem[] }>('/api/v1/samples'),

  ingestSamplePaper: (sampleId: string) =>
    requestJson<{
      paper_id: string;
      project_id: string;
      filename: string;
      size_bytes: number;
      extraction: WorkflowDetailPayload['extraction'];
    }>('/api/v1/papers/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sample_id: sampleId }),
    }),

  uploadPdf: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return requestJson<{
      paper_id: string;
      project_id: string;
      filename: string;
      size_bytes: number;
      extraction: WorkflowDetailPayload['extraction'];
    }>('/api/v1/papers/upload', {
      method: 'POST',
      body: form,
    });
  },

  analyzePaper: (paperId: string) =>
    requestJson<{ workflowId: string; projectId: string; status: string }>(
      `/api/v1/papers/${encodeURIComponent(paperId)}/analyze`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `analyze-${paperId}`,
        },
      }
    ),

  getWorkflowDetail: (workflowId: string) =>
    requestJson<WorkflowDetailPayload>(`/api/v1/workflows/${encodeURIComponent(workflowId)}`),

  saveSpecificationRevision: (
    specId: string,
    specification: PaperSpecification,
    reviewerLabel: string,
    changeSummary: string
  ) =>
    requestJson<{ specificationId: string; version: number; specification: PaperSpecification }>(
      `/api/v1/specifications/${encodeURIComponent(specId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          specification,
          reviewer_label: reviewerLabel,
          change_summary: changeSummary,
        }),
      }
    ),

  approveWorkflow: (workflowId: string, reviewerLabel: string, comments: string) =>
    requestJson<{ workflowId: string; status: string; resumedFrom: string }>(
      `/api/v1/workflows/${encodeURIComponent(workflowId)}/approve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer_label: reviewerLabel, comments }),
      }
    ),

  rejectWorkflow: (
    workflowId: string,
    reviewerLabel: string,
    comments: string,
    targetStage: string
  ) =>
    requestJson<{ workflowId: string; status: string }>(
      `/api/v1/workflows/${encodeURIComponent(workflowId)}/reject`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewer_label: reviewerLabel,
          comments,
          target_stage: targetStage,
        }),
      }
    ),

  resumeWorkflow: (workflowId: string) =>
    requestJson<{ workflowId: string; stage: string; status: string }>(
      `/api/v1/workflows/${encodeURIComponent(workflowId)}/resume`,
      { method: 'POST' }
    ),

  getProjectFiles: (projectId: string) =>
    requestJson<{
      project_id: string;
      files: Array<{
        id: string;
        relative_path: string;
        category: string;
        content: string;
        sha256: string;
        created_at: string;
      }>;
    }>(`/api/v1/projects/${encodeURIComponent(projectId)}/files`),

  getEvaluation: () =>
    requestJson<{
      dataset: EvaluationDatasetItem[];
      overview: {
        dataset_size: number;
        live_workflows_measured: number;
        recorded_runs: Array<{
          id: string;
          run_name: string;
          mode: string;
          dataset_count: number;
          metrics: Record<string, number | string | null>;
          results: Array<Record<string, unknown>>;
          created_at: string;
        }>;
        live_platform_metrics: Record<string, number | string>;
      };
    }>('/api/v1/evaluation'),

  runEvaluationSuite: (mode: string) =>
    requestJson<{ id: string; run_name: string }>('/api/v1/evaluation/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    }),
};
