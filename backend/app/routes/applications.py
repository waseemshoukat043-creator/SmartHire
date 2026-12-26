
import logging
import uuid
from datetime import datetime, timezone

import requests
from flask import Blueprint, jsonify, request, g

from ..analysis import analyze_resume
from ..auth import require_auth, require_role, admin_email, get_role
from ..notifications import notify
from ..resume_parser import extract_text, ResumeParseError
from ..supabase_client import (
    rest,
    SupabaseError,
    supabase_base,
    service_key,
)
from ..validation import (
    check_resume,
    clean_text,
    is_email,
    is_uuid,
    ValidationError,
)

log = logging.getLogger("smarthire.applications")
bp = Blueprint("applications", __name__, url_prefix="/api")

APPLICATION_STATUSES = (
    "pending",
    "shortlisted",
    "held",
    "rejected",
    "hired",
)

MIME_TYPES = {
    ".pdf": "application/pdf",
    ".docx": (
        "application/vnd.openxmlformats-officedocument."
        "wordprocessingml.document"
    ),
}

APPLICATION_SELECT = "*,jobs(id,title,location,recruiter_id)"


def _now():
    return datetime.now(timezone.utc).isoformat()


def _storage_headers(content_type=None):
    key = service_key()

    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
    }

    if content_type:
        headers["Content-Type"] = content_type

    return headers


def _storage_delete(object_name):
    """Best-effort cleanup after a failed application insert."""
    try:
        requests.delete(
            f"{supabase_base()}/storage/v1/object/resumes",
            headers=_storage_headers("application/json"),
            json={"prefixes": [object_name]},
            timeout=20,
        )
    except requests.RequestException:
        log.warning("Could not remove orphaned resume object")


def _can_view(application, job, user_id):
    return (
        application.get("applicant_id") == user_id
        or job.get("recruiter_id") == user_id
    )


def _get_interview_application(application_id):
    rows = rest(
        "applications",
        params={
            "id": f"eq.{application_id}",
            "select": "id,applicant_id,status,jobs(id,recruiter_id)",
        },
        service=True,
    ) or []

    return rows[0] if rows else None


def _run_analysis(application, content, filename, job):
    """Parse resume and store analysis using actual database columns."""
    parse_note = ""

    try:
        text = extract_text(filename, content)
    except ResumeParseError as exc:
        text = ""
        parse_note = f"{exc} "

    analysis = analyze_resume(text, job)

    if parse_note:
        analysis["feedback"] = (
            parse_note + analysis.get("feedback", "")
        )[:2000]

    try:
        rest(
            "applications",
            "PATCH",
            params={"id": f"eq.{application['id']}"},
            payload={
                "match_score": analysis["match_score"],
            },
            service=True,
        )

        extracted = dict(analysis["extracted"])

        extracted["interview_questions"] = {
            "technical": analysis["technical_questions"],
            "behavioral": analysis["behavioral_questions"],
        }

        rest(
            "resume_analyses",
            "POST",
            payload=[{
                "application_id": application["id"],
                "extracted_data": extracted,
                "strengths": analysis["strengths"],
                "missing_skills": analysis["missing_skills"],
                "match_score": analysis["match_score"],
            }],
            service=True,
        )

    except SupabaseError as exc:
        log.warning(
            "Could not store resume analysis: %s",
            exc.status,
        )

    return analysis


def _ensure_interview_questions(application_id):
    existing = rest(
        "interview_questions",
        params={
            "application_id": f"eq.{application_id}",
            "select": "id",
        },
        service=True,
    ) or []

    if existing:
        return

    analyses = rest(
        "resume_analyses",
        params={
            "application_id": f"eq.{application_id}",
            "select": "extracted_data",
            "order": "created_at.desc",
            "limit": "1",
        },
        service=True,
    ) or []

    stored = (
        (
            analyses[0].get("extracted_data") or {}
        ).get("interview_questions") or {}
    ) if analyses else {}

    technical = stored.get("technical") or [
        "Walk us through the project on your resume that you are proudest of."
    ]

    behavioral = stored.get("behavioral") or [
        "Tell us about a challenging team project and your contribution."
    ]

    questions = [
        {
            "application_id": str(application_id),
            "question_type": "technical",
            "question": question,
        }
        for question in technical[:5]
    ] + [
        {
            "application_id": str(application_id),
            "question_type": "behavioral",
            "question": question,
        }
        for question in behavioral[:3]
    ]

    rest(
        "interview_questions",
        "POST",
        payload=questions,
        service=True,
    )


