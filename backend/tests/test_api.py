import io
import json
import os
import unittest
from unittest.mock import patch

ENV = {
    "SUPABASE_URL": "https://fake-project.supabase.co",
    "SUPABASE_ANON_KEY": "anon-test-key",
    "SUPABASE_PUBLISHABLE_KEY": "anon-test-key",
    "SUPABASE_SERVICE_ROLE_KEY": "service-test-key",
    # Empty values stop load_dotenv() from pulling real keys into the test run.
    "GEMINI_API_KEY": "",
    "GROQ_API_KEY": "",
    "SMTP_HOST": "",
    "FRONTEND_URL": "http://localhost:5173",
}
os.environ.update(ENV)

from app import create_app  # noqa: E402
from app import rate_limit  # noqa: E402
from app.analysis import normalize  # noqa: E402
from app.ai_providers import parse_json_object  # noqa: E402
from app.validation import check_resume, ValidationError  # noqa: E402
from tests.fake_supabase import FakeSupabase  # noqa: E402

RECRUITER = ("tok-recruiter", "11111111-1111-1111-1111-111111111111", "recruiter@example.com", "recruiter")
APPLICANT = ("tok-applicant", "22222222-2222-2222-2222-222222222222", "applicant@example.com", "applicant")
OTHER = ("tok-other", "33333333-3333-3333-3333-333333333333", "other@example.com", "applicant")


def make_docx(lines):
    from docx import Document
    document = Document()
    for line in lines:
        document.add_paragraph(line)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


RESUME_LINES = [
    "Ayesha Khan",
    "Bachelor of Computer Science, COMSATS University Islamabad",
    "Experience: 3 years building web apps with Python and Flask",
    "Built a React dashboard backed by PostgreSQL",
    "Projects: inventory management system",
]


class SmartHireApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = create_app()
        cls.app.config["TESTING"] = True

    def setUp(self):
        self.env_patch = patch.dict(os.environ, ENV)
        self.env_patch.start()
        rate_limit.reset()
        self.fake = FakeSupabase()
        for token, user_id, email, role in (RECRUITER, APPLICANT, OTHER):
            self.fake.add_user(token, user_id, email, role)
        self.patches = self.fake.start()
        self.client = self.app.test_client()

    def tearDown(self):
        for item in self.patches:
            item.stop()
        self.env_patch.stop()

    # helpers -------------------------------------------------------------------
    def auth(self, who):
        return {"Authorization": f"Bearer {who[0]}"}

    def create_job(self, status="open", title="Python Developer"):
        response = self.client.post("/api/jobs", json={
            "title": title,
            "description": "We need a backend developer comfortable with Python, Flask and SQL databases.",
            "location": "Vehari",
            "required_skills": ["Python", "Flask", "React", "SQL"],
            "experience_required": 2,
        }, headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 201, response.get_json())
        job = response.get_json()["job"]
        if status != "open":
            patched = self.client.patch(f"/api/jobs/{job['id']}", json={"status": status},
                                        headers=self.auth(RECRUITER))
            self.assertEqual(patched.status_code, 200, patched.get_json())
        return job

    def apply(self, job_id, who=APPLICANT, filename="resume.docx", content=None, full_name="Ayesha Khan"):
        if content is None:
            content = make_docx(RESUME_LINES)
        return self.client.post(
            "/api/applications",
            data={
                "job_id": job_id, "full_name": full_name, "email": who[2],
                "phone": "03001234567", "address": "Vehari, Punjab",
                "resume": (io.BytesIO(content), filename),
            },
            headers=self.auth(who),
            content_type="multipart/form-data",
        )

    # health and configuration ---------------------------------------------------
    def test_health_reports_services_without_secrets(self):
        response = self.client.get("/api/health/services")
        body = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertTrue(body["supabase"])
        self.assertFalse(body["gemini"])
        self.assertFalse(body["smtp"])
        self.assertNotIn("service-test-key", json.dumps(body))

    def test_security_headers_present(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(response.headers.get("X-Frame-Options"), "DENY")

    # authentication and authorization -------------------------------------------
    def test_protected_routes_require_a_token(self):
        self.assertEqual(self.client.get("/api/me").status_code, 401)
        self.assertEqual(self.client.get("/api/applications").status_code, 401)
        response = self.client.get("/api/me", headers={"Authorization": "Bearer forged"})
        self.assertEqual(response.status_code, 401)

    def test_applicant_cannot_read_other_candidates_via_role_parameter(self):
        job = self.create_job()
        self.assertEqual(self.apply(job["id"]).status_code, 201)
        response = self.client.get("/api/applications?role=recruiter", headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("full_name", response.get_data(as_text=True))

    def test_recruiter_listing_is_limited_to_own_jobs(self):
        mine = self.create_job(title="Mine")
        self.assertEqual(self.apply(mine["id"]).status_code, 201)
        self.fake.add_user("tok-rec2", "44444444-4444-4444-4444-444444444444", "rec2@example.com", "recruiter")
        other_job = self.client.post("/api/jobs", json={
            "title": "Theirs", "description": "Someone else's job with enough description text.",
        }, headers={"Authorization": "Bearer tok-rec2"}).get_json()["job"]
        response = self.client.get(f"/api/applications?role=recruiter&job_id={other_job['id']}",
                                   headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 403)
        response = self.client.get("/api/applications?role=recruiter", headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.get_json()), 1)

    def test_role_cannot_be_changed_through_profile_endpoint(self):
        response = self.client.patch("/api/profile", json={"role": "recruiter"}, headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 400)
        role = next(p["role"] for p in self.fake.tables["profiles"] if p["id"] == APPLICANT[1])
        self.assertEqual(role, "applicant")

    def test_profile_update_accepts_allowed_fields(self):
        response = self.client.patch("/api/profile", json={"phone": "03001234567", "bio": "Final year CS student"},
                                     headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 200)
        me = self.client.get("/api/me", headers=self.auth(APPLICANT)).get_json()
        self.assertEqual(me["profile"]["phone"], "03001234567")

    def test_profile_rejects_non_https_avatar(self):
        response = self.client.patch("/api/profile", json={"avatar_url": "http://evil.example/x.png"},
                                     headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 400)

    # jobs ------------------------------------------------------------------------
    def test_recruiter_can_create_and_read_job(self):
        job = self.create_job()
        self.assertEqual(job["experience_years"], 2)
        self.assertEqual(job["experience_required"], 2)
        response = self.client.get(f"/api/jobs/{job['id']}")
        self.assertEqual(response.status_code, 200)

    def test_applicant_cannot_create_job(self):
        response = self.client.post("/api/jobs", json={"title": "x", "description": "A long enough description."},
                                    headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 403)

    def test_job_validation_errors(self):
        response = self.client.post("/api/jobs", json={"title": "", "description": "short"},
                                    headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 400)
        response = self.client.post("/api/jobs", json={
            "title": "Dev", "description": "Enough description text here.", "status": "archived",
        }, headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 400)
        response = self.client.post("/api/jobs", json={
            "title": "Dev", "description": "Enough description text here.", "experience_years": 99,
        }, headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 400)

    def test_public_listing_shows_only_open_jobs(self):
        self.create_job(title="Open role")
        self.create_job(title="Closed role", status="closed")
        titles = [job["title"] for job in self.client.get("/api/jobs").get_json()]
        self.assertEqual(titles, ["Open role"])

    def test_closed_job_detail_is_hidden_from_guests(self):
        closed = self.create_job(status="closed")
        self.assertEqual(self.client.get(f"/api/jobs/{closed['id']}").status_code, 404)
        self.assertEqual(self.client.get(f"/api/jobs/{closed['id']}", headers=self.auth(RECRUITER)).status_code, 200)

    def test_job_search_and_filters(self):
        self.create_job(title="Python Developer")
        self.client.post("/api/jobs", json={
            "title": "Designer", "description": "Create interface designs for our product team.",
            "location": "Lahore", "required_skills": ["Figma"], "experience_years": 5,
        }, headers=self.auth(RECRUITER))
        by_search = self.client.get("/api/jobs?search=designer").get_json()
        self.assertEqual([j["title"] for j in by_search], ["Designer"])
        by_skill = self.client.get("/api/jobs?skill=flask").get_json()
        self.assertEqual([j["title"] for j in by_skill], ["Python Developer"])
        by_experience = self.client.get("/api/jobs?max_experience=2").get_json()
        self.assertEqual([j["title"] for j in by_experience], ["Python Developer"])

    def test_recruiter_can_edit_and_delete_own_job(self):
        job = self.create_job()
        response = self.client.patch(f"/api/jobs/{job['id']}", json={"title": "Senior Python Developer"},
                                     headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["job"]["title"], "Senior Python Developer")
        response = self.client.patch(f"/api/jobs/{job['id']}", json={"title": "Hijack"}, headers=self.auth(OTHER))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.delete(f"/api/jobs/{job['id']}", headers=self.auth(RECRUITER)).status_code, 200)

    # applications ----------------------------------------------------------------
    def test_apply_stores_pending_application_with_analysis(self):
        job = self.create_job()
        response = self.apply(job["id"])
        self.assertEqual(response.status_code, 201, response.get_json())
        body = response.get_json()
        self.assertEqual(body["application"]["status"], "pending")
        self.assertIn("python", body["analysis"]["strengths"])
        self.assertIn("sql", body["analysis"]["missing_skills"] + body["analysis"]["strengths"])
        self.assertGreaterEqual(body["analysis"]["match_score"], 0)
        self.assertLessEqual(body["analysis"]["match_score"], 100)
        self.assertEqual(len(self.fake.tables["resume_analyses"]), 1)
        self.assertEqual(self.fake.tables["email_logs"][0]["status"], "failed")

    def test_apply_rejects_closed_job(self):
        job = self.create_job(status="closed")
        self.assertEqual(self.apply(job["id"]).status_code, 409)

    def test_apply_rejects_duplicate(self):
        job = self.create_job()
        self.assertEqual(self.apply(job["id"]).status_code, 201)
        self.assertEqual(self.apply(job["id"]).status_code, 409)

    def test_apply_rejects_unknown_job(self):
        self.assertEqual(self.apply("55555555-5555-5555-5555-555555555555").status_code, 404)

    def test_apply_rejects_unsupported_extension(self):
        job = self.create_job()
        response = self.apply(job["id"], filename="resume.exe", content=b"MZ")
        self.assertEqual(response.status_code, 400)

    def test_apply_rejects_fake_pdf_content(self):
        job = self.create_job()
        response = self.apply(job["id"], filename="resume.pdf", content=b"not really a pdf")
        self.assertEqual(response.status_code, 400)
        self.assertIn("valid PDF", response.get_json()["error"])
        self.assertEqual(self.fake.storage, {})

    def test_apply_rejects_oversized_resume(self):
        job = self.create_job()
        response = self.apply(job["id"], filename="resume.pdf", content=b"%PDF-" + b"0" * (5 * 1024 * 1024))
        self.assertIn(response.status_code, (400, 413))
        self.assertEqual(self.fake.storage, {})

    def test_apply_requires_contact_fields(self):
        job = self.create_job()
        response = self.client.post("/api/applications", data={
            "job_id": job["id"], "full_name": "", "email": APPLICANT[2], "phone": "1", "address": "x",
            "resume": (io.BytesIO(make_docx(RESUME_LINES)), "resume.docx"),
        }, headers=self.auth(APPLICANT), content_type="multipart/form-data")
        self.assertEqual(response.status_code, 400)

    def test_recruiter_cannot_apply(self):
        job = self.create_job()
        self.assertEqual(self.apply(job["id"], who=RECRUITER).status_code, 403)

    def test_applicant_sees_own_application_detail_only(self):
        job = self.create_job()
        application_id = self.apply(job["id"]).get_json()["application"]["id"]
        own = self.client.get(f"/api/applications/{application_id}", headers=self.auth(APPLICANT))
        self.assertEqual(own.status_code, 200)
        self.assertEqual(own.get_json()["viewer_role"], "applicant")
        self.assertNotIn("resume_path", own.get_json()["application"])
        other = self.client.get(f"/api/applications/{application_id}", headers=self.auth(OTHER))
        self.assertEqual(other.status_code, 404)

    def test_resume_access_is_limited_to_owner_and_recruiter(self):
        job = self.create_job()
        application_id = self.apply(job["id"]).get_json()["application"]["id"]
        self.assertEqual(self.client.get(f"/api/applications/{application_id}/resume",
                                         headers=self.auth(APPLICANT)).status_code, 200)
        self.assertEqual(self.client.get(f"/api/applications/{application_id}/resume",
                                         headers=self.auth(RECRUITER)).status_code, 200)
        self.assertEqual(self.client.get(f"/api/applications/{application_id}/resume",
                                         headers=self.auth(OTHER)).status_code, 403)

    # status workflow ---------------------------------------------------------------
    def test_shortlisting_creates_interview_questions_and_history(self):
        job = self.create_job()
        application_id = self.apply(job["id"]).get_json()["application"]["id"]
        response = self.client.patch(f"/api/applications/{application_id}/status",
                                     json={"status": "shortlisted"}, headers=self.auth(RECRUITER))
        self.assertEqual(response.status_code, 200, response.get_json())
        self.assertFalse(response.get_json()["email"]["sent"])
        self.assertIn("not configured", response.get_json()["email"]["error"])
        questions = [q for q in self.fake.tables["interview_questions"] if q["application_id"] == application_id]
        self.assertGreaterEqual(len(questions), 3)
        self.assertEqual(len(self.fake.tables["application_status_history"]), 1)
        # Shortlisting again must not duplicate the question set.
        self.client.patch(f"/api/applications/{application_id}/status", json={"status": "held"},
                          headers=self.auth(RECRUITER))
        self.client.patch(f"/api/applications/{application_id}/status", json={"status": "shortlisted"},
                          headers=self.auth(RECRUITER))
        questions_after = [q for q in self.fake.tables["interview_questions"] if q["application_id"] == application_id]
        self.assertEqual(len(questions_after), len(questions))

    def test_every_status_value_is_accepted_by_the_schema(self):
        job = self.create_job()
        application_id = self.apply(job["id"]).get_json()["application"]["id"]
        for status in ("pending", "shortlisted", "held", "rejected", "hired"):
            response = self.client.patch(f"/api/applications/{application_id}/status", json={"status": status},
                                         headers=self.auth(RECRUITER))
            self.assertEqual(response.status_code, 200, (status, response.get_json()))

    def test_invalid_status_and_wrong_recruiter_are_rejected(self):
        job = self.create_job()
        application_id = self.apply(job["id"]).get_json()["application"]["id"]
        bad = self.client.patch(f"/api/applications/{application_id}/status", json={"status": "submitted"},
                                headers=self.auth(RECRUITER))
        self.assertEqual(bad.status_code, 400)
        self.fake.add_user("tok-rec2", "44444444-4444-4444-4444-444444444444", "rec2@example.com", "recruiter")
        other = self.client.patch(f"/api/applications/{application_id}/status", json={"status": "hired"},
                                  headers={"Authorization": "Bearer tok-rec2"})
        self.assertEqual(other.status_code, 403)

    # AI endpoints ------------------------------------------------------------------
    def test_ai_endpoints_require_authentication(self):
        self.assertEqual(self.client.post("/api/ai/generate", json={"prompt": "hi"}).status_code, 401)
        self.assertEqual(self.client.post("/api/ai/analyze", json={"resume_text": "x", "job_description": "y"}).status_code, 401)

    def test_ai_generate_reports_unavailable_provider_gracefully(self):
        response = self.client.post("/api/ai/generate", json={"prompt": "Summarise Flask"},
                                    headers=self.auth(APPLICANT))
        self.assertEqual(response.status_code, 503)
        self.assertIn("unavailable", response.get_json()["error"])

    def test_ai_analyze_falls_back_to_rules_without_keys(self):
        response = self.client.post("/api/ai/analyze", json={
            "resume_text": "\n".join(RESUME_LINES), "job_description": "Python Flask SQL developer",
        }, headers=self.auth(APPLICANT))
        body = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(body["provider"], "rules")
        self.assertIn("match_score", body["analysis"])

    def test_ai_requests_are_rate_limited(self):
        statuses = [self.client.post("/api/ai/generate", json={"prompt": "hi"},
                                     headers=self.auth(APPLICANT)).status_code for _ in range(21)]
        self.assertEqual(statuses[-1], 429)

    # reports ----------------------------------------------------------------------
    def test_recruiter_summary_counts_real_data(self):
        job = self.create_job()
        self.apply(job["id"])
        summary = self.client.get("/api/reports/summary", headers=self.auth(RECRUITER)).get_json()
        self.assertEqual(summary["jobs"], 1)
        self.assertEqual(summary["applications"], 1)
        self.assertEqual(summary["status_counts"]["pending"], 1)
        self.assertEqual(summary["jobs_breakdown"][0]["applications"], 1)
        self.assertFalse(summary["email_configured"])
        self.assertEqual(self.client.get("/api/reports/summary", headers=self.auth(APPLICANT)).status_code, 403)

    def test_daily_summary_reports_missing_smtp_clearly(self):
        job = self.create_job()
        self.apply(job["id"])
        response = self.client.post("/api/reports/daily-summary", headers=self.auth(RECRUITER))
        body = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertFalse(body["sent"])
        self.assertFalse(body["configured"])
        self.assertEqual(body["pending_applications"], 1)

    # contact ----------------------------------------------------------------------
    def test_contact_form_validates_and_reports_missing_smtp(self):
        bad = self.client.post("/api/contact", json={"name": "A", "email": "nope", "message": "short"})
        self.assertEqual(bad.status_code, 400)
        response = self.client.post("/api/contact", json={
            "name": "Ayesha", "email": "ayesha@example.com", "message": "Hello, I would like a demo.",
        })
        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.get_json()["configured"])

    # pure helpers -----------------------------------------------------------------
    def test_parse_json_object_handles_fences_and_prose(self):
        data = parse_json_object('Here you go:\n```json\n{"match_score": 72, "strengths": ["python"]}\n```')
        self.assertEqual(data["match_score"], 72)
        with self.assertRaises(ValueError):
            parse_json_object("no json here")

    def test_normalize_clamps_scores_and_drops_bad_types(self):
        result = normalize({"match_score": 250, "strengths": "not-a-list", "extracted": None}, "gemini")
        self.assertEqual(result["match_score"], 100)
        self.assertEqual(result["strengths"], [])
        self.assertEqual(result["extracted"]["analysis_source"], "gemini")

    def test_check_resume_validates_signature(self):
        self.assertEqual(check_resume("cv.PDF", b"%PDF-1.4 minimal"), ".pdf")
        with self.assertRaises(ValidationError):
            check_resume("cv.pdf", b"plain text")
        with self.assertRaises(ValidationError):
            check_resume("cv.docx", b"not a zip")


if __name__ == "__main__":
    unittest.main()
