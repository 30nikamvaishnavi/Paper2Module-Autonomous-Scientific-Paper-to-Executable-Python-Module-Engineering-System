# CrewAI Multi-Agent Design

1. **Agent 1 — Research Paper Analyst**: Extracts bibliographic metadata, objective, domain, explicit vs. interpreted contributions, and experimental setup with page references.
2. **Agent 2 — Mathematical Modeling Agent**: Extracts equations (LaTeX + SymPy-compatible expressions), variables, constants, units, assumptions, and boundary conditions; flags unparseable expressions.
3. **Agent 3 — Algorithm Architect Agent**: Converts equations and methodology into ordered algorithm steps, typed input/output contracts, dependencies, and invariant properties.
4. **Agent 4 — Python Code Generation Agent**: Generates modular Python 3.11 package files (`models.py`, `equations.py`, `algorithms.py`, `computation.py`, `validation.py`) strictly from the expert-approved specification.
5. **Agent 5 — Test Engineering Agent**: Generates independent unit, edge-case, numerical stability, and property-based invariant tests.
6. **Agent 6 — Research Verification Agent**: Audits the implementation and execution results against the approved specification; explicitly separates test pass from methodology reproduction.
7. **Agent 7 — Documentation Agent**: Produces `implementation_notes.md`, `README.md`, and reproducibility instructions.
