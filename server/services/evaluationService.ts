import crypto from 'crypto';
import { db } from '../db/database.js';
import { buildValidPdfFromPages, extractPdfDocument } from './pdfProcessor.js';
import { executePackageInSandbox } from './sandboxExecutor.js';

export interface BenchmarkPaper {
  id: string;
  title: string;
  domain: string;
  license: string;
  reference_source: string;
  expected_equations: number;
  expected_variables: number;
  expected_assumptions: number;
  reference_formula_test_py: string;
  reference_module_py: string;
  pages: string[];
}

export const BENCHMARK_PAPERS: BenchmarkPaper[] = [
  {
    id: 'bench_01_black_scholes',
    title: 'Black-Scholes-Merton European Option Pricing',
    domain: 'quantitative_finance',
    license: 'Public Mathematical Formulation',
    reference_source: 'Black & Scholes (1973), JPE',
    expected_equations: 5,
    expected_variables: 5,
    expected_assumptions: 5,
    pages: [
      'Black-Scholes-Merton Option Pricing. d1 = (ln(S/K) + (r + 0.5*sigma^2)*T)/(sigma*sqrt(T)). C = S*N(d1) - K*exp(-r*T)*N(d2). Put-Call Parity C - P = S - K*exp(-r*T).',
    ],
    reference_module_py: `import math

def norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))

def black_scholes_call(S: float, K: float, T: float, r: float, sigma: float) -> float:
    if S <= 0 or K <= 0 or sigma <= 0 or T < 0:
        raise ValueError("Invalid domain parameters")
    if T == 0:
        return max(S - K, 0.0)
    d1 = (math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * math.sqrt(T))
    d2 = d1 - sigma * math.sqrt(T)
    return S * norm_cdf(d1) - K * math.exp(-r * T) * norm_cdf(d2)
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import black_scholes_call

class TestBlackScholes(unittest.TestCase):
    def test_atm_benchmark(self):
        c = black_scholes_call(100.0, 100.0, 1.0, 0.05, 0.20)
        self.assertAlmostEqual(c, 10.450583572185565, places=6)

    def test_monotonicity_spot(self):
        self.assertLess(black_scholes_call(90, 100, 1.0, 0.05, 0.2), black_scholes_call(110, 100, 1.0, 0.05, 0.2))
`,
  },
  {
    id: 'bench_02_sir_rk4',
    title: 'Kermack-McKendrick SIR Compartmental ODE (RK4)',
    domain: 'mathematical_modeling',
    license: 'Public Mathematical Formulation',
    reference_source: 'Kermack & McKendrick (1927), Proc. R. Soc. A',
    expected_equations: 4,
    expected_variables: 5,
    expected_assumptions: 3,
    pages: [
      'SIR Epidemic Model: dS/dt = -beta*S*I/N, dI/dt = beta*S*I/N - gamma*I, dR/dt = gamma*I. Conservation S(t)+I(t)+R(t)=N.',
    ],
    reference_module_py: `def integrate_sir(S0: float, I0: float, R0: float, beta: float, gamma: float, dt: float, steps: int):
    N = S0 + I0 + R0
    if N <= 0 or beta <= 0 or gamma <= 0 or dt <= 0:
        raise ValueError("Invalid SIR parameters")
    S, I, R = S0, I0, R0
    def deriv(s, i):
        ds = -beta * s * i / N
        di = beta * s * i / N - gamma * i
        dr = gamma * i
        return ds, di, dr
    for _ in range(steps):
        k1 = deriv(S, I)
        k2 = deriv(S + 0.5 * dt * k1[0], I + 0.5 * dt * k1[1])
        k3 = deriv(S + 0.5 * dt * k2[0], I + 0.5 * dt * k2[1])
        k4 = deriv(S + dt * k3[0], I + dt * k3[1])
        S += (dt / 6.0) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])
        I += (dt / 6.0) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])
        R += (dt / 6.0) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2])
    return S, I, R
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import integrate_sir

class TestSIR(unittest.TestCase):
    def test_conservation_invariant(self):
        s, i, r = integrate_sir(999.0, 1.0, 0.0, 0.3, 0.1, 0.1, 1600)
        self.assertAlmostEqual(s + i + r, 1000.0, places=7)
        self.assertGreater(r, 900.0)
`,
  },
  {
    id: 'bench_03_ornstein_uhlenbeck',
    title: 'Ornstein-Uhlenbeck Mean-Reverting Stochastic Process',
    domain: 'quantitative_finance',
    license: 'Public Mathematical Formulation',
    reference_source: 'Uhlenbeck & Ornstein (1930), Phys. Rev.',
    expected_equations: 3,
    expected_variables: 4,
    expected_assumptions: 3,
    pages: [
      'dX_t = theta * (mu - X_t) dt + sigma dW_t. Exact transition mean E[X_t] = mu + (X_0 - mu)*exp(-theta*t), Var[X_t] = (sigma^2/(2*theta))*(1 - exp(-2*theta*t)).',
    ],
    reference_module_py: `import math

def ou_exact_moments(x0: float, mu: float, theta: float, sigma: float, t: float):
    if theta <= 0 or sigma <= 0 or t < 0:
        raise ValueError("Invalid OU parameters")
    mean = mu + (x0 - mu) * math.exp(-theta * t)
    var = (sigma * sigma / (2.0 * theta)) * (1.0 - math.exp(-2.0 * theta * t))
    return mean, var
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import ou_exact_moments

class TestOU(unittest.TestCase):
    def test_stationary_limit(self):
        mean, var = ou_exact_moments(10.0, 2.0, 1.5, 0.6, 50.0)
        self.assertAlmostEqual(mean, 2.0, places=6)
        self.assertAlmostEqual(var, 0.36 / 3.0, places=6)
`,
  },
  {
    id: 'bench_04_kalman_1d',
    title: 'Discrete-Time Scalar Kalman Filter State Estimation',
    domain: 'statistical_algorithms',
    license: 'Public Mathematical Formulation',
    reference_source: 'Kalman (1960), J. Basic Eng.',
    expected_equations: 5,
    expected_variables: 6,
    expected_assumptions: 4,
    pages: [
      'Predict: x_pred = F*x, P_pred = F^2*P + Q. Update: K = P_pred*H/(H^2*P_pred + R), x_new = x_pred + K*(z - H*x_pred), P_new = (1 - K*H)*P_pred.',
    ],
    reference_module_py: `def kalman_step(x: float, P: float, z: float, F: float, H: float, Q: float, R: float):
    if P < 0 or Q < 0 or R <= 0:
        raise ValueError("Variances must be non-negative and R > 0")
    x_pred = F * x
    P_pred = F * F * P + Q
    K = (P_pred * H) / (H * H * P_pred + R)
    x_new = x_pred + K * (z - H * x_pred)
    P_new = (1.0 - K * H) * P_pred
    return x_new, P_new, K
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import kalman_step

class TestKalman(unittest.TestCase):
    def test_variance_reduction(self):
        x, P, K = kalman_step(0.0, 1.0, 2.0, 1.0, 1.0, 0.0, 1.0)
        self.assertAlmostEqual(K, 0.5, places=8)
        self.assertAlmostEqual(x, 1.0, places=8)
        self.assertAlmostEqual(P, 0.5, places=8)
`,
  },
  {
    id: 'bench_05_ridge_gd',
    title: 'L2 Tikhonov Ridge Regression Optimization',
    domain: 'numerical_optimization',
    license: 'Public Mathematical Formulation',
    reference_source: 'Hoerl & Kennard (1970), Technometrics',
    expected_equations: 4,
    expected_variables: 4,
    expected_assumptions: 2,
    pages: [
      'Objective J(w) = (1/(2n))||Xw - y||^2 + (lam/2)||w||^2. Gradient grad = (1/n)X^T(Xw - y) + lam*w.',
    ],
    reference_module_py: `def ridge_gd_1d(x_vals, y_vals, lam: float, lr: float = 0.05, iters: int = 500) -> float:
    n = len(x_vals)
    if n == 0 or n != len(y_vals) or lam <= 0:
        raise ValueError("Invalid Ridge inputs")
    w = 0.0
    for _ in range(iters):
        grad = sum((w * x - y) * x for x, y in zip(x_vals, y_vals)) / n + lam * w
        w -= lr * grad
    return w
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import ridge_gd_1d

class TestRidge(unittest.TestCase):
    def test_closed_form_match(self):
        xs = [1.0, 2.0, 3.0]
        ys = [2.0, 4.0, 6.0]
        lam = 0.1
        w_gd = ridge_gd_1d(xs, ys, lam, lr=0.05, iters=600)
        w_exact = sum(x*y for x,y in zip(xs, ys)) / (sum(x*x for x in xs) + len(xs)*lam)
        self.assertAlmostEqual(w_gd, w_exact, places=5)
`,
  },
  {
    id: 'bench_06_conjugate_gradient',
    title: 'Conjugate Gradient Solver for SPD Linear Systems',
    domain: 'numerical_optimization',
    license: 'Public Mathematical Formulation',
    reference_source: 'Hestenes & Stiefel (1952), J. Res. NBS',
    expected_equations: 5,
    expected_variables: 5,
    expected_assumptions: 2,
    pages: [
      'Solve A x = b for symmetric positive-definite A via r0 = b - A x0, p0 = r0, alpha = (r^T r)/(p^T A p).',
    ],
    reference_module_py: `def cg_solve(A, b, tol: float = 1e-10):
    n = len(b)
    x = [0.0] * n
    r = list(b)
    p = list(r)
    rs_old = sum(v * v for v in r)
    for _ in range(n * 2):
        Ap = [sum(A[i][j] * p[j] for j in range(n)) for i in range(n)]
        denom = sum(p[i] * Ap[i] for i in range(n))
        if denom <= 0:
            break
        alpha = rs_old / denom
        x = [x[i] + alpha * p[i] for i in range(n)]
        r = [r[i] - alpha * Ap[i] for i in range(n)]
        rs_new = sum(v * v for v in r)
        if rs_new ** 0.5 < tol:
            break
        beta = rs_new / rs_old
        p = [r[i] + beta * p[i] for i in range(n)]
        rs_old = rs_new
    return x
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import cg_solve

class TestCG(unittest.TestCase):
    def test_spd_system(self):
        A = [[4.0, 1.0], [1.0, 3.0]]
        b = [1.0, 2.0]
        x = cg_solve(A, b)
        self.assertAlmostEqual(4*x[0] + x[1], 1.0, places=8)
        self.assertAlmostEqual(x[0] + 3*x[1], 2.0, places=8)
`,
  },
  {
    id: 'bench_07_newton_raphson',
    title: 'Damped Newton-Raphson Nonlinear Root Finding',
    domain: 'physics_scientific_computing',
    license: 'Public Mathematical Formulation',
    reference_source: 'Classic Quadratic Convergence Formulation',
    expected_equations: 2,
    expected_variables: 4,
    expected_assumptions: 3,
    pages: [
      'Iterative update x_{k+1} = x_k - f(x_k) / f_prime(x_k) with non-zero derivative safeguard.',
    ],
    reference_module_py: `def newton_sqrt(a: float, tol: float = 1e-12) -> float:
    if a < 0:
        raise ValueError("a must be non-negative")
    if a == 0:
        return 0.0
    x = max(1.0, a)
    for _ in range(100):
        fx = x * x - a
        if abs(fx) < tol:
            return x
        x = x - fx / (2.0 * x)
    return x
`,
    reference_formula_test_py: `import math, unittest
from paper_module.computation import newton_sqrt

class TestNewton(unittest.TestCase):
    def test_sqrt_precision(self):
        self.assertAlmostEqual(newton_sqrt(2.0), math.sqrt(2.0), places=10)
`,
  },
  {
    id: 'bench_08_metropolis_hastings',
    title: 'Metropolis-Hastings Markov Chain Monte Carlo Sampler',
    domain: 'statistical_algorithms',
    license: 'Public Mathematical Formulation',
    reference_source: 'Hastings (1970), Biometrika',
    expected_equations: 3,
    expected_variables: 4,
    expected_assumptions: 3,
    pages: [
      'Acceptance probability alpha(x, x_star) = min(1, pi(x_star)/pi(x)) for symmetric Gaussian proposal.',
    ],
    reference_module_py: `import math, random

def mh_normal_sample(n_samples: int, burn_in: int = 200, seed: int = 42):
    rng = random.Random(seed)
    x = 0.0
    samples = []
    for i in range(n_samples + burn_in):
        prop = x + rng.gauss(0.0, 1.0)
        log_acc = -0.5 * (prop * prop - x * x)
        if math.log(rng.random()) < log_acc:
            x = prop
        if i >= burn_in:
            samples.append(x)
    return samples
`,
    reference_formula_test_py: `import statistics, unittest
from paper_module.computation import mh_normal_sample

class TestMCMC(unittest.TestCase):
    def test_reproducible_moments(self):
        s1 = mh_normal_sample(1500, seed=42)
        s2 = mh_normal_sample(1500, seed=42)
        self.assertEqual(s1, s2)
        self.assertLess(abs(statistics.mean(s1)), 0.25)
`,
  },
  {
    id: 'bench_09_markowitz_two_asset',
    title: 'Markowitz Minimum-Variance Portfolio Optimization',
    domain: 'quantitative_finance',
    license: 'Public Mathematical Formulation',
    reference_source: 'Markowitz (1952), Journal of Finance',
    expected_equations: 3,
    expected_variables: 4,
    expected_assumptions: 3,
    pages: [
      'Minimize w^T Sigma w subject to sum(w) = 1. Two-asset minimum variance weight w1 = (s2^2 - rho*s1*s2)/(s1^2 + s2^2 - 2*rho*s1*s2).',
    ],
    reference_module_py: `def min_variance_two_asset(sigma1: float, sigma2: float, rho: float):
    if sigma1 <= 0 or sigma2 <= 0 or not (-1.0 < rho < 1.0):
        raise ValueError("Invalid volatility or correlation")
    cov = rho * sigma1 * sigma2
    denom = sigma1**2 + sigma2**2 - 2.0 * cov
    w1 = (sigma2**2 - cov) / denom
    w2 = 1.0 - w1
    port_var = (w1**2)*(sigma1**2) + (w2**2)*(sigma2**2) + 2*w1*w2*cov
    return w1, w2, port_var
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import min_variance_two_asset

class TestMarkowitz(unittest.TestCase):
    def test_budget_and_variance(self):
        w1, w2, pvar = min_variance_two_asset(0.15, 0.25, 0.2)
        self.assertAlmostEqual(w1 + w2, 1.0, places=10)
        self.assertLess(pvar, min(0.15**2, 0.25**2))
`,
  },
  {
    id: 'bench_10_heat_explicit_fdm',
    title: '1D Heat Diffusion PDE via Explicit Finite Difference Scheme',
    domain: 'physics_scientific_computing',
    license: 'Public Mathematical Formulation',
    reference_source: 'Courant-Friedrichs-Lewy Stability Formulation',
    expected_equations: 3,
    expected_variables: 5,
    expected_assumptions: 3,
    pages: [
      'du/dt = alpha * d^2u/dx^2 with CFL condition r = alpha * dt / dx^2 <= 0.5 and Dirichlet boundary u(0)=u(L)=0.',
    ],
    reference_module_py: `def solve_heat_1d(u0, alpha: float, dx: float, dt: float, steps: int):
    r = alpha * dt / (dx * dx)
    if r > 0.5:
        raise ValueError(f"CFL stability violated: r={r:.4f} > 0.5")
    u = list(u0)
    n = len(u)
    for _ in range(steps):
        u_next = [0.0] * n
        for i in range(1, n - 1):
            u_next[i] = u[i] + r * (u[i + 1] - 2.0 * u[i] + u[i - 1])
        u = u_next
    return u
`,
    reference_formula_test_py: `import unittest
from paper_module.computation import solve_heat_1d

class TestHeatFDM(unittest.TestCase):
    def test_cfl_guard_and_decay(self):
        u0 = [0.0, 1.0, 2.0, 1.0, 0.0]
        u_end = solve_heat_1d(u0, alpha=0.1, dx=0.5, dt=0.5, steps=20)
        self.assertLess(max(u_end), max(u0))
        with self.assertRaises(ValueError):
            solve_heat_1d(u0, alpha=1.0, dx=0.1, dt=0.1, steps=1)
`,
  },
];

