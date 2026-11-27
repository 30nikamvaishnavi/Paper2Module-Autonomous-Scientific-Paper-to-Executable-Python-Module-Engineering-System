import React from 'react';
import { Download } from 'lucide-react';
import type { WorkflowDetailPayload } from '../types/paper2module';

interface FinalPackageViewProps {
  detail: WorkflowDetailPayload | null;
}

export function FinalPackageView({ detail }: FinalPackageViewProps) {
  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No Project Selected</h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a completed project from the Dashboard to download its reproducible Python package and verification artifacts.
        </p>
      </div>
    );
  }

  const { workflow, final_report, generated_files } = detail;
  const projectId = workflow.project_id;
  const baseDownload = `/api/v1/projects/${encodeURIComponent(projectId)}/download`;

  const downloads = [
    {
      title: 'Complete Python Package (.zip)',
      description: 'Full modular src/paper_module/, tests/, examples/, docs/, pyproject.toml, and README.md.',
      href: `${baseDownload}?artifact=package_zip`,
      enabled: generated_files.length > 0,
    },
    {
      title: 'Approved Paper Specification (.json)',
      description: 'Versioned Pydantic/Zod PaperSpecification including expert modifications and page attribution.',
      href: `${baseDownload}?artifact=specification`,
      enabled: Boolean(detail.specification),
    },
    {
      title: 'Sandbox Test Results (.json)',
      description: 'Structured execution output, unit and property-based test cases, and AST scan details.',
      href: `${baseDownload}?artifact=tests`,
      enabled: detail.test_executions.length > 0,
    },
    {
      title: 'Independent Verification Report (.json)',
      description: 'Equation audit, assumption enforcement checks, and methodology compliance evidence.',
      href: `${baseDownload}?artifact=verification`,
      enabled: Boolean(detail.verification_report),
    },
    {
      title: 'Technical Implementation Notes (.md)',
      description: 'Mathematical assumptions, function signatures, reproducibility steps, and limitations.',
      href: `${baseDownload}?artifact=documentation`,
      enabled: Boolean(final_report?.documentation_md),
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <div className="text-xs font-mono text-slate-500">
          Project {projectId} · Workflow {workflow.id}
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Final Reproducible Research Package
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Export the tested Python software package, approved specification, isolated execution logs, and independent verification dossier.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {downloads.map((d) => (
          <div
            key={d.title}
            className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{d.title}</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{d.description}</p>
            </div>
            {d.enabled ? (
              <a
                href={d.href}
                download
                className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download Artifact
              </a>
            ) : (
              <span className="text-xs text-slate-400 font-mono">Available after stage completes</span>
            )}
          </div>
        ))}
      </div>

      {final_report?.documentation_md && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-base font-semibold text-slate-900">
              Generated Documentation (`docs/implementation_notes.md`)
            </h2>
          </div>
          <pre className="p-6 text-xs font-sans text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[540px] overflow-y-auto">
            {final_report.documentation_md}
          </pre>
        </div>
      )}
    </div>
  );
}
