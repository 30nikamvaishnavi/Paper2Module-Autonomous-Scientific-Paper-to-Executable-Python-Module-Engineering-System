import React from 'react';
import type { NavTab, WorkflowDetailPayload } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface VerificationViewProps {
  detail: WorkflowDetailPayload | null;
  onNavigate: (tab: NavTab) => void;
}

export function VerificationView({ detail, onNavigate }: VerificationViewProps) {
  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No Workflow Selected</h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a workflow from the Dashboard to inspect independent research verification evidence.
        </p>
      </div>
    );
  }

  const vr = detail.verification_report?.data;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Independent Research Verification Report
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Audits the generated implementation against the approved mathematical specification, explicitly separating unit test passes from original research methodology reproduction.
          </p>
        </div>
        <button
          onClick={() => onNavigate('package')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Final Research Package
        </button>
      </div>

      {!vr ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
          Research verification runs after sandbox tests pass.
        </div>
      ) : (
        <>
          {/* Verdict Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5">
              <div className="text-xs text-slate-500">Verification Verdict</div>
              <div className="mt-2">
                <StatusLabel status={vr.overall_verdict} className="text-sm" />
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">Generated Tests Passed</div>
              <div className="mt-2 text-base font-semibold text-slate-900">
                {vr.tests_passed ? 'Yes (Sandbox Passed)' : 'No'}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">Methodology Reproduced</div>
              <div className="mt-2 text-base font-semibold text-slate-900">
                {vr.methodology_reproduced ? 'Verified' : 'Partial / Unconfirmed'}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">Compliance Score</div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {(vr.methodology_compliance_score * 100).toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="text-base font-semibold text-slate-900">Verification Summary</h2>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{vr.summary}</p>
          </div>

          {/* Equation Verification */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Equation-by-Equation Audit ({vr.equation_checks.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">ID</th>
                    <th className="py-2.5 px-4">Equation</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Code Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {vr.equation_checks.map((eq) => (
                    <tr key={eq.equation_id}>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{eq.equation_id}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{eq.name}</td>
                      <td className="py-2.5 px-4">
                        <StatusLabel status={eq.status} />
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{eq.evidence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Assumptions & Algorithm Steps */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Assumption Enforcement ({vr.assumption_checks.length})
              </h3>
              <div className="divide-y divide-slate-200 text-xs">
                {vr.assumption_checks.map((ac) => (
                  <div key={ac.assumption_id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-slate-900">{ac.assumption_id}</span>
                      <span className={ac.enforced_in_code ? 'text-emerald-700' : 'text-amber-700'}>
                        {ac.enforced_in_code ? 'Enforced in validation.py' : 'Documented only'}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-800">{ac.statement}</div>
                    <div className="mt-0.5 text-slate-500">{ac.notes}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Numerical Comparisons &amp; Discrepancies
              </h3>
              {vr.numerical_comparisons.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs">
                  {vr.numerical_comparisons.map((nc, idx) => (
                    <div key={idx} className="py-2.5 first:pt-0">
                      <div className="flex items-center justify-between font-semibold text-slate-900">
                        <span>{nc.metric}</span>
                        <span className={nc.within_tolerance ? 'text-emerald-700' : 'text-red-700'}>
                          {nc.within_tolerance ? 'Within tolerance' : 'Out of tolerance'}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-slate-600">
                        Paper: {nc.paper_reference_value} · Observed: {nc.observed_value}
                      </div>
                      <div className="mt-0.5 text-slate-500">{nc.notes}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Paper did not supply closed-form numeric reference values for direct table comparison.
                </div>
              )}

              {(vr.unsupported_decisions.length > 0 || vr.discrepancies.length > 0) && (
                <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                  {vr.unsupported_decisions.length > 0 && (
                    <div>
                      <div className="font-semibold text-amber-800">Unsupported Implementation Decisions</div>
                      <ul className="list-disc pl-4 text-slate-700 mt-1 space-y-0.5">
                        {vr.unsupported_decisions.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {vr.discrepancies.length > 0 && (
                    <div>
                      <div className="font-semibold text-red-800">Discrepancies Found</div>
                      <ul className="list-disc pl-4 text-slate-700 mt-1 space-y-0.5">
                        {vr.discrepancies.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
