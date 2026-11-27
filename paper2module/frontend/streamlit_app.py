from __future__ import annotations

import os
import requests
import streamlit as st

API_BASE = os.getenv("PAPER2MODULE_API_URL", "http://localhost:8000/api/v1")

st.set_page_config(page_title="Paper2Module Research Workbench", layout="wide")
st.title("Paper2Module — Research Paper to Executable Python Engineering")

page = st.sidebar.radio(
    "Workspace",
    [
        "Dashboard",
        "Paper Upload",
        "Research Analysis",
        "Expert Review",
        "Code Generation",
        "Testing",
        "Verification",
        "Final Research Package",
    ],
)

if page == "Dashboard":
    st.subheader("System Health & Active Workflows")
    try:
        health = requests.get(f"{API_BASE}/health", timeout=5).json()
        st.json(health)
    except Exception as exc:
        st.warning(f"FastAPI backend unreachable at {API_BASE}: {exc}")

elif page == "Paper Upload":
    st.subheader("Upload Academic Paper (PDF)")
    uploaded = st.file_uploader("Select PDF", type=["pdf"])
    if uploaded is not None and st.button("Upload & Extract"):
        resp = requests.post(
            f"{API_BASE}/papers/upload",
            files={"file": (uploaded.name, uploaded.getvalue(), "application/pdf")},
            timeout=30,
        )
        st.json(resp.json())

elif page == "Expert Review":
    st.subheader("Human-in-the-Loop Specification Review")
    wf_id = st.text_input("Workflow ID")
    comments = st.text_area("Expert Review Comments")
    col1, col2 = st.columns(2)
    if col1.button("Approve & Resume") and wf_id:
        res = requests.post(
            f"{API_BASE}/workflows/{wf_id}/approve",
            json={"reviewer_label": "Streamlit Reviewer", "comments": comments},
            timeout=15,
        )
        st.json(res.json())
    if col2.button("Reject & Revise") and wf_id:
        res = requests.post(
            f"{API_BASE}/workflows/{wf_id}/reject",
            json={"reviewer_label": "Streamlit Reviewer", "comments": comments or "Needs revision"},
            timeout=15,
        )
        st.json(res.json())
else:
    st.info(f"Select a workflow in the FastAPI backend ({API_BASE}) to inspect {page}.")