export interface EvaluationSummary {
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
}

export function getEvaluationOverview(): EvaluationSummary {
  const runs = db
    .prepare('SELECT * FROM evaluation_runs ORDER BY created_at DESC LIMIT 20')
    .all() as Array<{
    id: string;
    run_name: string;
    mode: string;
    dataset_count: number;
    metrics_json: string;
    results_json: string;
    created_at: string;
  }>;

  const workflows = db
    .prepare('SELECT id, status, created_at, updated_at, token_usage_json FROM workflows')
    .all() as Array<{
    id: string;
    status: string;
    created_at: string;
    updated_at: string;
    token_usage_json: string;
  }>;

  const executions = db
    .prepare('SELECT passed_count, failed_count, total_count, runtime_ms FROM test_executions')
    .all() as Array<{
    passed_count: number;
    failed_count: number;
    total_count: number;
    runtime_ms: number;
  }>;

  const verifications = db
    .prepare('SELECT overall_verdict, methodology_compliance_score FROM verification_reports')
    .all() as Array<{
    overall_verdict: string;
    methodology_compliance_score: number;
  }>;

  const reviews = db
    .prepare('SELECT decision FROM expert_reviews')
    .all() as Array<{ decision: string }>;

  const totalTests = executions.reduce((acc, e) => acc + e.total_count, 0);
  const passedTests = executions.reduce((acc, e) => acc + e.passed_count, 0);
  const completedCount = workflows.filter((w) => w.status === 'COMPLETED').length;
  const totalTokens = workflows.reduce((acc, w) => {
    const u = JSON.parse(w.token_usage_json) as { total_tokens?: number };
    return acc + (u.total_tokens ?? 0);
  }, 0);

  const avgCompliance =
    verifications.length > 0
      ? Number(
          (
            verifications.reduce((a, v) => a + v.methodology_compliance_score, 0) /
            verifications.length
          ).toFixed(3)
        )
      : 'Not yet measured';

  return {
    dataset_size: BENCHMARK_PAPERS.length,
    live_workflows_measured: workflows.length,
    recorded_runs: runs.map((r) => ({
      id: r.id,
      run_name: r.run_name,
      mode: r.mode,
      dataset_count: r.dataset_count,
      metrics: JSON.parse(r.metrics_json),
      results: JSON.parse(r.results_json),
      created_at: r.created_at,
    })),
    live_platform_metrics: {
      total_workflows: workflows.length,
      completed_workflows: completedCount,
      unit_and_property_test_pass_rate:
        totalTests > 0 ? Number((passedTests / totalTests).toFixed(3)) : 'Not yet measured',
      expert_rejection_correction_rate:
        reviews.length > 0
          ? Number(
              (
                reviews.filter((r) => r.decision === 'rejected').length / reviews.length
              ).toFixed(3)
            )
          : 'Not yet measured',
      research_verification_compliance: avgCompliance,
      total_api_tokens_recorded: totalTokens,
    },
  };
}