# ============================================================
# CREATE APPLICATION
# ============================================================

@bp.post("/applications")
@require_role("applicant")
def apply():
    job_id = (request.form.get("job_id") or "").strip()
    resume = request.files.get("resume")

    try:
        if not is_uuid(job_id):
            raise ValidationError("A valid job is required")

        if resume is None:
            raise ValidationError("A PDF or DOCX resume is required")

        full_name = clean_text(
            request.form.get("full_name"),
            100,
            "Full name",
            required=True,
        )

        email = clean_text(
            request.form.get("email"),
            254,
            "Email",
            required=True,
        )

        if not is_email(email):
            raise ValidationError("Enter a valid email address")

        phone = clean_text(
            request.form.get("phone"),
            30,
            "Phone",
            required=True,
        )

        address = clean_text(
            request.form.get("address"),
            300,
            "Address",
            required=True,
        )

        content = resume.read()
        extension = check_resume(resume.filename, content)

    except ValidationError as exc:
        return jsonify(error=str(exc)), 400

    try:
        jobs = rest(
            "jobs",
            params={
                "id": f"eq.{job_id}",
                "select": (
                    "id,title,description,required_skills,"
                    "experience_required,status,recruiter_id"
                ),
            },
            service=True,
        ) or []

    except SupabaseError:
        return jsonify(error="Unable to load the job"), 502

    if not jobs:
        return jsonify(error="Job not found"), 404

    job = jobs[0]

    if job.get("status") != "open":
        return jsonify(
            error="This job is closed and no longer accepts applications"
        ), 409

    try:
        existing = rest(
            "applications",
            params={
                "job_id": f"eq.{job_id}",
                "applicant_id": f"eq.{g.user['id']}",
                "select": "id",
            },
            service=True,
        ) or []

        if existing:
            return jsonify(
                error="You have already applied to this job"
            ), 409

        rest(
            "applications",
            params={
                "select": "full_name,email,phone,address",
                "limit": "1",
            },
            service=True,
        )

    except SupabaseError as exc:
        if exc.status in {400, 404} or exc.code in {
            "42703",
            "PGRST204",
        }:
            return jsonify(
                error="Application schema is not ready. Run the Supabase migrations."
            ), 503

        return jsonify(
            error="Unable to verify application schema"
        ), 502

    object_name = f"{g.user['id']}/{uuid.uuid4()}{extension}"

    try:
        upload = requests.post(
            f"{supabase_base()}/storage/v1/object/resumes/{object_name}",
            headers=_storage_headers(MIME_TYPES[extension]),
            data=content,
            timeout=(10, 60),
        )

    except requests.Timeout:
        return jsonify(
            error="Resume upload timed out; please try again"
        ), 504

    except requests.RequestException:
        return jsonify(
            error="Resume storage service is unavailable"
        ), 502

    if not upload.ok:
        log.warning(
            "Resume upload failed with HTTP %s",
            upload.status_code,
        )
        return jsonify(error="Resume upload failed"), 502

    payload = {
        "job_id": job_id,
        "applicant_id": g.user["id"],
        "resume_path": object_name,
        "status": "pending",
        "full_name": full_name,
        "email": email,
        "phone": phone,
        "address": address,
    }

    try:
        created = rest(
            "applications",
            "POST",
            payload=[payload],
            service=True,
        ) or []

    except SupabaseError as exc:
        _storage_delete(object_name)

        if exc.code == "23505":
            return jsonify(
                error="You have already applied to this job"
            ), 409

        if exc.code in {"42703", "PGRST204"}:
            return jsonify(
                error="Application schema is not ready. Run the Supabase migrations."
            ), 503

        log.warning(
            "Application insert failed with code %s",
            exc.code,
        )

        return jsonify(error="Unable to save application"), 502

    application = created[0] if created else None

    if application is None:
        return jsonify(error="Unable to save application"), 502

    analysis = _run_analysis(
        application,
        content,
        resume.filename,
        job,
    )

    application["match_score"] = analysis["match_score"]

    sent, email_error = notify(
        g.user.get("email", ""),
        "Application received",
        (
            f"Hi {full_name},\n\n"
            f"We received your application for {job.get('title', 'this role')}. "
            "A recruiter will review it and you will be notified of any status change.\n\n"
            "SmartHire"
        ),
    )

    recruiter_sent = False
    recruiter_error = None
    recruiter_id = job.get("recruiter_id")

    if recruiter_id:
        recruiter_recipient = admin_email(recruiter_id)

        if recruiter_recipient:
            recruiter_sent, recruiter_error = notify(
                recruiter_recipient,
                f"New application received - {job.get('title', 'this role')}",
                (
                    "Hello,\n\n"
                    "A new candidate has applied for your job posting.\n\n"
                    f"Job: {job.get('title', 'this role')}\n"
                    f"Candidate: {full_name}\n"
                    f"Candidate Email: {email}\n"
                    f"Application ID: {application.get('id', '')}\n\n"
                    "Please log in to SmartHire to review the application.\n\n"
                    "SmartHire"
                ),
            )
        else:
            recruiter_error = "Recruiter email is unavailable"
    else:
        recruiter_error = "Recruiter ID is unavailable"

    return jsonify(
        application=application,
        analysis={
            "match_score": analysis["match_score"],
            "strengths": analysis["strengths"],
            "missing_skills": analysis["missing_skills"],
            "feedback": analysis.get("feedback"),
        },
        notification={
            "sent": sent,
            "error": email_error,
            "recruiter_sent": recruiter_sent,
            "recruiter_error": recruiter_error,
        },
    ), 201


