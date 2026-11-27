# PaperSpecification Schema

`PaperSpecification` is enforced via Zod (TypeScript server) and Pydantic v2 (`paper2module/app/schemas/paper_specification.py`).

## Required Top-Level Fields

- `paper_metadata` (title, authors, year, venue, DOI/arXiv, abstract, source_filename, page_count)
- `research_objective`, `domain`, `methodology`
- `research_contributions` (with `page_reference`, `evidence_quote`, `is_explicit_fact`)
- `mathematical_equations` (with `latex`, `symbolic_expression`, `interpretable`, `ambiguity_note`, `page_reference`)
- `variables`, `constants`, `units`
- `assumptions`, `boundary_conditions`
- `algorithm_steps`, `input_contracts`, `output_contracts`, `computational_dependencies`
- `experimental_methodology`, `expected_properties`
- `source_page_references`, `unresolved_questions`, `confidence_limitations`
- `expert_review_status`, `specification_version`