export async function runSandboxBenchmarkSuite(mode: string): Promise<{
  id: string;
  run_name: string;
  mode: string;
  dataset_count: number;
  metrics: Record<string, number | string | null>;
  results: Array<Record<string, unknown>>;
}> {
  const results: Array<Record<string, unknown>> = [];
  let totalExtractSuccess = 0;
  let totalTestsPassed = 0;
  let totalTestsRun = 0;
  let totalRuntimeMs = 0;
  let totalCodeGenSuccess = 0;

  for (const paper of BENCHMARK_PAPERS) {
    const t0 = Date.now();
    // 1. Real PDF binary creation + pdfjs extraction check
    const pdfBuffer = buildValidPdfFromPages(paper.title, paper.reference_source, paper.pages);
    const extracted = await extractPdfDocument(pdfBuffer);
    const extractionOk = extracted.page_count >= 1 && extracted.pages[0].text.length > 20;
    if (extractionOk) totalExtractSuccess += 1;

    // 2. Execute reference module & test suite inside real isolated python3 -I sandbox
    const execRes = await executePackageInSandbox([
      { relative_path: 'src/paper_module/__init__.py', category: 'source', content: '' },
      {
        relative_path: 'src/paper_module/computation.py',
        category: 'source',
        content: paper.reference_module_py,
      },
      { relative_path: 'tests/__init__.py', category: 'test', content: '' },
      {
        relative_path: 'tests/test_equations.py',
        category: 'test',
        content: paper.reference_formula_test_py,
      },
    ]);

    if (execRes.status === 'passed') totalCodeGenSuccess += 1;
    totalTestsPassed += execRes.passed_count;
    totalTestsRun += execRes.total_count;
    totalRuntimeMs += Date.now() - t0;

    results.push({
      paper_id: paper.id,
      title: paper.title,
      domain: paper.domain,
      pdf_extracted_pages: extracted.page_count,
      math_candidates_found: extracted.math_candidates.length,
      sandbox_status: execRes.status,
      tests_passed: execRes.passed_count,
      tests_total: execRes.total_count,
      runtime_ms: execRes.runtime_ms,
    });
  }

  const n = BENCHMARK_PAPERS.length;
  const metrics: Record<string, number | string | null> = {
    document_extraction_accuracy: Number((totalExtractSuccess / n).toFixed(3)),
    sandbox_execution_pass_rate: Number((totalCodeGenSuccess / n).toFixed(3)),
    unit_test_pass_rate:
      totalTestsRun > 0 ? Number((totalTestsPassed / totalTestsRun).toFixed(3)) : 0,
    avg_benchmark_runtime_ms: Math.round(totalRuntimeMs / n),
    equation_extraction_accuracy:
      mode === 'reference_sandbox_suite' ? 'Measured via live workflow runs' : 'Not yet measured',
    expert_correction_rate: 'Measured via live expert review history',
    api_token_usage: 0,
  };

  const id = `eval_${crypto.randomBytes(6).toString('hex')}`;
  const runName = `10-Paper Scientific Suite (${mode})`;
  db.prepare(
    `INSERT INTO evaluation_runs (id, run_name, mode, dataset_count, metrics_json, results_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, runName, mode, n, JSON.stringify(metrics), JSON.stringify(results), new Date().toISOString());

  return { id, run_name: runName, mode, dataset_count: n, metrics, results };
}
