from __future__ import annotations

from typing import Any, Dict, List
import sympy as sp

from app.schemas.paper_specification import PaperSpecification


def validate_symbolic_equations(spec: PaperSpecification) -> List[Dict[str, Any]]:
    """Validate symbolic expressions in PaperSpecification using SymPy parsing."""
    results: List[Dict[str, Any]] = []
    for eq in spec.mathematical_equations:
        expr_text = (eq.symbolic_expression or "").strip()
        if not expr_text:
            results.append({
                "equation_id": eq.equation_id,
                "sympy_valid": False,
                "reason": "No symbolic expression provided",
            })
            continue
        try:
            rhs = expr_text.split("=", 1)[1].strip() if "=" in expr_text else expr_text
            parsed = sp.sympify(rhs)
            results.append({
                "equation_id": eq.equation_id,
                "sympy_valid": True,
                "free_symbols": sorted(str(s) for s in parsed.free_symbols),
            })
        except Exception as exc:
            results.append({
                "equation_id": eq.equation_id,
                "sympy_valid": False,
                "reason": str(exc),
            })
    return results
