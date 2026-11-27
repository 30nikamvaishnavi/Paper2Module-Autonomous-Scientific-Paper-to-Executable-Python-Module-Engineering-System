import React, { useEffect, useState } from 'react';
import { Download, Play } from 'lucide-react';
import { api } from '../services/apiClient';
import type { EvaluationDatasetItem } from '../types/paper2module';

export function EvaluationView() {
  const [dataset, setDataset] = useState<EvaluationDatasetItem[]>([]);
  const [overview, setOverview] = useState<{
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
  } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await api.getEvaluation();
    setDataset(res.dataset);
    setOverview(res.overview);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleRunSuite() {
    setRunning(true);
    setError(null);
    try {
      await api.runEvaluationSuite('reference_sandbox_suite');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Evaluation &amp; Benchmark Suite
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            10-paper scientific benchmark dataset spanning quantitative finance, PDEs, numerical optimization, and statistical algorithms. Metrics are computed strictly from real executions; unmeasured ablations are explicitly reported as not yet measured.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/api/v1/evaluation/export?format=csv"
            download
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <a
            href="/api/v1/evaluation/export?format=json"
            download
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </a>
          <button
            disabled={running}
            onClick={() => void handleRunSuite()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running 10-Paper Sandbox Suite...' : 'Run 10-Paper Sandbox Benchmark'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Live Measured Platform Metrics */}
      {overview && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Live Platform Telemetry &amp; Recorded Metrics
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {Object.entries(overview.live_platform_metrics).map(([k, v]) => (
              <div key={k} className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500">{k.replace(/_/g, ' ')}</div>
                <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {String(v)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recorded Benchmark Runs */}
      {overview && overview.recorded_runs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Executed Benchmark Runs ({overview.recorded_runs.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {overview.recorded_runs.map((run) => (
              <div key={run.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {run.run_name} <span className="font-mono text-xs text-slate-500">({run.id})</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {new Date(run.created_at).toLocaleString()}
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
                  {Object.entries(run.metrics).map(([k, v]) => (
                    <div key={k} className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                      <div className="text-slate-500">{k}</div>
                      <div className="mt-0.5 font-semibold text-slate-900">{String(v)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10-Paper Evaluation Dataset Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Open-Access Scientific Benchmark Dataset ({dataset.length} Problems)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-4">Benchmark Title</th>
                <th className="py-2.5 px-4">Domain</th>
                <th className="py-2.5 px-4">Reference Source</th>
                <th className="py-2.5 px-4 text-right">Equations</th>
                <th className="py-2.5 px-4 text-right">Variables</th>
                <th className="py-2.5 px-4 text-right">Assumptions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {dataset.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{item.title}</td>
                  <td className="py-2.5 px-4 text-slate-600">{item.domain.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 px-4 text-slate-600">{item.reference_source}</td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">
                    {item.expected_equations}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">
                    {item.expected_variables}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right tabular-nums">
                    {item.expected_assumptions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
