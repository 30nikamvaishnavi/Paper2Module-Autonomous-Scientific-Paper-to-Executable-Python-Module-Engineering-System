import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  Code2,
  FileSearch,
  FlaskConical,
  LayoutDashboard,
  PackageCheck,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { CodeGenerationView } from './components/CodeGenerationView';
import { DashboardView } from './components/DashboardView';
import { EvaluationView } from './components/EvaluationView';
import { ExpertReviewView } from './components/ExpertReviewView';
import { FinalPackageView } from './components/FinalPackageView';
import { PaperUploadView } from './components/PaperUploadView';
import { ResearchAnalysisView } from './components/ResearchAnalysisView';
import { TestingSandboxView } from './components/TestingSandboxView';
import { VerificationView } from './components/VerificationView';
import { api } from './services/apiClient';
import type {
  DashboardSummary,
  NavTab,
  SamplePaperItem,
  WorkflowDetailPayload,
  WorkflowSummaryItem,
} from './types/paper2module';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Paper Upload', icon: Upload },
  { id: 'analysis', label: 'Research Analysis', icon: FileSearch },
  { id: 'review', label: 'Expert Review', icon: CheckSquare },
  { id: 'code', label: 'Code Generation', icon: Code2 },
  { id: 'testing', label: 'Testing & Sandbox', icon: FlaskConical },
  { id: 'verification', label: 'Verification', icon: ShieldCheck },
  { id: 'package', label: 'Final Package', icon: PackageCheck },
  { id: 'evaluation', label: 'Evaluation Suite', icon: BarChart3 },
];

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Dashboard',
  upload: 'Paper Upload',
  analysis: 'Research Analysis',
  review: 'Expert Review',
  code: 'Code Generation',
  testing: 'Testing & Sandbox',
  verification: 'Verification',
  package: 'Final Package',
  evaluation: 'Evaluation Suite',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [summary, setSummary] = useState<DashboardSummary>({
    total_projects: 0,
    active_workflows: 0,
    pending_expert_reviews: 0,
    completed_implementations: 0,
    failed_tasks: 0,
  });
  const [workflows, setWorkflows] = useState<WorkflowSummaryItem[]>([]);
  const [samples, setSamples] = useState<SamplePaperItem[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [detail, setDetail] = useState<WorkflowDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [geminiReady, setGeminiReady] = useState<boolean>(true);

  const loadDashboard = useCallback(async () => {
    try {
      const [dash, health] = await Promise.all([api.getDashboard(), api.getHealth()]);
      setSummary(dash.summary);
      setWorkflows(dash.workflows);
      setGeminiReady(health.gemini_configured);
      if (!selectedWorkflowId && dash.workflows.length > 0) {
        setSelectedWorkflowId(dash.workflows[0].workflow_id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedWorkflowId]);

  const loadDetail = useCallback(async (workflowId: string | null) => {
    if (!workflowId) {
      setDetail(null);
      return;
    }
    try {
      const res = await api.getWorkflowDetail(workflowId);
      setDetail(res);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
    void api.getSamples().then((r) => setSamples(r.samples));
  }, [loadDashboard]);

  useEffect(() => {
    void loadDetail(selectedWorkflowId);
  }, [selectedWorkflowId, loadDetail]);

  // Poll every 2.5s while any workflow or selected workflow is RUNNING
  useEffect(() => {
    const anyRunning =
      detail?.workflow.status === 'RUNNING' || workflows.some((w) => w.status === 'RUNNING');
    if (!anyRunning) return;
    const timer = setInterval(() => {
      void loadDashboard();
      if (selectedWorkflowId) {
        void loadDetail(selectedWorkflowId);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [detail?.workflow.status, workflows, selectedWorkflowId, loadDashboard, loadDetail]);

  async function handleSelectWorkflow(workflowId: string, navigateTo?: NavTab) {
    setSelectedWorkflowId(workflowId);
    await loadDetail(workflowId);
    if (navigateTo) setActiveTab(navigateTo);
  }

  async function handleWorkflowStarted(workflowId: string, navigateTo: NavTab) {
    setSelectedWorkflowId(workflowId);
    await Promise.all([loadDashboard(), loadDetail(workflowId)]);
    setActiveTab(navigateTo);
  }

  async function handleResumeWorkflow(workflowId: string) {
    await api.resumeWorkflow(workflowId);
    setSelectedWorkflowId(workflowId);
    await Promise.all([loadDashboard(), loadDetail(workflowId)]);
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Sidebar (256px) */}
      <aside className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col justify-between">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-slate-200">
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Paper2Module
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white font-medium'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active Project Switcher inside Sidebar */}
        <div className="p-4 border-t border-slate-200 space-y-2">
          <label className="block text-xs font-medium text-slate-500">Active Project</label>
          <select
            value={selectedWorkflowId ?? ''}
            onChange={(e) => void handleSelectWorkflow(e.target.value)}
            className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
          >
            {workflows.length === 0 ? (
              <option value="">No workflows created</option>
            ) : (
              workflows.map((wf) => (
                <option key={wf.workflow_id} value={wf.workflow_id}>
                  {wf.project_id} · {wf.title.slice(0, 28)}
                </option>
              ))
            )}
          </select>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="h-16 px-8 border-b border-slate-200 bg-white flex items-center justify-between gap-8">
          <div className="text-sm text-slate-500 truncate">
            <span className="text-slate-900 font-medium">Paper2Module</span>
            <span className="mx-2">/</span>
            <span>{TAB_TITLES[activeTab]}</span>
            {detail && (
              <>
                <span className="mx-2">/</span>
                <span className="font-mono text-xs text-slate-700">{detail.workflow.project_id}</span>
              </>
            )}
          </div>

          <button
            onClick={() => setActiveTab('upload')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Paper Pipeline
          </button>
        </header>

        <main className="flex-1 p-8 max-w-[1240px] w-full mx-auto">
          {!geminiReady && (
            <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
              <strong>Gemini API Key Required for Live Agent Reasoning:</strong> Set{' '}
              <code>GEMINI_API_KEY</code> in AI Studio Settings &gt; Secrets to run the 7-agent paper analysis and code generation pipeline. PDF ingestion and the 10-paper Python sandbox benchmark work immediately.
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              summary={summary}
              workflows={workflows}
              selectedWorkflowId={selectedWorkflowId}
              onSelectWorkflow={handleSelectWorkflow}
              onResumeWorkflow={handleResumeWorkflow}
              onNavigate={setActiveTab}
              loading={loading}
            />
          )}

          {activeTab === 'upload' && (
            <PaperUploadView samples={samples} onWorkflowStarted={handleWorkflowStarted} />
          )}

          {activeTab === 'analysis' && (
            <ResearchAnalysisView detail={detail} onNavigate={setActiveTab} />
          )}

          {activeTab === 'review' && (
            <ExpertReviewView
              detail={detail}
              onRefresh={async () => {
                await Promise.all([loadDashboard(), loadDetail(selectedWorkflowId)]);
              }}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'code' && (
            <CodeGenerationView detail={detail} onNavigate={setActiveTab} />
          )}

          {activeTab === 'testing' && (
            <TestingSandboxView detail={detail} onNavigate={setActiveTab} />
          )}

          {activeTab === 'verification' && (
            <VerificationView detail={detail} onNavigate={setActiveTab} />
          )}

          {activeTab === 'package' && <FinalPackageView detail={detail} />}

          {activeTab === 'evaluation' && <EvaluationView />}
        </main>
      </div>
    </div>
  );
}
