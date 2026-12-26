from flask import Blueprint, jsonify, g

from ..auth import require_role
from ..notifications import notify, smtp_configured
from ..supabase_client import rest, SupabaseError

bp = Blueprint("reports", __name__, url_prefix="/api/reports")
STATUSES = ("pending", "shortlisted", "held", "rejected", "hired")


@bp.get("/health")
def reports_health():
    return jsonify(status="available")


def _owned_data(recruiter_id):
    jobs = rest("jobs", params={"select": "id,title,status,location", "recruiter_id": f"eq.{recruiter_id}",
                                "order": "created_at.desc"}, service=True) or []
    job_ids = [job["id"] for job in jobs]
    applications = []
    if job_ids:
        applications = rest("applications", params={
            "select": "id,job_id,status,match_score,full_name,created_at",
            "job_id": f"in.({','.join(job_ids)})",
            "order": "created_at.desc",
        }, service=True) or []
    return jobs, applications


def _candidate(application, titles):
    return {
        "id": application.get("id"),
        "full_name": application.get("full_name") or "Unknown candidate",
        "job_title": titles.get(application.get("job_id"), ""),
        "match_score": application.get("match_score"),
        "status": application.get("status"),
        "created_at": application.get("created_at"),
    }


@bp.get("/summary")
@require_role("recruiter")
def summary():
    try:
        jobs, applications = _owned_data(g.user["id"])
    except SupabaseError:
        return jsonify(error="Unable to load dashboard data"), 502
    titles = {job["id"]: job["title"] for job in jobs}
    scores = [a["match_score"] for a in applications if a.get("match_score") is not None]
    status_counts = {status: 0 for status in STATUSES}
    for application in applications:
        status = application.get("status", "pending")
        status_counts[status] = status_counts.get(status, 0) + 1

    breakdown = []
    for job in jobs:
        job_apps = [a for a in applications if a.get("job_id") == job["id"]]
        job_scores = [a["match_score"] for a in job_apps if a.get("match_score") is not None]
        breakdown.append({
            "job_id": job["id"],
            "title": job["title"],
            "status": job["status"],
            "applications": len(job_apps),
            "shortlisted": sum(1 for a in job_apps if a.get("status") == "shortlisted"),
            "average_match_score": round(sum(job_scores) / len(job_scores), 1) if job_scores else 0,
        })
    breakdown.sort(key=lambda item: item["applications"], reverse=True)

    ranked = sorted((a for a in applications if a.get("match_score") is not None),
                    key=lambda a: a["match_score"], reverse=True)
    return jsonify(
        jobs=len(jobs),
        open_jobs=sum(1 for job in jobs if job.get("status") == "open"),
        applications=len(applications),
        average_match_score=round(sum(scores) / len(scores), 1) if scores else 0,
        status_counts=status_counts,
        jobs_breakdown=breakdown,
        top_candidates=[_candidate(a, titles) for a in ranked[:5]],
        recent_applications=[_candidate(a, titles) for a in applications[:5]],
        email_configured=smtp_configured(),
    )


@bp.post("/daily-summary")
@require_role("recruiter")
def daily_summary():
    try:
        jobs, applications = _owned_data(g.user["id"])
    except SupabaseError:
        return jsonify(error="Unable to load dashboard data"), 502
    pending = sum(1 for a in applications if a.get("status") == "pending")
    recipient = g.user.get("email", "")
    body = (
        f"You have {pending} pending application(s) across {len(jobs)} job(s).\n\n"
        "Open SmartHire to review new candidates.\n\nSmartHire"
    )
    sent, error = notify(recipient, "SmartHire daily application summary", body)
    return jsonify(sent=sent, configured=smtp_configured(), pending_applications=pending, error=error)