# ============================================================
# LIST APPLICATIONS
# ============================================================

@bp.get("/applications")
@require_auth
def list_applications():
    requested = request.args.get("role", "applicant")

    if requested not in {"applicant", "recruiter"}:
        return jsonify(
            error="role must be applicant or recruiter"
        ), 400

    user_id = g.user["id"]

    try:
        actual_role = get_role(user_id)
        params = {"select": APPLICATION_SELECT}

        if requested == "recruiter":
            if actual_role != "recruiter":
                return jsonify(
                    error="Recruiter role required"
                ), 403

            owned = rest(
                "jobs",
                params={
                    "recruiter_id": f"eq.{user_id}",
                    "select": "id",
                },
                service=True,
            ) or []

            job_ids = [job["id"] for job in owned]
            job_filter = request.args.get("job_id")

            if job_filter:
                if not is_uuid(job_filter):
                    return jsonify(
                        error="job_id must be a valid id"
                    ), 400

                if job_filter not in job_ids:
                    return jsonify(
                        error="Not authorized for this job"
                    ), 403

                job_ids = [job_filter]

            if not job_ids:
                return jsonify([])

            params["job_id"] = f"in.({','.join(job_ids)})"
            params["order"] = (
                "match_score.desc.nullslast,created_at.desc"
            )

        else:
            params["applicant_id"] = f"eq.{user_id}"
            params["order"] = "created_at.desc"

        status = request.args.get("status")

        if status in APPLICATION_STATUSES:
            params["status"] = f"eq.{status}"

        rows = rest(
            "applications",
            params=params,
            service=True,
        ) or []

    except SupabaseError:
        return jsonify(
            error="Unable to load applications"
        ), 502

    return jsonify(rows)


# ============================================================
# SAVE INTERVIEW ANSWER
# ============================================================

