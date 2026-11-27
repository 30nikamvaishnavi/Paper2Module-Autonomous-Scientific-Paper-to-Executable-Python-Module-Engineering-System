from __future__ import annotations

from crewai import Agent, LLM

from app.core.config import settings


def get_gemini_llm() -> LLM:
    return LLM(model=f"gemini/{settings.gemini_model}", api_key=settings.gemini_api_key)


def build_research_paper_analyst(llm: LLM) -> Agent:
    return Agent(
        role="Research Paper Analyst",
        goal="Extract accurate metadata, objectives, contributions, and methodology with strict page-level provenance without fabricating claims.",
        backstory="Principal scientific literature analyst specializing in empirical verification and citation fidelity.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_mathematical_modeling_agent(llm: LLM) -> Agent:
    return Agent(
        role="Mathematical Modeling Agent",
        goal="Formalize equations, variables, constants, units, assumptions, and boundary conditions into SymPy-consistent expressions.",
        backstory="Applied mathematician focused on PDEs, stochastic calculus, numerical analysis, and symbolic consistency.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_algorithm_architect_agent(llm: LLM) -> Agent:
    return Agent(
        role="Algorithm Architect Agent",
        goal="Decompose mathematical models into modular algorithm steps, strict input/output contracts, and invariant properties.",
        backstory="Senior scientific software architect designing deterministic numerical libraries.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_python_code_generator_agent(llm: LLM) -> Agent:
    return Agent(
        role="Python Code Generation Agent",
        goal="Generate modular, typed Python 3.11 packages strictly from the expert-approved PaperSpecification.",
        backstory="Staff scientific Python engineer writing clean NumPy/SciPy/Pydantic-typed packages.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_test_engineering_agent(llm: LLM) -> Agent:
    return Agent(
        role="Test Engineering Agent",
        goal="Write independent unit, edge-case, numerical stability, and Hypothesis property-based tests.",
        backstory="Verification engineer specializing in mathematical invariants and differential testing.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_research_verification_agent(llm: LLM) -> Agent:
    return Agent(
        role="Research Verification Agent",
        goal="Audit generated code and execution results against the approved paper methodology, distinguishing test pass from research reproduction.",
        backstory="Independent scientific peer reviewer verifying faithfulness to published algorithms.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )


def build_documentation_agent(llm: LLM) -> Agent:
    return Agent(
        role="Documentation Agent",
        goal="Produce technical implementation notes, assumption documentation, usage examples, and reproducibility guides.",
        backstory="Research software technical writer focused on reproducible computational science.",
        llm=llm,
        verbose=False,
        allow_delegation=False,
    )
