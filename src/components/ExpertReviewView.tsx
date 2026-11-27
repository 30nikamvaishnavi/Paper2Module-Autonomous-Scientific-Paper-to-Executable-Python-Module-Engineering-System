import React, { useEffect, useState } from 'react';
import { Check, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { api } from '../services/apiClient';
import type { NavTab, PaperSpecification, WorkflowDetailPayload } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface ExpertReviewViewProps {
  detail: WorkflowDetailPayload | null;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: NavTab) => void;
}

export function ExpertReviewView({ detail, onRefresh, onNavigate }: ExpertReviewViewProps) {
  const [draft, setDraft] = useState<PaperSpecification | null>(null);
  const [reviewerLabel, setReviewerLabel] = useState('Dr. Research Reviewer');
  const [changeSummary, setChangeSummary] = useState('Verified equations and domain constraints');
  const [reviewComments, setReviewComments] = useState('');
  const [rejectTargetStage, setRejectTargetStage] = useState('MATHEMATICAL_MODELING');
  const [editMode, setEditMode] = useState<'structured' | 'json' | 'diff'>('structured');
  const [jsonText, setJsonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (detail?.specification?.data) {
      const cloned = JSON.parse(JSON.stringify(detail.specification.data)) as PaperSpecification;
      setDraft(cloned);
      setJsonText(JSON.stringify(cloned, null, 2));
    } else {
      setDraft(null);
      setJsonText('');
    }
  }, [detail?.specification?.id, detail?.specification?.current_version]);

  if (!detail || !detail.specification || !draft) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No Specification Ready for Review</h2>
        <p className="mt-1 text-sm text-slate-600">
          Wait for the analysis agents to pause at the Human Review Interrupt checkpoint, or select a paused workflow from the Dashboard.
        </p>
      </div>
    );
  }

  const { workflow, specification, specification_versions, expert_reviews } = detail;
  const isPausedForReview =
    workflow.status === 'PAUSED' && workflow.current_stage === 'AWAITING_EXPERT_REVIEW';

  function getActiveDraft(): PaperSpecification {
    if (editMode === 'json') {
      return JSON.parse(jsonText) as PaperSpecification;
    }
    return draft!;
  }

  async function handleSaveRevision() {
    if (!detail?.specification) return;
    setBusy(true);
    setMessage(null);
    try {
      const payload = getActiveDraft();
      const res = await api.saveSpecificationRevision(
        detail.specification.id,
        payload,
        reviewerLabel,
        changeSummary
      );
      setMessage({
        type: 'ok',
        text: `Saved expert specification revision v${res.version}.`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove() {
    setBusy(true);
    setMessage(null);
    try {
      // Save any pending edits first if modified
      const payload = getActiveDraft();
      if (JSON.stringify(payload) !== JSON.stringify(specification.data)) {
        await api.saveSpecificationRevision(
          specification.id,
          payload,
          reviewerLabel,
          changeSummary || 'Expert updates prior to approval'
        );
      }
      await api.approveWorkflow(
        workflow.id,
        reviewerLabel,
        reviewComments || 'Specification approved by domain expert.'
      );
      setMessage({
        type: 'ok',
        text: 'Specification approved. Persisted workflow resumed for Python code generation and sandbox testing.',
      });
      await onRefresh();
      onNavigate('code');
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    if (!reviewComments.trim()) {
      setMessage({
        type: 'err',
        text: 'Enter specific review comments explaining what must be revised before rejecting.',
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api.rejectWorkflow(workflow.id, reviewerLabel, reviewComments, rejectTargetStage);
      setMessage({
        type: 'ok',
        text: `Rejected for targeted revision (${rejectTargetStage}). Revision agent is updating the specification.`,
      });
      await onRefresh();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-xs font-mono text-slate-500">
            Specification {specification.id} · Version v{specification.current_version} · Workflow {workflow.id}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Human-in-the-Loop Expert Review Workbench
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Inspect AI-extracted equations, variables, and assumptions against the paper. Edit any section to create a versioned expert artifact, then approve to resume execution or reject for targeted revision.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StatusLabel status={workflow.current_stage} />
          <span className="text-slate-300">·</span>
          <StatusLabel status={specification.expert_review_status} />
        </div>
      </div>

      {workflow.error_message && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          <strong>Checkpoint Failure Evidence:</strong> {workflow.error_message}
        </div>
      )}

      {message && (
        <div
          className={`p-4 rounded-lg border text-sm ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Mode Switch & Save Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['structured', 'Structured Editor'],
              ['json', 'Raw JSON Schema'],
              ['diff', 'AI vs. Expert Diff'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => {
                if (mode === 'json' && draft) {
                  setJsonText(JSON.stringify(draft, null, 2));
                }
                setEditMode(mode);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                editMode === mode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          disabled={busy}
          onClick={() => void handleSaveRevision()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          Save New Spec Version (v{specification.current_version + 1})
        </button>
      </div>

      {/* Main Editor Body */}
      {editMode === 'structured' && (
        <div className="space-y-6">
          {/* Core Metadata & Objective */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">1. Objective &amp; Methodology</h2>
              <span className="text-xs font-mono text-slate-500">
                Origin: {specification_versions[0]?.author_type === 'expert' ? 'Expert-Modified' : 'AI-Extracted'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Paper Title</label>
                <input
                  type="text"
                  value={draft.paper_metadata.title}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      paper_metadata: { ...draft.paper_metadata, title: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Domain</label>
                <select
                  value={draft.domain}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      domain: e.target.value as PaperSpecification['domain'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="quantitative_finance">Quantitative Finance</option>
                  <option value="mathematical_modeling">Mathematical Modeling</option>
                  <option value="physics_scientific_computing">Physics &amp; Scientific Computing</option>
                  <option value="numerical_optimization">Numerical Optimization</option>
                  <option value="statistical_algorithms">Statistical Algorithms</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Research Objective</label>
              <textarea
                rows={2}
                value={draft.research_objective}
                onChange={(e) => setDraft({ ...draft, research_objective: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Methodology</label>
              <textarea
                rows={3}
                value={draft.methodology}
                onChange={(e) => setDraft({ ...draft, methodology: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Mathematical Equations Editor */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                2. Mathematical Equations ({draft.mathematical_equations.length})
              </h2>
              <button
                onClick={() =>
                  setDraft({
                    ...draft,
                    mathematical_equations: [
                      ...draft.mathematical_equations,
                      {
                        equation_id: `eq_${draft.mathematical_equations.length + 1}`,
                        name: 'New Equation',
                        latex: '',
                        symbolic_expression: '',
                        description: '',
                        page_reference: 1,
                        interpretable: true,
                        ambiguity_note: null,
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50 rounded hover:bg-blue-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Equation
              </button>
            </div>

            <div className="divide-y divide-slate-200">
              {draft.mathematical_equations.map((eq, idx) => (
                <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                      <input
                        type="text"
                        value={eq.equation_id}
                        onChange={(e) => {
                          const next = [...draft.mathematical_equations];
                          next[idx] = { ...eq, equation_id: e.target.value };
                          setDraft({ ...draft, mathematical_equations: next });
                        }}
                        placeholder="ID"
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                      />
                      <input
                        type="text"
                        value={eq.name}
                        onChange={(e) => {
                          const next = [...draft.mathematical_equations];
                          next[idx] = { ...eq, name: e.target.value };
                          setDraft({ ...draft, mathematical_equations: next });
                        }}
                        placeholder="Equation Name"
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded"
                      />
                      <input
                        type="text"
                        value={eq.page_reference ?? ''}
                        onChange={(e) => {
                          const next = [...draft.mathematical_equations];
                          const num = Number.parseInt(e.target.value, 10);
                          next[idx] = { ...eq, page_reference: Number.isNaN(num) ? null : num };
                          setDraft({ ...draft, mathematical_equations: next });
                        }}
                        placeholder="Page #"
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                      />
                    </div>
                    <button
                      onClick={() => {
                        const next = draft.mathematical_equations.filter((_, i) => i !== idx);
                        setDraft({ ...draft, mathematical_equations: next });
                      }}
                      title="Remove equation"
                      className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">LaTeX Expression</label>
                      <input
                        type="text"
                        value={eq.latex}
                        onChange={(e) => {
                          const next = [...draft.mathematical_equations];
                          next[idx] = { ...eq, latex: e.target.value };
                          setDraft({ ...draft, mathematical_equations: next });
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">
                        Symbolic Python/SymPy Form
                      </label>
                      <input
                        type="text"
                        value={eq.symbolic_expression}
                        onChange={(e) => {
                          const next = [...draft.mathematical_equations];
                          next[idx] = { ...eq, symbolic_expression: e.target.value };
                          setDraft({ ...draft, mathematical_equations: next });
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Assumptions & Constraints Editor */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                3. Assumptions &amp; Constraints ({draft.assumptions.length})
              </h2>
              <button
                onClick={() =>
                  setDraft({
                    ...draft,
                    assumptions: [
                      ...draft.assumptions,
                      {
                        assumption_id: `A${draft.assumptions.length + 1}`,
                        statement: '',
                        category: 'mathematical',
                        page_reference: 1,
                        criticality: 'high',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50 rounded hover:bg-blue-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Constraint
              </button>
            </div>
            <div className="space-y-3">
              {draft.assumptions.map((a, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <input
                    type="text"
                    value={a.assumption_id}
                    onChange={(e) => {
                      const next = [...draft.assumptions];
                      next[idx] = { ...a, assumption_id: e.target.value };
                      setDraft({ ...draft, assumptions: next });
                    }}
                    className="w-20 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded shrink-0"
                  />
                  <input
                    type="text"
                    value={a.statement}
                    onChange={(e) => {
                      const next = [...draft.assumptions];
                      next[idx] = { ...a, statement: e.target.value };
                      setDraft({ ...draft, assumptions: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                  />
                  <select
                    value={a.criticality}
                    onChange={(e) => {
                      const next = [...draft.assumptions];
                      next[idx] = {
                        ...a,
                        criticality: e.target.value as 'high' | 'medium' | 'low',
                      };
                      setDraft({ ...draft, assumptions: next });
                    }}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                  >
                    <option value="high">high</option>
                    <option value="medium">medium</option>
                    <option value="low">low</option>
                  </select>
                  <button
                    onClick={() => {
                      const next = draft.assumptions.filter((_, i) => i !== idx);
                      setDraft({ ...draft, assumptions: next });
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {editMode === 'json' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-2">
          <div className="text-xs text-slate-500">
            Edit full PaperSpecification JSON directly. Strict Zod schema validation runs on save.
          </div>
          <textarea
            rows={24}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            className="w-full p-4 font-mono text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
      )}

      {editMode === 'diff' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              AI Baseline (v1 · Multi-Agent Output)
            </h3>
            <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono overflow-auto max-h-[480px]">
              {JSON.stringify(specification.ai_baseline, null, 2)}
            </pre>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Current Specification (v{specification.current_version} · {specification.expert_review_status})
            </h3>
            <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono overflow-auto max-h-[480px]">
              {JSON.stringify(specification.data, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* Approval / Rejection Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-900">
          Expert Approval &amp; Workflow Resume Gate
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Reviewer Identity / Label
            </label>
            <input
              type="text"
              value={reviewerLabel}
              onChange={(e) => setReviewerLabel(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Revision Summary
            </label>
            <input
              type="text"
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Target Stage (If Rejecting)
            </label>
            <select
              value={rejectTargetStage}
              onChange={(e) => setRejectTargetStage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
            >
              <option value="RESEARCH_ANALYSIS">Research Analysis</option>
              <option value="MATHEMATICAL_MODELING">Mathematical Modeling</option>
              <option value="ALGORITHM_DESIGN">Algorithm Design</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Expert Review Comments (Required on Rejection)
          </label>
          <textarea
            rows={2}
            value={reviewComments}
            onChange={(e) => setReviewComments(e.target.value)}
            placeholder="Record verification notes, equation corrections, or revision instructions..."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
          <div className="text-xs text-slate-500">
            {isPausedForReview
              ? 'Workflow is paused at AWAITING_EXPERT_REVIEW. Approving resumes persisted state into Code Generation.'
              : `Current workflow status: ${workflow.status} (${workflow.current_stage}).`}
          </div>
          <div className="flex items-center gap-3">
            <button
              disabled={busy || !isPausedForReview}
              onClick={() => void handleReject()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              Reject &amp; Revise
            </button>
            <button
              disabled={busy || !isPausedForReview}
              onClick={() => void handleApprove()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              Approve &amp; Resume Workflow
            </button>
          </div>
        </div>
      </div>

      {/* Specification Version History & Expert Reviews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Specification Version History ({specification_versions.length})
          </h3>
          <div className="divide-y divide-slate-200 text-xs">
            {specification_versions.map((sv) => (
              <div key={sv.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between font-mono">
                  <span className="font-semibold text-slate-900">
                    v{sv.version} · {sv.author_type} ({sv.authored_by})
                  </span>
                  <span className="text-slate-500">{new Date(sv.created_at).toLocaleString()}</span>
                </div>
                <div className="mt-1 text-slate-700">{sv.change_summary}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Expert Review Audit Decisions ({expert_reviews.length})
          </h3>
          {expert_reviews.length === 0 ? (
            <div className="text-xs text-slate-500">No approval or rejection decisions recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-200 text-xs">
              {expert_reviews.map((rev) => (
                <div key={rev.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between">
                    <StatusLabel status={rev.decision} />
                    <span className="font-mono text-slate-500">
                      v{rev.version_reviewed} · {rev.reviewer_label}
                    </span>
                  </div>
                  <div className="mt-1 text-slate-700">{rev.comments}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