@bp.put(
    "/applications/<uuid:application_id>/interview-answers/<uuid:question_id>"
)
@require_role("applicant")
def save_interview_answer(application_id, question_id):
    data = request.get_json(silent=True) or {}
    answer = data.get("answer")

    if not isinstance(answer, str):
        return jsonify(error="Answer must be text"), 400

    answer = answer.strip()

    if not answer:
        return jsonify(error="Answer cannot be empty"), 400

    if len(answer) > 10000:
        return jsonify(
            error="Answer cannot exceed 10000 characters"
        ), 400

    try:
        application = _get_interview_application(application_id)

        if not application:
            return jsonify(error="Application not found"), 404

        if application.get("applicant_id") != g.user["id"]:
            return jsonify(error="Not authorized"), 403

        if application.get("status") != "shortlisted":
            return jsonify(
                error="Answers can only be saved for shortlisted applications"
            ), 409

        questions = rest(
            "interview_questions",
            params={
                "id": f"eq.{question_id}",
                "application_id": f"eq.{application_id}",
                "select": "id",
            },
            service=True,
        ) or []

        if not questions:
            return jsonify(
                error="Interview question not found"
            ), 404

        existing = rest(
            "interview_answers",
            params={
                "application_id": f"eq.{application_id}",
                "select": "id,question_id,submitted_at",
            },
            service=True,
        ) or []

        if any(item.get("submitted_at") for item in existing):
            return jsonify(
                error="Submitted interview answers cannot be edited"
            ), 409

        matching = next(
            (
                item for item in existing
                if str(item["question_id"]) == str(question_id)
            ),
            None,
        )

        now = _now()

        if matching:
            rest(
                "interview_answers",
                "PATCH",
                params={
                    "id": f"eq.{matching['id']}",
                    "application_id": f"eq.{application_id}",
                    "applicant_id": f"eq.{g.user['id']}",
                    "submitted_at": "is.null",
                },
                payload={
                    "answer": answer,
                    "updated_at": now,
                },
                service=True,
            )

        else:
            rest(
                "interview_answers",
                "POST",
                payload=[{
                    "application_id": str(application_id),
                    "question_id": str(question_id),
                    "applicant_id": g.user["id"],
                    "answer": answer,
                    "created_at": now,
                    "updated_at": now,
                }],
                service=True,
            )

    except SupabaseError as exc:
        log.exception("Unable to save interview answer")

        if exc.code == "23505":
            return jsonify(
                error="Answer already exists. Please refresh and try again."
            ), 409

        return jsonify(
            error="Unable to save interview answer"
        ), 502

    return jsonify(
        message="Answer saved successfully",
        question_id=str(question_id),
        answer=answer,
        updated_at=now,
    ), 200


# ============================================================
# SUBMIT ALL INTERVIEW ANSWERS
# ============================================================

