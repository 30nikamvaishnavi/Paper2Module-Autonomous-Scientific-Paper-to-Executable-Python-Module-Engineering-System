import { buildValidPdfFromPages } from './pdfProcessor.js';

export interface SamplePaperDefinition {
  id: string;
  title: string;
  authors: string;
  domain: string;
  filename: string;
  summary: string;
  pages: string[];
}

export const SAMPLE_PAPERS: SamplePaperDefinition[] = [
  {
    id: 'black_scholes_1973',
    title: 'Option Pricing Under Log-Normal Diffusion (Black-Scholes-Merton Formulation)',
    authors: 'F. Black, M. Scholes, R. C. Merton (Reference Formulation)',
    domain: 'quantitative_finance',
    filename: 'black_scholes_merton_reference.pdf',
    summary:
      'Continuous-time European call/put option valuation PDE, closed-form analytical solution, Greeks, and put-call parity boundary conditions.',
    pages: [
      `Option Pricing Under Log-Normal Diffusion: Black-Scholes-Merton Formulation
Authors: Fischer Black, Myron Scholes, Robert C. Merton (Reference Benchmark Paper)
Domain: Quantitative Finance & Stochastic Calculus

Abstract:
We formulate the continuous-time valuation of European contingent claims on a non-dividend-paying underlying asset following geometric Brownian motion. By constructing a continuously rebalanced delta-hedged portfolio, stochastic risk is eliminated instantaneously, yielding a parabolic partial differential equation and a closed-form analytical valuation formula for European call and put contracts.

1. Research Objective and Assumptions
The objective is to determine the arbitrage-free fair value C(S, t) and P(S, t) of European call and put options given spot price S > 0, strike price K > 0, time to maturity T > 0, constant risk-free interest rate r >= 0, and constant instantaneous volatility sigma > 0.

Key Modeling Assumptions (Page 1):
A1. The underlying asset price S_t follows Geometric Brownian Motion: dS_t = mu * S_t dt + sigma * S_t dW_t.
A2. Markets are frictionless: no transaction costs, taxes, or short-selling restrictions.
A3. The risk-free rate r and volatility sigma are known and constant over [0, T].
A4. Trading occurs continuously and the asset pays no dividends during [0, T].
A5. No arbitrage opportunities exist.`,
      `2. Mathematical Model and Governing Equations (Page 2)
Applying Ito's Lemma to V(S, t) and enforcing the no-arbitrage risk-free return condition yields the Black-Scholes Partial Differential Equation:
(Eq. 1) dV/dt + (1/2) * sigma^2 * S^2 * (d^2 V / dS^2) + r * S * (dV / dS) - r * V = 0

Boundary and Terminal Conditions (Page 2):
BC1 (Call Terminal Payoff): C(S, T) = max(S - K, 0)
BC2 (Put Terminal Payoff): P(S, T) = max(K - S, 0)
BC3 (Zero-Spot Boundary): C(0, t) = 0, P(0, t) = K * exp(-r * (T - t))

Closed-Form Analytical Solution for Time to Maturity tau = T - t > 0:
(Eq. 2) d1 = (ln(S / K) + (r + 0.5 * sigma^2) * tau) / (sigma * sqrt(tau))
(Eq. 3) d2 = d1 - sigma * sqrt(tau)
(Eq. 4) C = S * N(d1) - K * exp(-r * tau) * N(d2)
(Eq. 5) P = K * exp(-r * tau) * N(-d2) - S * N(-d1)
where N(x) = 0.5 * (1 + erf(x / sqrt(2))) is the standard normal cumulative distribution function.

3. Greeks and Put-Call Parity Invariant (Page 2)
(Eq. 6) Delta_call = N(d1), Delta_put = N(d1) - 1
(Eq. 7) Put-Call Parity: C - P = S - K * exp(-r * tau)

4. Algorithm Steps and Experimental Reference Benchmark (Page 3)
Step 1: Validate S > 0, K > 0, tau >= 0, sigma > 0, and finite r. Handle tau == 0 via intrinsic payoff max(S - K, 0) or max(K - S, 0).
Step 2: Compute d1 and d2 using natural logarithm and square root.
Step 3: Evaluate standard normal CDF N(d1), N(d2), N(-d1), N(-d2) via error function erf.
Step 4: Compute option prices C, P and sensitivities (Delta, Gamma, Vega).
Reference Benchmark Case (Page 3):
For S = 100.0, K = 100.0, tau = 1.0 year, r = 0.05, sigma = 0.20:
Expected European Call Price C = 10.4506 (tolerance 1e-4), Put Price P = 5.5735 (tolerance 1e-4), Put-Call Parity residual |C - P - (S - K*exp(-r*tau))| < 1e-12.`,
    ],
  },
  {
    id: 'sir_epidemic_kermack',
    title: 'Compartmental SIR Epidemic Dynamics via Fourth-Order Runge-Kutta Integration',
    authors: 'W. O. Kermack, A. G. McKendrick (Numerical Reference Formulation)',
    domain: 'mathematical_modeling',
    filename: 'sir_epidemic_rk4_reference.pdf',
    summary:
      'Nonlinear coupled ODE system for Susceptible-Infectious-Recovered population dynamics with mass-conservation invariant and R0 threshold.',
    pages: [
      `Compartmental SIR Epidemic Dynamics via Fourth-Order Runge-Kutta Integration
Authors: W. O. Kermack, A. G. McKendrick (Numerical Formulation)
Domain: Mathematical Modeling & Dynamical Systems

Abstract:
We present a deterministic compartmental model partitioning a closed homogeneous population of total size N into Susceptible S(t), Infectious I(t), and Recovered R(t) classes. The resulting nonlinear ordinary differential equations are solved numerically using classical fourth-order Runge-Kutta (RK4) integration while verifying population conservation and epidemic threshold behavior.

1. Research Objective and Assumptions (Page 1)
Model the temporal evolution of an infectious outbreak across time horizon [0, T] with step size dt > 0.
Assumptions:
A1. Closed population with zero births/deaths: S(t) + I(t) + R(t) = N = constant.
A2. Homogeneous mixing with constant transmission rate beta > 0 and recovery rate gamma > 0.
A3. Non-negative initial populations: S(0) >= 0, I(0) >= 0, R(0) >= 0, and N > 0.

2. Governing Differential Equations (Page 2)
(Eq. 1) dS/dt = -beta * S * I / N
(Eq. 2) dI/dt = beta * S * I / N - gamma * I
(Eq. 3) dR/dt = gamma * I
(Eq. 4) Basic Reproduction Number: R0 = beta / gamma

3. RK4 Numerical Algorithm and Reference Benchmark (Page 2)
Step 1: Validate S0 >= 0, I0 >= 0, R0_init >= 0, beta > 0, gamma > 0, dt > 0, steps >= 1.
Step 2: At each step n, evaluate k1, k2, k3, k4 slopes of (dS/dt, dI/dt, dR/dt) and advance state: y_{n+1} = y_n + (dt/6)*(k1 + 2*k2 + 2*k3 + k4).
Step 3: Track mass conservation error |S(t) + I(t) + R(t) - N| and peak infectious count I_max.
Benchmark Scenario: N = 1000.0, S0 = 999.0, I0 = 1.0, R_init = 0.0, beta = 0.3, gamma = 0.1 (R0 = 3.0), dt = 0.1, T = 160 days.
Expected properties: S(t) is monotonically non-increasing, R(t) is monotonically non-decreasing, S+I+R == 1000.0 within 1e-9, and final recovered R(160) converges near 940.5.`,
    ],
  },
  {
    id: 'ridge_gradient_descent',
    title: 'L2-Regularized Ridge Regression via Exact Cholesky/Gaussian Elimination and Gradient Descent',
    authors: 'A. E. Hoerl, R. W. Kennard (Numerical Optimization Reference)',
    domain: 'numerical_optimization',
    filename: 'ridge_optimization_reference.pdf',
    summary:
      'Convex quadratic optimization formulation comparing closed-form normal equations against gradient descent with Lipschitz step-size bound.',
    pages: [
      `L2-Regularized Ridge Regression: Closed-Form and First-Order Optimization
Authors: A. E. Hoerl, R. W. Kennard (Numerical Reference)
Domain: Numerical Optimization & Statistical Algorithms

Abstract:
Ill-conditioned linear regression problems exhibit high variance under ordinary least squares. Adding an L2 Tikhonov penalty lambda * ||w||_2^2 produces a strictly convex objective with a unique global minimizer. We derive both the exact normal equation solution and gradient descent with convergence guarantees.

1. Objective Function and Assumptions (Page 1)
Given design matrix X in R^{n x d}, target vector y in R^n, and regularization parameter lambda > 0:
(Eq. 1) J(w) = (1 / (2n)) * ||X w - y||_2^2 + (lambda / 2) * ||w||_2^2
Assumptions:
A1. n >= 1 samples and d >= 1 features, all finite real numbers.
A2. Regularization penalty lambda > 0 ensures Hessian H = (1/n) X^T X + lambda * I is strictly positive definite.

2. Optimality and Iterative Algorithm (Page 2)
(Eq. 2) Gradient: grad_J(w) = (1/n) * X^T (X w - y) + lambda * w
(Eq. 3) Closed-Form Solution: w* = (X^T X + n * lambda * I)^{-1} X^T y
(Eq. 4) Gradient Descent Update: w_{k+1} = w_k - eta * grad_J(w_k) until ||grad_J(w_k)||_2 < tol.

Reference Benchmark (Page 2):
For well-conditioned X, y and lambda = 0.1, gradient descent with learning rate eta = 0.05 converges to the closed-form solution w* within ||w_gd - w*||_2 < 1e-6 and objective J(w_gd) <= J(0).`,
    ],
  },
];

export function generateSamplePaperPdf(sampleId: string): {
  sample: SamplePaperDefinition;
  buffer: Buffer;
} {
  const sample = SAMPLE_PAPERS.find((s) => s.id === sampleId);
  if (!sample) {
    throw new Error(`Unknown sample paper ID: ${sampleId}`);
  }
  const buffer = buildValidPdfFromPages(sample.title, sample.authors, sample.pages);
  return { sample, buffer };
}
