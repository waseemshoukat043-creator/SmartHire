import logging

from .ai_providers import gemini, groq, parse_json_object, ProviderUnavailable
from .screening import analyze as deterministic_analyze

log = logging.getLogger("smarthire.analysis")
MAX_RESUME_CHARS = 12000
MAX_JOB_CHARS = 8000


def job_text(job):
    skills = ", ".join(job.get("required_skills") or [])
    years = job.get("experience_years") or job.get("experience_required") or 0
    return "\n".join(part for part in [
        f"Title: {job.get('title', '')}",
        job.get("description", "") or "",
        f"Required skills: {skills}" if skills else "",
        f"Experience required: {years} year(s)",
    ] if part)


def build_prompt(resume_text, job):
    return (
        "You are assisting a recruiter. Compare the resume with the job. Your output supports a human "
        "decision and must not decide hiring. Return only one JSON object with these keys: "
        "match_score (integer 0-100), extracted (object with skills, education, experience, projects as arrays), "
        "strengths (array), missing_skills (array), feedback (short string with concrete improvements), "
        "technical_questions (array of 3-5 questions), behavioral_questions (array of 2-3 questions).\n\n"
        f"RESUME:\n{resume_text[:MAX_RESUME_CHARS]}\n\nJOB:\n{job_text(job)[:MAX_JOB_CHARS]}"
    )


def _as_list(value, limit=30):
    if not isinstance(value, list):
        return []
    return [str(item).strip()[:200] for item in value if str(item).strip()][:limit]


def normalize(data, source):
    try:
        score = int(round(float(data.get("match_score", 0))))
    except (TypeError, ValueError):
        score = 0
    extracted = data.get("extracted") if isinstance(data.get("extracted"), dict) else {}
    extracted = {key: extracted.get(key, []) for key in ("skills", "education", "experience", "projects")}
    extracted["analysis_source"] = source
    return {
        "match_score": max(0, min(100, score)),
        "extracted": extracted,
        "strengths": _as_list(data.get("strengths")),
        "missing_skills": _as_list(data.get("missing_skills")),
        "feedback": str(data.get("feedback") or "")[:2000],
        "technical_questions": _as_list(data.get("technical_questions"), 5),
        "behavioral_questions": _as_list(data.get("behavioral_questions"), 3),
    }


def analyze_resume(resume_text, job):
    """AI analysis with Gemini, then Groq, then the deterministic rules. Never raises."""
    if not resume_text.strip():
        result = normalize({
            "match_score": 0,
            "feedback": "No text could be read from this resume. Ask the candidate for a text-based PDF or DOCX.",
        }, "rules")
        return result
    prompt = build_prompt(resume_text, job)
    providers = (("gemini", lambda: gemini(prompt, json_mode=True)), ("groq", lambda: groq(prompt)))
    for name, call in providers:
        try:
            return normalize(parse_json_object(call()), name)
        except (ProviderUnavailable, ValueError) as exc:
            log.warning("AI provider %s unavailable for analysis: %s", name, exc)
    fallback = deterministic_analyze(
        resume_text,
        job_text(job),
        required_skills=job.get("required_skills") or [],
    )
    return normalize(fallback, "rules")