@bp.post(
    "/applications/<uuid:application_id>/interview-answers/submit"
)
@require_role("applicant")
def submit_interview_answers(application_id):
    try:
        application = _get_interview_application(application_id)

        if not application:
            return jsonify(error="Application not found"), 404

        if application.get("applicant_id") != g.user["id"]:
            return jsonify(error="Not authorized"), 403

        if application.get("status") != "shortlisted":
            return jsonify(
                error="Only shortlisted candidates can submit answers"
            ), 409

        questions = rest(
            "interview_questions",
            params={
                "application_id": f"eq.{application_id}",
                "select": "id",
            },
            service=True,
        ) or []

        if not questions:
            return jsonify(
                error="No interview questions are available"
            ), 409

        answers = rest(
            "interview_answers",
            params={
                "application_id": f"eq.{application_id}",
                "select": "id,question_id,answer,submitted_at",
            },
            service=True,
        ) or []

        answer_map = {
            str(item["question_id"]): item
            for item in answers
        }

        missing = [
            str(question["id"])
            for question in questions
            if (
                str(question["id"]) not in answer_map
                or not (
                    answer_map[str(question["id"])].get("answer") or ""
                ).strip()
            )
        ]

        if missing:
            return jsonify(
                error=(
                    "Please answer all interview questions "
                    "before submitting"
                ),
                unanswered_count=len(missing),
            ), 400

        submitted_at = _now()

        # Update only answers that have not been submitted yet.
        # This permits retries after an interrupted submission.
        for question in questions:
            item = answer_map[str(question["id"])]

            if item.get("submitted_at"):
                continue

            rest(
                "interview_answers",
                "PATCH",
                params={
                    "id": f"eq.{item['id']}",
                    "application_id": f"eq.{application_id}",
                    "applicant_id": f"eq.{g.user['id']}",
                    "submitted_at": "is.null",
                },
                payload={
                    "submitted_at": submitted_at,
                    "updated_at": submitted_at,
                },
                service=True,
            )

        # Confirm that every question has a submitted answer.
        verified = rest(
            "interview_answers",
            params={
                "application_id": f"eq.{application_id}",
                "select": "question_id,submitted_at",
            },
            service=True,
        ) or []

        verified_map = {
            str(item["question_id"]): item
            for item in verified
        }

        incomplete = [
            str(question["id"])
            for question in questions
            if (
                str(question["id"]) not in verified_map
                or not verified_map[str(question["id"])].get(
                    "submitted_at"
                )
            )
        ]

        if incomplete:
            return jsonify(
                error="Some answers could not be submitted. Please retry."
            ), 502

    except SupabaseError:
        log.exception("Unable to submit interview answers")

        return jsonify(
            error="Unable to submit interview answers"
        ), 502

    return jsonify(
        message="Interview answers submitted successfully",
        submitted_at=submitted_at,
        locked=True,
    ), 200


# ============================================================
# APPLICATION DETAIL
# ============================================================

@bp.get("/applications/<uuid:application_id>")
@require_auth
def application_detail(application_id):
    try:
        rows = rest(
            "applications",
            params={
                "id": f"eq.{application_id}",
                "select": APPLICATION_SELECT,
            },
            service=True,
        ) or []

        if not rows:
            return jsonify(error="Application not found"), 404

        application = rows[0]
        job = application.get("jobs") or {}

        if not _can_view(application, job, g.user["id"]):
            return jsonify(error="Application not found"), 404

        analyses = rest(
            "resume_analyses",
            params={
                "application_id": f"eq.{application_id}",
                "select": "*",
                "order": "created_at.desc",
                "limit": "1",
            },
            service=True,
        ) or []

        questions = rest(
            "interview_questions",
            params={
                "application_id": f"eq.{application_id}",
                "select": "id,question_type,question,created_at",
                "order": "created_at.asc",
            },
            service=True,
        ) or []

        answers = rest(
            "interview_answers",
            params={
                "application_id": f"eq.{application_id}",
                "select": (
                    "id,question_id,answer,submitted_at,"
                    "created_at,updated_at"
                ),
                "order": "created_at.asc",
            },
            service=True,
        ) or []

        history = rest(
            "application_status_history",
            params={
                "application_id": f"eq.{application_id}",
                "select": "old_status,new_status,changed_by,changed_at",
                "order": "changed_at.asc",
            },
            service=True,
        ) or []

    except SupabaseError:
        log.exception("Unable to load application detail")

        return jsonify(
            error="Unable to load application"
        ), 502

    viewer_role = (
        "recruiter"
        if job.get("recruiter_id") == g.user["id"]
        else "applicant"
    )

    # Recruiters must not see unsent candidate drafts.
    if viewer_role == "recruiter":
        answers = [
            answer for answer in answers
            if answer.get("submitted_at")
        ]

    application.pop("resume_path", None)
    job.pop("recruiter_id", None)

    return jsonify(
        application=application,
        analysis=analyses[0] if analyses else None,
        interview_questions=questions,
        interview_answers=answers,
        history=history,
        viewer_role=viewer_role,
    )


