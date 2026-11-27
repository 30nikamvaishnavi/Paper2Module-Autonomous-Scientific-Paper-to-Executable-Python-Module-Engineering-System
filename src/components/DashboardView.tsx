import React, { useMemo, useState } from 'react';
import { ArrowRight, Play, Search } from 'lucide-react';
import type { DashboardSummary, NavTab, WorkflowSummaryItem } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface DashboardViewProps {
  summary: DashboardSummary;
  workflows: WorkflowSummaryItem[];
  selectedWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string, navigateTo?: NavTab) => void;
  onResumeWorkflow: (workflowId: string) => Promise<void>;
  onNavigate: (tab: NavTab) => void;
  loading: boolean;
}

export function DashboardView({
  summary,
  workflows,
  selectedWorkflowId,
  onSelectWorkflow,
  onResumeWorkflow,
  onNavigate,
  loading,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'paused' | 'running' | 'completed' | 'failed'>('all');

  const filtered = useMemo(() => {
    return workflows.filter((w) => {
      const matchesText =
        w.title.toLowerCase().includes(search.toLowerCase()) ||
        w.project_id.toLowerCase().includes(search.toLowerCase()) ||
        w.domain.toLowerCase().includes(search.toLowerCase());
      if (!matchesText) return false;
      if (filter === 'paused') return w.status === 'PAUSED';
      if (filter === 'running') return w.status === 'RUNNING';
      if (filter === 'completed') return w.status === 'COMPLETED';
      if (filter === 'failed')
        return (
          w.status === 'FAILED' ||
          w.overall_verdict === 'DISCREPANCIES_FOUND' ||
          w.overall_verdict === 'UNVERIFIED'
        );
      return true;
    });
  }, [workflows, search, filter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            Engineering Pipeline Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Monitor active multi-agent paper conversions, persisted expert review checkpoints, and isolated verification runs.
          </p>
        </div>
        <button
          onClick={() => onNavigate('upload')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Upload Research Paper
        </button>
      </div>

      {/* 5-column KPI strip with single hairline border and tabular numerals */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Total Research Projects</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary.total_projects}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Active Workflows</div>
          <div className="mt-2 text-2xl font-semibold text-blue-700 font-mono tabular-nums">
            {summary.active_workflows}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Pending Expert Reviews</div>
          <div className="mt-2 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
            {summary.pending_expert_reviews}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Completed Modules</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {summary.completed_implementations}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Failed / Discrepancies</div>
          <div className="mt-2 text-2xl font-semibold text-red-700 font-mono tabular-nums">
            {summary.failed_tasks}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          {(
            [
              ['all', 'All Projects'],
              ['paused', 'Pending Review'],
              ['running', 'Running'],
              ['completed', 'Completed'],
              ['failed', 'Failed'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, domain, or ID"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {/* Workflows Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading && workflows.length === 0 ? (
          <div className="p-8 space-y-3">
            <div className="h-6 bg-slate-100 rounded animate-pulse" />
            <div className="h-6 bg-slate-100 rounded animate-pulse" />
            <div className="h-6 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              {workflows.length === 0
                ? 'No paper engineering workflows yet'
                : 'No workflows match the active filter'}
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              Upload an academic PDF or ingest one of the built-in benchmark papers to run the 7-agent Paper2Module pipeline.
            </p>
            <div className="mt-5">
              <button
                onClick={() => onNavigate('upload')}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
              >
                Upload First Research Paper
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Paper &amp; Project</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4">Workflow Status</th>
                  <th className="py-3 px-4">Spec</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((wf) => {
                  const isSelected = wf.workflow_id === selectedWorkflowId;
                  return (
                    <tr
                      key={wf.workflow_id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isSelected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 truncate">{wf.title}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {wf.project_id} · {wf.page_count} pages
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {wf.domain.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-700 whitespace-nowrap">
                        {wf.current_stage}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusLabel status={wf.status} />
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {wf.specification_version > 0 ? `v${wf.specification_version} · ${wf.expert_review_status}` : 'Pending'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {wf.overall_verdict ? (
                          <StatusLabel status={wf.overall_verdict} />
                        ) : (
                          <span className="text-xs text-slate-400">Not run</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {wf.status === 'PAUSED' && wf.current_stage === 'AWAITING_EXPERT_REVIEW' && (
                            <button
                              onClick={() => onSelectWorkflow(wf.workflow_id, 'review')}
                              className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              Review Spec
                            </button>
                          )}
                          {wf.status === 'PAUSED' && wf.current_stage !== 'AWAITING_EXPERT_REVIEW' && (
                            <button
                              onClick={() => void onResumeWorkflow(wf.workflow_id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              Resume
                            </button>
                          )}
                          <button
                            onClick={() =>
                              onSelectWorkflow(
                                wf.workflow_id,
                                wf.status === 'COMPLETED' ? 'package' : 'analysis'
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            Inspect
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
