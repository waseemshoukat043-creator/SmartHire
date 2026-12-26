
import re

from flask import Blueprint, jsonify, request, g

from ..auth import require_role, verify_token, get_role
from ..supabase_client import rest, SupabaseError
from ..validation import clean_text, clean_skills, ValidationError

bp = Blueprint("jobs", __name__, url_prefix="/api/jobs")

VALID_STATUSES = {"open", "closed"}


def _experience_number(value):
    """Extract a numeric experience value from text such as '3 years'."""
    match = re.search(r"\d+", str(value or ""))
    return int(match.group()) if match else 0


def _normalize_job(job):
    if job is None:
        return None

    job = dict(job)
    experience = job.get("experience_required") or "0"

    # Preserve the original database text and provide frontend compatibility.
    job["experience_required"] = experience
    job["experience_years"] = _experience_number(experience)

    return job


def _job_payload(data, partial):
    payload = {}

    if not partial or "title" in data:
        payload["title"] = clean_text(
            data.get("title"), 120, "Title", required=True
        )

    if not partial or "description" in data:
        description = clean_text(
            data.get("description"), 10000, "Description", required=True
        )
        if len(description) < 20:
            raise ValidationError("Description must be at least 20 characters")
        payload["description"] = description

    if "location" in data or not partial:
        payload["location"] = clean_text(data.get("location"), 120, "Location")

    if "required_skills" in data or not partial:
        payload["required_skills"] = clean_skills(data.get("required_skills"))

    if (
        "experience_required" in data
        or "experience_years" in data
        or not partial
    ):
        raw = data.get("experience_required", data.get("experience_years", 0))
        if isinstance(raw, (dict, list, bool)):
            raise ValidationError("Invalid experience value")

        payload["experience_required"] = clean_text(
            str(raw if raw is not None else 0),
            100,
            "Experience",
        ) or "0"

    if "status" in data or not partial:
        status = data.get("status", "open")
        if status not in VALID_STATUSES:
            raise ValidationError("Status must be open or closed")
        payload["status"] = status

    return payload


def _current_user_optional():
    header = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not header:
        return None
    try:
        return verify_token(header)
    except Exception:
        return None


@bp.get("")
def list_jobs():
    status = request.args.get("status", "open")

    if status not in {"open", "closed", "all"}:
        return jsonify(error="status must be open, closed or all"), 400

    params = {"select": "*", "order": "created_at.desc"}

    if status == "all":
        user = _current_user_optional()
        if not user or get_role(user.get("id")) != "recruiter":
            return jsonify(error="Recruiter role required"), 403
        params["recruiter_id"] = f"eq.{user['id']}"
    else:
        params["status"] = f"eq.{status}"

    try:
        jobs = rest("jobs", params=params, service=True) or []
    except SupabaseError:
        return jsonify(error="Unable to load jobs"), 502

    search = (request.args.get("search") or "").strip().lower()
    location = (request.args.get("location") or "").strip().lower()
    skill = (request.args.get("skill") or "").strip().lower()
    max_experience = request.args.get("max_experience")

    if search:
        jobs = [
            j for j in jobs
            if search in (
                f"{j.get('title', '')} {j.get('description', '')} "
                f"{' '.join(j.get('required_skills') or [])}"
            ).lower()
        ]

    if location:
        jobs = [
            j for j in jobs
            if location in (j.get("location") or "").lower()
        ]

    if skill:
        jobs = [
            j for j in jobs
            if any(
                skill in s.lower()
                for s in (j.get("required_skills") or [])
            )
        ]

    if max_experience not in (None, ""):
        try:
            limit = int(max_experience)
        except ValueError:
            return jsonify(error="max_experience must be a whole number"), 400

        jobs = [
            j for j in jobs
            if _experience_number(j.get("experience_required")) <= limit
        ]

    return jsonify([_normalize_job(j) for j in jobs])


@bp.get("/<uuid:job_id>")
def get_job(job_id):
    try:
        rows = rest(
            "jobs",
            params={"id": f"eq.{job_id}", "select": "*"},
            service=True,
        ) or []
    except SupabaseError:
        return jsonify(error="Unable to load job"), 502

    job = rows[0] if rows else None

    if not job:
        return jsonify(error="Job not found"), 404

    if job.get("status") != "open":
        user = _current_user_optional()
        if not user or user.get("id") != job.get("recruiter_id"):
            return jsonify(error="Job not found"), 404

    return jsonify(job=_normalize_job(job))


@bp.post("")
@require_role("recruiter")
def create_job():
    data = request.get_json(silent=True) or {}

    try:
        payload = _job_payload(data, partial=False)
    except ValidationError as exc:
        return jsonify(error=str(exc)), 400

    payload["recruiter_id"] = g.user["id"]

    try:
        created = rest("jobs", "POST", payload=[payload], service=True) or []
    except SupabaseError:
        return jsonify(error="Unable to create job"), 502

    return jsonify(job=_normalize_job(created[0] if created else None)), 201


@bp.patch("/<uuid:job_id>")
@require_role("recruiter")
def update_job(job_id):
    data = request.get_json(silent=True) or {}

    try:
        payload = _job_payload(data, partial=True)
    except ValidationError as exc:
        return jsonify(error=str(exc)), 400

    if not payload:
        return jsonify(error="No valid job fields provided"), 400

    try:
        updated = rest(
            "jobs",
            "PATCH",
            params={
                "id": f"eq.{job_id}",
                "recruiter_id": f"eq.{g.user['id']}",
            },
            payload=payload,
            service=True,
        ) or []
    except SupabaseError:
        return jsonify(error="Unable to update job"), 502

    if not updated:
        return jsonify(error="Job not found"), 404

    return jsonify(job=_normalize_job(updated[0]), message="updated")


@bp.delete("/<uuid:job_id>")
@require_role("recruiter")
def delete_job(job_id):
    try:
        deleted = rest(
            "jobs",
            "DELETE",
            params={
                "id": f"eq.{job_id}",
                "recruiter_id": f"eq.{g.user['id']}",
            },
            service=True,
        ) or []
    except SupabaseError:
        return jsonify(error="Unable to delete job"), 502

    if not deleted:
        return jsonify(error="Job not found"), 404

    return jsonify(message="deleted")