# ============================================================
# SECURE RESUME LINK
# ============================================================

@bp.get("/applications/<uuid:application_id>/resume")
@require_auth
def signed_resume(application_id):
    try:
        rows = rest(
            "applications",
            params={
                "id": f"eq.{application_id}",
                "select": "applicant_id,resume_path,jobs(recruiter_id)",
            },
            service=True,
        ) or []

    except SupabaseError:
        return jsonify(error="Unable to load application"), 502

    if not rows:
        return jsonify(error="Application not found"), 404

    application = rows[0]
    job = application.get("jobs") or {}

    if not _can_view(application, job, g.user["id"]):
        return jsonify(
            error="Not authorized to access this resume"
        ), 403

    resume_path = application.get("resume_path")

    if not resume_path:
        return jsonify(error="Resume not found"), 404

    try:
        response = requests.post(
            (
                f"{supabase_base()}/storage/v1/object/sign/"
                f"resumes/{resume_path}"
            ),
            headers=_storage_headers("application/json"),
            json={"expiresIn": 300},
            timeout=30,
        )

    except requests.RequestException:
        return jsonify(
            error="Resume storage service is unavailable"
        ), 502

    if not response.ok:
        return jsonify(
            error="Unable to create secure resume link"
        ), 502

    data = response.json()
    signed = data.get("signedURL") or data.get("signedUrl")

    if not signed:
        return jsonify(
            error="Unable to create secure resume link"
        ), 502

    if signed.startswith("/"):
        signed = f"{supabase_base()}/storage/v1{signed}"

    return jsonify(
        url=signed,
        expires_in=300,
    )


# ============================================================
# UPDATE APPLICATION STATUS
# ============================================================

@bp.patch("/applications/<uuid:application_id>/status")
@require_role("recruiter")
def update_status(application_id):
    data = request.get_json(silent=True) or {}
    status = data.get("status")

    if status not in APPLICATION_STATUSES:
        return jsonify(error="Invalid application status"), 400

    try:
        rows = rest(
            "applications",
            params={
                "id": f"eq.{application_id}",
                "select": (
                    "id,applicant_id,email,status,"
                    "jobs(id,title,recruiter_id)"
                ),
            },
            service=True,
        ) or []

        if not rows:
            return jsonify(error="Application not found"), 404

        application = rows[0]
        job = application.get("jobs") or {}

        if job.get("recruiter_id") != g.user["id"]:
            return jsonify(
                error="Not authorized for this application"
            ), 403

        old_status = application.get("status")

        rest(
            "applications",
            "PATCH",
            params={
                "id": f"eq.{application_id}",
            },
            payload={
                "status": status,
            },
            service=True,
        )

        rest(
            "application_status_history",
            "POST",
            payload=[{
                "application_id": str(application_id),
                "old_status": old_status,
                "new_status": status,
                "changed_by": g.user["id"],
            }],
            service=True,
        )

        if status == "shortlisted":
            _ensure_interview_questions(str(application_id))

    except SupabaseError as exc:
        log.exception(
            "Unable to update application status: Supabase HTTP %s",
            exc.status,
        )

        return jsonify(
            error="Unable to update application status"
        ), 502

    email = {
        "sent": False,
        "error": None,
    }

    if status in {"shortlisted", "rejected"}:
        recipient = (
            admin_email(application["applicant_id"])
            or application.get("email", "")
        )

        title = job.get("title", "the role")

        if status == "shortlisted":
            subject = f"You have been shortlisted for {title}"

            body = (
                "Good news! The recruiter has shortlisted your application. "
                "Watch for interview details."
            )
        else:
            subject = f"Update on your application for {title}"

            body = (
                "Thank you for applying. The recruiter has decided "
                "not to move forward with your application."
            )

        sent, error = notify(
            recipient,
            subject,
            body + "\n\nSmartHire",
        )

        email = {
            "sent": sent,
            "error": error,
        }

    return jsonify(
        message="Status updated",
        status=status,
        email=email,
    )
