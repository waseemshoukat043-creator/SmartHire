from flask import Blueprint, jsonify, request, g

from ..ai_providers import generate_text, ProviderUnavailable
from ..analysis import analyze_resume
from ..auth import require_auth
from ..rate_limit import allow

bp = Blueprint("ai", __name__, url_prefix="/api/ai")
MAX_PROMPT_CHARS = 4000
MAX_RESUME_INPUT = 20000
MAX_JOB_INPUT = 10000
REQUESTS_PER_MINUTE = 20


@bp.post("/generate")
@require_auth
def generate():
    if not allow(f"ai:{g.user['id']}", REQUESTS_PER_MINUTE, 60):
        return jsonify(error="Too many AI requests. Wait a minute and try again."), 429
    data = request.get_json(silent=True) or {}
    prompt = (data.get("prompt") or "").strip()
    if not prompt:
        return jsonify(error="prompt is required"), 400
    if len(prompt) > MAX_PROMPT_CHARS:
        return jsonify(error=f"prompt must be {MAX_PROMPT_CHARS} characters or fewer"), 400
    try:
        text, provider = generate_text(prompt)
    except ProviderUnavailable:
        return jsonify(error="AI providers are unavailable or not configured. Try again later."), 503
    return jsonify(text=text, provider=provider)


@bp.post("/analyze")
@require_auth
def analyze():
    if not allow(f"ai:{g.user['id']}", REQUESTS_PER_MINUTE, 60):
        return jsonify(error="Too many AI requests. Wait a minute and try again."), 429
    data = request.get_json(silent=True) or {}
    resume_text = (data.get("resume_text") or "").strip()
    job_description = (data.get("job_description") or "").strip()
    if not resume_text or not job_description:
        return jsonify(error="resume_text and job_description are required"), 400
    if len(resume_text) > MAX_RESUME_INPUT or len(job_description) > MAX_JOB_INPUT:
        return jsonify(error="Resume or job description is too long"), 400
    job = {"title": data.get("job_title", ""), "description": job_description,
           "required_skills": data.get("required_skills") or []}
    analysis = analyze_resume(resume_text, job)
    return jsonify(analysis=analysis, provider=analysis["extracted"].get("analysis_source", "rules"))
