import React from 'react';
import type { NavTab, WorkflowDetailPayload } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface TestingSandboxViewProps {
  detail: WorkflowDetailPayload | null;
  onNavigate: (tab: NavTab) => void;
}

export function TestingSandboxView({ detail, onNavigate }: TestingSandboxViewProps) {
  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No Workflow Selected</h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a workflow from the Dashboard to inspect isolated Python sandbox executions.
        </p>
      </div>
    );
  }

  const executions = detail.test_executions;
  const latest = executions[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Isolated Sandbox Testing &amp; Static Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generated Python modules execute inside an isolated <code className="text-xs">python3 -I</code> runtime with scrubbed environment variables, AST import restrictions, and memory/CPU resource limits.
          </p>
        </div>
        <button
          onClick={() => onNavigate('verification')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          View Research Verification
        </button>
      </div>

      {!latest ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
          No sandbox test executions recorded for this workflow yet.
        </div>
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-4">
              <div className="text-xs text-slate-500">Latest Execution</div>
              <div className="mt-1.5">
                <StatusLabel status={latest.status} />
              </div>
              <div className="mt-1 text-xs font-mono text-slate-500">{latest.execution_id}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Tests Passed</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-700">
                {latest.passed_count} / {latest.total_count}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Runtime</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
                {latest.runtime_ms} ms
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">AST &amp; Security Scan</div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">
                {latest.static_checks.syntax_valid && latest.static_checks.security_scan_passed
                  ? 'Passed'
                  : 'Violations Found'}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500">Correction Retries</div>
              <div className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
                {executions.length - 1}
              </div>
            </div>
          </div>

          {/* Static Checks & Resource Isolation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">
                Level 1 Static &amp; Security Checks
              </h2>
              <div className="text-xs space-y-1.5 text-slate-700">
                <div>
                  Syntax AST Check:{' '}
                  <strong className={latest.static_checks.syntax_valid ? 'text-emerald-700' : 'text-red-700'}>
                    {latest.static_checks.syntax_valid ? 'Valid Python 3.11 AST' : 'Syntax Errors'}
                  </strong>
                </div>
                <div>
                  Import &amp; Builtin Sandbox Audit:{' '}
                  <strong className={latest.static_checks.security_scan_passed ? 'text-emerald-700' : 'text-red-700'}>
                    {latest.static_checks.security_scan_passed ? 'No forbidden calls or secrets' : 'Blocked'}
                  </strong>
                </div>
                <div className="font-mono text-slate-500">
                  Imports detected: {latest.static_checks.imports_detected.join(', ') || 'None'}
                </div>
                {latest.static_checks.ruff_style_warnings.length > 0 && (
                  <div className="text-amber-700">
                    Style warnings: {latest.static_checks.ruff_style_warnings.length}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Sandbox Isolation Profile</h2>
              <div className="text-xs font-mono text-slate-700 space-y-1">
                <div>Mode: {latest.resource_usage.isolation_mode}</div>
                <div>Memory Limit: {latest.resource_usage.memory_limit_mb} MB</div>
                <div>Timeout Limit: {latest.resource_usage.timeout_ms} ms</div>
                <div>Network Disabled: {String(latest.resource_usage.network_disabled)}</div>
                <div>Platform Secrets Scrubbed: {String(latest.resource_usage.env_scrubbed)}</div>
              </div>
            </div>
          </div>

          {/* Individual Test Cases Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Unit, Property-Based &amp; Edge-Case Test Results ({latest.test_cases.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Test Case</th>
                    <th className="py-2.5 px-4">Module / Class</th>
                    <th className="py-2.5 px-4">Result</th>
                    <th className="py-2.5 px-4 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {latest.test_cases.map((tc, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-900">
                        <div>{tc.name}</div>
                        {tc.message && (
                          <pre className="mt-1 p-2 bg-red-50 text-red-800 rounded whitespace-pre-wrap">
                            {tc.message}
                          </pre>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{tc.classname}</td>
                      <td className="py-2.5 px-4">
                        <StatusLabel status={tc.status} />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right tabular-nums text-slate-600">
                        {tc.duration_ms.toFixed(2)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reproducible Example & Raw Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Reproducible Example Execution Output (`examples/basic_usage.py`)
              </h3>
              <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-800 overflow-x-auto max-h-60">
                {latest.example_output || 'No stdout produced by example script.'}
              </pre>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Execution Log (Attempt {latest.attempt_number})
              </h3>
              <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-800 overflow-x-auto max-h-60">
                {latest.stdout || latest.stderr || 'No output'}
              </pre>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
