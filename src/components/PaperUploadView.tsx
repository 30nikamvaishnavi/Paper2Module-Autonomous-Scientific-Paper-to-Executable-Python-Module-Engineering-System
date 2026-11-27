import React, { useRef, useState } from 'react';
import { FileText, Play, Upload } from 'lucide-react';
import { api } from '../services/apiClient';
import type { NavTab, SamplePaperItem, WorkflowDetailPayload } from '../types/paper2module';

interface PaperUploadViewProps {
  samples: SamplePaperItem[];
  onWorkflowStarted: (workflowId: string, navigateTo: NavTab) => Promise<void>;
}

export function PaperUploadView({ samples, onWorkflowStarted }: PaperUploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ingested, setIngested] = useState<{
    paper_id: string;
    project_id: string;
    filename: string;
    size_bytes: number;
    extraction: WorkflowDetailPayload['extraction'];
  } | null>(null);

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadPdf(file);
      setIngested(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  async function handleSampleLoad(sampleId: string) {
    setError(null);
    setUploading(true);
    try {
      const res = await api.ingestSamplePaper(sampleId);
      setIngested(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  async function handleStartAnalysis() {
    if (!ingested) return;
    setError(null);
    setAnalyzing(true);
    try {
      const started = await api.analyzePaper(ingested.paper_id);
      await onWorkflowStarted(started.workflowId, 'analysis');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Paper Ingestion &amp; PDF Evidence Extraction
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Upload an academic research paper in PDF format. The ingestion service validates binary signatures, extracts page-indexed text, identifies mathematical equation candidates, and preserves original page provenance.
        </p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload Dropzone */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">Upload PDF Document</h2>
          <p className="mt-1 text-xs text-slate-500">
            Maximum file size 25 MB · Validated via %PDF- header · Stored with SHA-256 checksum
          </p>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0] ?? null;
              void handleFileSelect(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 border border-dashed border-slate-300 rounded-lg p-10 text-center hover:border-blue-600 hover:bg-slate-50/70 transition-colors cursor-pointer"
          >
            <Upload className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="mt-3 text-sm font-medium text-slate-900">
              {uploading ? 'Extracting PDF pages and equation candidates...' : 'Drop a research paper PDF here, or click to browse'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Supports multi-page academic papers in quantitative finance, mathematical modeling, physics, optimization, and statistics
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>

        {/* Benchmark Sample PDFs */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">Load Benchmark Scientific PDF</h2>
          <p className="mt-1 text-xs text-slate-500">
            Generates a real standards-compliant multi-page PDF and routes it through the exact PDF extraction and multi-agent pipeline.
          </p>

          <div className="mt-4 divide-y divide-slate-200 border border-slate-200 rounded-md">
            {samples.map((s) => (
              <div key={s.id} className="p-3.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">{s.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {s.domain.replace(/_/g, ' ')} · {s.page_count} pages
                  </div>
                  <p className="mt-1 text-xs text-slate-600 line-clamp-2">{s.summary}</p>
                </div>
                <button
                  disabled={uploading}
                  onClick={() => void handleSampleLoad(s.id)}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50 rounded hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Load PDF
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Extraction Result Preview */}
      {ingested && ingested.extraction && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">{ingested.filename}</h2>
                <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  Paper ID: {ingested.paper_id} · Project: {ingested.project_id} · {ingested.extraction.page_count} pages · {(ingested.size_bytes / 1024).toFixed(1)} KB · {ingested.extraction.math_candidates.length} math candidates
                </div>
              </div>
            </div>

            <button
              disabled={analyzing}
              onClick={() => void handleStartAnalysis()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {analyzing ? 'Starting Multi-Agent Flow...' : 'Start Multi-Agent Analysis'}
            </button>
          </div>

          {ingested.extraction.extraction_warnings.length > 0 && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 space-y-1">
              <div className="font-semibold">Extraction Warnings</div>
              {ingested.extraction.extraction_warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Page-Indexed Extracted Text
              </h3>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-80 overflow-y-auto">
                {ingested.extraction.pages.map((p) => (
                  <div key={p.page_number} className="p-3 text-xs">
                    <div className="font-mono text-slate-500 mb-1">
                      Page {p.page_number} · {p.char_count} chars · {p.line_count} lines
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-slate-700 leading-relaxed">
                      {p.text}
                    </pre>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Detected Mathematical Expressions ({ingested.extraction.math_candidates.length})
              </h3>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-80 overflow-y-auto">
                {ingested.extraction.math_candidates.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">
                    No inline formula patterns matched heuristic regex; semantic extraction will analyze full page text.
                  </div>
                ) : (
                  ingested.extraction.math_candidates.map((m, idx) => (
                    <div key={idx} className="p-2.5 flex items-start gap-3 text-xs">
                      <span className="font-mono text-slate-500 shrink-0">p.{m.page_number}</span>
                      <code className="font-mono text-slate-800 break-all">{m.expression}</code>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
