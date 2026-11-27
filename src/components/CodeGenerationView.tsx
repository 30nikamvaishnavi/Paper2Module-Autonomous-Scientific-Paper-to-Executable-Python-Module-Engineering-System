import React, { useEffect, useState } from 'react';
import { FileCode2 } from 'lucide-react';
import { api } from '../services/apiClient';
import type { NavTab, WorkflowDetailPayload } from '../types/paper2module';
import { StatusLabel } from './StatusLabel';

interface CodeGenerationViewProps {
  detail: WorkflowDetailPayload | null;
  onNavigate: (tab: NavTab) => void;
}

export function CodeGenerationView({ detail, onNavigate }: CodeGenerationViewProps) {
  const [files, setFiles] = useState<
    Array<{ id: string; relative_path: string; category: string; content: string; sha256: string }>
  >([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!detail?.workflow.project_id) {
      setFiles([]);
      return;
    }
    setLoading(true);
    api
      .getProjectFiles(detail.workflow.project_id)
      .then((res) => {
        setFiles(res.files);
        if (res.files.length > 0 && !res.files.some((f) => f.relative_path === selectedPath)) {
          const preferred =
            res.files.find((f) => f.relative_path.endsWith('algorithms.py')) ?? res.files[0];
          setSelectedPath(preferred.relative_path);
        }
      })
      .finally(() => setLoading(false));
  }, [detail?.workflow.project_id, detail?.generated_files.length]);

  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-base font-semibold text-slate-900">No Project Selected</h2>
        <p className="mt-1 text-sm text-slate-600">
          Select a workflow from the Dashboard to inspect its generated Python package.
        </p>
      </div>
    );
  }

  const activeFile = files.find((f) => f.relative_path === selectedPath) ?? files[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-xs font-mono text-slate-500">
            generated_modules/paper_{detail.workflow.project_id}/ · {files.length} files
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Generated Python Module Architecture
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <StatusLabel status={detail.workflow.current_stage} />
          <button
            onClick={() => onNavigate('testing')}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            View Sandbox Tests
          </button>
        </div>
      </div>

      {files.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900">
            {loading
              ? 'Loading generated package files...'
              : 'Code generation has not completed yet'}
          </div>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {detail.workflow.status === 'PAUSED'
              ? 'Approve the PaperSpecification in Expert Review to trigger Python module generation.'
              : 'Agent 4 (Python Code Generation Agent) is building the modular package from the approved specification.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* File Tree */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              Package Files
            </div>
            <div className="divide-y divide-slate-100">
              {files.map((f) => {
                const active = activeFile?.relative_path === f.relative_path;
                return (
                  <button
                    key={f.id}
                    onClick={() => setSelectedPath(f.relative_path)}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                      active ? 'bg-blue-50 text-blue-900 font-medium' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 font-mono truncate">
                      <FileCode2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{f.relative_path}</span>
                    </span>
                    <span className="text-slate-400 shrink-0">{f.category}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code Viewer */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            {activeFile && (
              <>
                <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900">
                    {activeFile.relative_path}
                  </span>
                  <span className="font-mono text-slate-500">
                    SHA-256: {activeFile.sha256.slice(0, 12)} · {activeFile.content.split('\n').length} lines
                  </span>
                </div>
                <pre className="p-5 text-xs font-mono text-slate-900 bg-white overflow-x-auto max-h-[620px] leading-relaxed">
                  {activeFile.content}
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
