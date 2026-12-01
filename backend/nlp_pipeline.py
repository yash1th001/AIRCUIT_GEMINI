"""Modular NLP, embedding, bias-auditing, and grounding utilities for AIcruit."""

import asyncio
import logging
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from google import genai

logger = logging.getLogger(__name__)

EMBEDDING_MODEL = "gemini-embedding-001"

STOP_WORDS = frozenset({
    "a", "about", "above", "after", "again", "against", "all", "also", "am", "an",
    "and", "any", "are", "as", "at", "be", "because", "been", "before", "being",
    "below", "between", "both", "but", "by", "can", "could", "did", "do", "does",
    "doing", "down", "during", "each", "few", "for", "from", "further", "had",
    "has", "have", "having", "he", "her", "here", "hers", "herself", "him",
    "himself", "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself",
    "just", "me", "more", "most", "my", "myself", "no", "nor", "not", "now", "of",
    "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out",
    "over", "own", "same", "she", "should", "so", "some", "such", "than", "that",
    "the", "their", "theirs", "them", "themselves", "then", "there", "these",
    "they", "this", "those", "through", "to", "too", "under", "until", "up",
    "very", "was", "we", "were", "what", "when", "where", "which", "while", "who",
    "whom", "why", "will", "with", "would", "you", "your", "yours", "yourself",
})

SECTION_HEADER_RE = re.compile(
    r"^\s*(?:#{1,3}\s*)?(PROFESSIONAL\s+SUMMARY|SUMMARY|OBJECTIVE|WORK\s+EXPERIENCE|"
    r"EXPERIENCE|EMPLOYMENT|PROJECTS|TECHNICAL\s+SKILLS|SKILLS|EDUCATION|"
    r"CERTIFICATIONS|ACHIEVEMENTS)\b.*$",
    re.IGNORECASE | re.MULTILINE,
)


def tokenize_meaningful(text: str) -> List[str]:
    """Lowercase word tokenization with stopword and single-char filtering."""
    return [
        w for w in re.findall(r"\b[a-z0-9][a-z0-9+#.-]*\b", (text or "").lower())
        if len(w) > 1 and w not in STOP_WORDS
    ]


def cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
    """Compute cosine similarity in [0.0, 1.0] between two dense vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


def compute_lexical_similarity(resume_text: str, job_description: str) -> float:
    """Compute stopword-filtered TF-weighted cosine similarity (0-100)."""
    words_resume = tokenize_meaningful(resume_text)
    words_jd = tokenize_meaningful(job_description)
    if not words_resume or not words_jd:
        return 0.0

    freq_r: Dict[str, float] = {}
    for w in words_resume:
        freq_r[w] = freq_r.get(w, 0.0) + 1.0

    freq_j: Dict[str, float] = {}
    for w in words_jd:
        freq_j[w] = freq_j.get(w, 0.0) + 1.0

    # Sublinear TF scaling reduces keyword-stuffing inflation.
    tf_r = {w: 1.0 + math.log(c) for w, c in freq_r.items()}
    tf_j = {w: 1.0 + math.log(c) for w, c in freq_j.items()}

    vocab = set(tf_r) | set(tf_j)
    dot = sum(tf_r.get(w, 0.0) * tf_j.get(w, 0.0) for w in vocab)
    norm_r = math.sqrt(sum(v * v for v in tf_r.values()))
    norm_j = math.sqrt(sum(v * v for v in tf_j.values()))
    if norm_r == 0.0 or norm_j == 0.0:
        return 0.0

    return round((dot / (norm_r * norm_j)) * 100.0, 2)


def split_resume_sections(resume_text: str) -> Dict[str, str]:
    """Split resume into named sections for section-level semantic matching."""
    matches = list(SECTION_HEADER_RE.finditer(resume_text or ""))
    if not matches:
        return {"full_resume": (resume_text or "").strip()}

    sections: Dict[str, str] = {}
    for idx, match in enumerate(matches):
        header = re.sub(r"[^a-z0-9]+", "_", match.group(1).lower()).strip("_")
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(resume_text)
        body = resume_text[start:end].strip()
        if body:
            sections[header] = f"{match.group(1).strip()}\n{body}"[:4000]

    return sections or {"full_resume": (resume_text or "").strip()[:8000]}


async def compute_hybrid_similarity(
    resume_text: str,
    job_description: str,
    client: Optional[genai.Client] = None,
    embedding_model: str = EMBEDDING_MODEL,
) -> Tuple[Optional[float], Dict[str, Any]]:
    """
    Compute Hybrid Similarity combining dense Gemini embeddings (0.7 weight)
    with stopword-filtered sublinear-TF lexical similarity (0.3 weight).
    Falls back cleanly to lexical similarity if embeddings are unavailable.
    """
    try:
        lexical_score = compute_lexical_similarity(resume_text, job_description)
        metadata: Dict[str, Any] = {
            "method": "lexical_fallback",
            "lexicalScore": lexical_score,
            "denseScore": None,
            "sectionScores": {},
        }

        if client is None:
            return lexical_score, metadata

        sections = split_resume_sections(resume_text)
        section_names = list(sections.keys())
        texts_to_embed = [job_description[:6000], resume_text[:8000]] + [
            sections[name] for name in section_names
        ]

        try:
            response = await client.aio.models.embed_content(
                model=embedding_model,
                contents=texts_to_embed,
            )
            embeddings = [list(e.values) for e in (response.embeddings or [])]
        except Exception as embed_err:
            logger.warning("Embedding call failed, using lexical fallback: %s", embed_err)
            return lexical_score, metadata

        if len(embeddings) < 2:
            return lexical_score, metadata

        jd_vec = embeddings[0]
        full_resume_vec = embeddings[1]
        full_dense = round(cosine_similarity(full_resume_vec, jd_vec) * 100.0, 2)

        section_scores: Dict[str, float] = {}
        for name, sec_vec in zip(section_names, embeddings[2:]):
            section_scores[name] = round(cosine_similarity(sec_vec, jd_vec) * 100.0, 2)

        hybrid_score = round(0.7 * full_dense + 0.3 * lexical_score, 2)
        metadata.update({
            "method": f"hybrid({embedding_model}+lexical_tf)",
            "denseScore": full_dense,
            "sectionScores": section_scores,
        })
        return hybrid_score, metadata
    except Exception as exc:
        logger.error("Hybrid similarity error: %s", exc)
        return None, {"method": "error"}


def verify_tailored_grounding(original_resume: str, tailored_resume: str) -> Dict[str, Any]:
    """
    Post-generation hallucination check for tailored resumes.
    Verifies whether numeric metrics, percentages, currency amounts, and years
    in the tailored output are grounded in the original resume.
    """
    metric_pattern = re.compile(r"\$\d[\d,]*(?:\.\d+)?[kKmMbB]?|\b\d+(?:\.\d+)?%|\b(?:19|20)\d{2}\b")

    orig_metrics = set(metric_pattern.findall(original_resume or ""))
    tailored_metrics = metric_pattern.findall(tailored_resume or "")

    ungrounded = sorted({m for m in tailored_metrics if m not in orig_metrics})
    total_checked = len(set(tailored_metrics))
    grounded_count = total_checked - len(ungrounded)
    grounding_score = round((grounded_count / total_checked) * 100.0, 1) if total_checked > 0 else 100.0

    return {
        "groundingScore": grounding_score,
        "ungroundedMetrics": ungrounded,
        "flagged": len(ungrounded) > 0,
    }


def compute_bias_statistics(scores: List[int]) -> Dict[str, float]:
    """Compute mean, population standard deviation, and max deviation from mean."""
    if not scores:
        return {"mean": 0.0, "stdDev": 0.0, "maxVariance": 0.0}
    mean = sum(scores) / len(scores)
    variance = sum((s - mean) ** 2 for s in scores) / len(scores)
    std_dev = math.sqrt(variance)
    max_dev = max(abs(s - mean) for s in scores)
    return {
        "mean": round(mean, 2),
        "stdDev": round(std_dev, 2),
        "maxVariance": round(max_dev, 2),
    }
