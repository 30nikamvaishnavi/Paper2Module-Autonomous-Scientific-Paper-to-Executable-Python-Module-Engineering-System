import React, { useState } from 'react';
import type { NavTab, WorkflowDetailPayload } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface ResearchAnalysisViewProps {
  detail: WorkflowDetailPayload | null;
  onNavigate: (tab: NavTab) => void;
}

export function ResearchAnalysisView({ detail, onNavigate }: ResearchAnalysisViewProps) {
  const [selectedPage, setSelectedPage] = useState<number>(1);

  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No workflow selected</h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a project from the Dashboard or upload a new research paper to inspect its extracted specification.
        </p>
        <button
          onClick={() => onNavigate('upload')}
          className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
        >
          Upload Paper
        </button>
      </div>
    );
  }

  const { workflow, specification, extraction } = detail;

  if (!specification) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Multi-Agent Analysis in Progress</h2>
          <StatusLabel status={workflow.current_stage} />
        </div>
        <p className="text-sm text-slate-600">
          Agents 1–3 (Research Paper Analyst, Mathematical Modeling Agent, Algorithm Architect) are extracting structured equations, assumptions, and contracts from the PDF.
        </p>
        {workflow.error_message && (
          <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-800">
            {workflow.error_message}
          </div>
        )}
        <div className="border-t border-slate-200 pt-4 space-y-2 text-xs font-mono text-slate-600">
          {(workflow.state.stage_history ?? []).map((item, idx) => (
            <div key={idx}>
              {item.timestamp} · {item.stage} · {item.status}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const spec = specification.data;
  const currentPageObj = extraction?.pages.find((p) => p.page_number === selectedPage) ?? extraction?.pages[0];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-xs text-slate-500 font-mono">
            {spec.domain.replace(/_/g, ' ')} · Spec v{spec.specification_version} · {spec.paper_metadata.page_count} pages · {spec.paper_metadata.source_filename}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            {spec.paper_metadata.title}
          </h1>
          <div className="mt-1 text-sm text-slate-600">
            {spec.paper_metadata.authors.join(', ') || 'Authors not specified'}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <StatusLabel status={spec.expert_review_status} />
          <button
            onClick={() => onNavigate('review')}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Expert Review
          </button>
        </div>
      </div>

      {/* Research Objective & Methodology */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Research Objective</h2>
          <p className="text-sm text-slate-700 leading-relaxed">{spec.research_objective}</p>
          <h3 className="text-sm font-semibold text-slate-900 pt-2">Methodology Overview</h3>
          <p className="text-sm text-slate-700 leading-relaxed">{spec.methodology}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Claimed Contributions &amp; Epistemic Provenance
          </h2>
          <div className="divide-y divide-slate-200">
            {spec.research_contributions.map((c, idx) => (
              <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-slate-900">{c.claim}</span>
                  <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
                    {c.page_reference ? `p.${c.page_reference}` : 'unattributed'} · {c.is_explicit_fact ? 'Explicit fact' : 'Interpretation'}
                  </span>
                </div>
                {c.evidence_quote && (
                  <p className="mt-1 text-xs text-slate-500 italic">“{c.evidence_quote}”</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mathematical Equations */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Extracted Mathematical Equations ({spec.mathematical_equations.length})
          </h2>
          <span className="text-xs text-slate-500">LaTeX &amp; symbolic expressions with page references</span>
        </div>
        <div className="divide-y divide-slate-200">
          {spec.mathematical_equations.map((eq) => (
            <div key={eq.equation_id} className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-3">
                <div className="text-sm font-semibold text-slate-900">{eq.name}</div>
                <div className="text-xs font-mono text-slate-500 mt-0.5">
                  {eq.equation_id} · {eq.page_reference ? `p.${eq.page_reference}` : 'no page ref'} · {eq.interpretable ? 'Interpretable' : 'Flagged ambiguous'}
                </div>
              </div>
              <div className="lg:col-span-5 space-y-1.5">
                <div className="text-xs text-slate-500">LaTeX</div>
                <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-900 overflow-x-auto">
                  {eq.latex}
                </pre>
                {eq.symbolic_expression && (
                  <>
                    <div className="text-xs text-slate-500 pt-1">Symbolic Expression</div>
                    <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-blue-900 overflow-x-auto">
                      {eq.symbolic_expression}
                    </pre>
                  </>
                )}
              </div>
              <div className="lg:col-span-4 text-sm text-slate-700">
                {eq.description}
                {eq.ambiguity_note && (
                  <div className="mt-2 p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
                    Ambiguity: {eq.ambiguity_note}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Variables, Assumptions & Algorithm Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Variables &amp; Domain Constraints ({spec.variables.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Symbol</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Constraints</th>
                  <th className="py-2.5 px-4">Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {spec.variables.map((v, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {v.symbol} <span className="font-sans font-normal text-slate-500">({v.name})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{v.type_hint}</td>
                    <td className="py-2.5 px-4 text-slate-700">{v.domain_constraints || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">
                      {v.page_reference ? `p.${v.page_reference}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Assumptions &amp; Boundary Conditions ({spec.assumptions.length + spec.boundary_conditions.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200 p-4 space-y-2.5">
            {spec.assumptions.map((a) => (
              <div key={a.assumption_id} className="pt-2.5 first:pt-0 text-sm">
                <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                  <span>{a.assumption_id} · {a.category} · criticality: {a.criticality}</span>
                  <span>{a.page_reference ? `p.${a.page_reference}` : ''}</span>
                </div>
                <div className="mt-1 text-slate-800">{a.statement}</div>
              </div>
            ))}
            {spec.boundary_conditions.map((bc) => (
              <div key={bc.condition_id} className="pt-2.5 text-sm">
                <div className="text-xs font-mono text-slate-500">
                  {bc.condition_id} · Boundary Condition {bc.page_reference ? `· p.${bc.page_reference}` : ''}
                </div>
                <div className="mt-1 font-mono text-xs text-blue-900">{bc.expression}</div>
                <div className="mt-0.5 text-xs text-slate-600">{bc.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Algorithm Steps */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Algorithm Execution Plan ({spec.algorithm_steps.length} steps)
          </h2>
        </div>
        <div className="divide-y divide-slate-200">
          {spec.algorithm_steps.map((step) => (
            <div key={step.step_number} className="p-5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  Step {step.step_number}: {step.title}
                </div>
                <div className="text-xs font-mono text-slate-500">
                  {step.complexity ? `Complexity: ${step.complexity} · ` : ''}
                  {step.page_reference ? `p.${step.page_reference}` : ''}
                </div>
              </div>
              <p className="text-sm text-slate-700">{step.description}</p>
              <div className="text-xs font-mono text-slate-500">
                Inputs: [{step.inputs.join(', ')}] → Outputs: [{step.outputs.join(', ')}]
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Page-Level Evidence Store */}
      {extraction && extraction.pages.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Source PDF Page-Level Evidence Inspector
            </h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {extraction.pages.map((p) => (
                <button
                  key={p.page_number}
                  onClick={() => setSelectedPage(p.page_number)}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                    (currentPageObj?.page_number ?? 1) === p.page_number
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Page {p.page_number}
                </button>
              ))}
            </div>
          </div>
          {currentPageObj && (
            <pre className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto font-sans">
              {currentPageObj.text}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
