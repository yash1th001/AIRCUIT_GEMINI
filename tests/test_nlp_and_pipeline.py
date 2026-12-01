from types import SimpleNamespace
import pytest

from backend import server
from backend.nlp_pipeline import (
    compute_bias_statistics,
    compute_hybrid_similarity,
    compute_lexical_similarity,
    split_resume_sections,
    verify_tailored_grounding,
)


def test_strip_pii_masks_email_and_phone():
    raw = "Jane Doe\njane.doe@example.com | +1 (555) 234-5678\nML Engineer"
    cleaned = server.strip_pii(raw)
    assert "jane.doe@example.com" not in cleaned
    assert "234-5678" not in cleaned
    assert "[EMAIL]" in cleaned
    assert "[PHONE]" in cleaned


def test_detect_bias_signals_flags_demographic_fields():
    text = "DOB: 1999-01-01\nGender: Female\nMarital Status: Single\nSkills: Python"
    flag = server.detect_bias_signals(text)
    assert flag is not None
    assert "gender" in flag
    assert "marital_status" in flag
    assert server.detect_bias_signals("Experienced ML Engineer building PyTorch pipelines.") is None


def test_split_resume_sections_extracts_headers():
    resume = (
        "SUMMARY\nML engineer.\n\n"
        "WORK EXPERIENCE\nBuilt RAG systems.\n\n"
        "SKILLS\nPython, PyTorch, FastAPI"
    )
    sections = split_resume_sections(resume)
    assert "summary" in sections
    assert "work_experience" in sections
    assert "skills" in sections


def test_lexical_similarity_prefers_relevant_resume():
    jd = "Looking for a Machine Learning Engineer with PyTorch, FastAPI, and NLP experience."
    relevant = "Machine Learning Engineer skilled in PyTorch, NLP transformers, and FastAPI."
    unrelated = "Pastry chef with 5 years experience in French bakery operations."
    assert compute_lexical_similarity(relevant, jd) > compute_lexical_similarity(unrelated, jd)
    assert compute_lexical_similarity("", jd) == 0.0


@pytest.mark.anyio
async def test_hybrid_similarity_with_mock_embeddings_and_fallback():
    jd = "Python ML Engineer"
    resume = "SUMMARY\nPython ML Engineer\nSKILLS\nPyTorch, Python"

    class FakeAioModels:
        async def embed_content(self, model, contents):
            # JD vector and matching resume/section vectors
            vecs = [[1.0, 0.0]] + [[0.9, 0.1] for _ in contents[1:]]
            return SimpleNamespace(embeddings=[SimpleNamespace(values=v) for v in vecs])

    fake_client = SimpleNamespace(aio=SimpleNamespace(models=FakeAioModels()))
    score, meta = await compute_hybrid_similarity(resume, jd, client=fake_client)
    assert score is not None and score > 50.0
    assert meta["method"].startswith("hybrid(")
    assert meta["denseScore"] is not None
    assert "summary" in meta["sectionScores"]

    # Fallback when client is None
    fb_score, fb_meta = await compute_hybrid_similarity(resume, jd, client=None)
    assert fb_score == meta["lexicalScore"]
    assert fb_meta["method"] == "lexical_fallback"


def test_verify_tailored_grounding_catches_fabricated_metrics():
    original = "Built NLP API reducing latency by 25% in 2024 with $10k budget."
    grounded_tailor = "Engineered NLP API reducing latency by 25% in 2024."
    hallucinated_tailor = "Engineered NLP API reducing latency by 80% in 2025 saving $500k."

    ok_report = verify_tailored_grounding(original, grounded_tailor)
    assert ok_report["flagged"] is False
    assert ok_report["groundingScore"] == 100.0

    bad_report = verify_tailored_grounding(original, hallucinated_tailor)
    assert bad_report["flagged"] is True
    assert "80%" in bad_report["ungroundedMetrics"]
    assert "2025" in bad_report["ungroundedMetrics"]
    assert "$500k" in bad_report["ungroundedMetrics"]


def test_compute_bias_statistics():
    stats = compute_bias_statistics([80, 80, 82, 86])
    assert stats["mean"] == 82.0
    assert stats["maxVariance"] == 4.0
    assert stats["stdDev"] > 0.0
