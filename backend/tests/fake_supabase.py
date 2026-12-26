"""In-memory stand-in for the Supabase REST, Auth and Storage APIs used by SmartHire.

It enforces the same constraints the real schema does (unique applications per job and applicant,
application status check, known columns) so the tests catch schema drift without a live project.
"""
import json
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from app.supabase_client import SupabaseError

BASE = "https://fake-project.supabase.co"
APPLICATION_STATUSES = {"pending", "shortlisted", "held", "rejected", "hired"}
APPLICATION_COLUMNS = {
    "id", "job_id", "applicant_id", "resume_path", "status", "match_score", "full_name", "email",
    "phone", "address", "created_at", "updated_at",
}
JOB_COLUMNS = {
    "id", "recruiter_id", "title", "description", "location", "employment_type", "required_skills",
    "experience_years", "status", "created_at", "updated_at",
}
PROFILE_COLUMNS = {"id", "role", "full_name", "phone", "bio", "address", "avatar_url", "created_at", "updated_at"}


class FakeResponse:
    def __init__(self, status=200, payload=None, raw=None):
        self.status_code = status
        self.ok = status < 400
        self._payload = payload
        if raw is not None:
            self.text = raw
        else:
            self.text = json.dumps(payload) if payload is not None else ""
        self.content = self.text.encode() if self.text else b""

    def json(self):
        return json.loads(self.text) if self.text else None


def _now():
    return datetime.now(timezone.utc).isoformat()


class FakeSupabase:
    def __init__(self):
        self.tables = {name: [] for name in (
            "profiles", "jobs", "applications", "resume_analyses", "interview_questions",
            "application_status_history", "email_logs",
        )}
        self.tokens = {}
        self.emails = {}
        self.storage = {}
        self.patches = []

    # -- seeding -----------------------------------------------------------------
    def add_user(self, token, user_id, email, role):
        self.tokens[token] = {"id": user_id, "email": email}
        self.emails[user_id] = email
        self.tables["profiles"].append({"id": user_id, "role": role, "full_name": email.split("@")[0],
                                        "created_at": _now(), "updated_at": _now()})

    # -- constraint checks ---------------------------------------------------------
    def _error(self, status, code, message):
        return SupabaseError(status, json.dumps({"code": code, "message": message}))

    def _check_insert(self, table, row, existing_rows):
        allowed = {
            "applications": APPLICATION_COLUMNS, "jobs": JOB_COLUMNS, "profiles": PROFILE_COLUMNS,
        }.get(table)
        if allowed is not None:
            unknown = set(row) - allowed
            if unknown:
                raise self._error(400, "PGRST204", f"Could not find the {sorted(unknown)[0]!r} column of '{table}'")
        if table == "applications":
            if row.get("status", "pending") not in APPLICATION_STATUSES:
                raise self._error(400, "23514", "new row violates check constraint applications_status_check")
            for other in existing_rows:
                if other["job_id"] == row["job_id"] and other["applicant_id"] == row["applicant_id"]:
                    raise self._error(409, "23505", "duplicate key value violates unique constraint")
        if table == "jobs" and row.get("status", "open") not in {"open", "closed"}:
            raise self._error(400, "23514", "jobs_status_check")

    # -- PostgREST filter handling -------------------------------------------------------
    @staticmethod
    def _matches(row, params):
        for key, value in params.items():
            if key in {"select", "order", "limit"}:
                continue
            op, _, arg = value.partition(".")
            current = "" if row.get(key) is None else str(row.get(key))
            if op == "eq" and current != arg:
                return False
            if op == "in" and current not in arg.strip("()").split(","):
                return False
        return True

    def _embed_job(self, row):
        job = next((j for j in self.tables["jobs"] if j["id"] == row.get("job_id")), None)
        result = dict(row)
        result["jobs"] = dict(job) if job else None
        return result

    def handle_rest(self, method, table, params, payload):
        params = params or {}
        rows = self.tables[table]
        if method == "GET":
            selected = [r for r in rows if self._matches(r, params)]
            if "limit" in params:
                selected = selected[: int(params["limit"])]
            if table == "applications" and "jobs(" in params.get("select", ""):
                selected = [self._embed_job(r) for r in selected]
            return FakeResponse(200, [dict(r) for r in selected])
        if method == "POST":
            inserted = []
            for raw in payload or []:
                row = dict(raw)
                row.setdefault("id", str(uuid.uuid4()))
                row.setdefault("created_at", _now())
                row.setdefault("updated_at", _now())
                if table == "applications":
                    row.setdefault("status", "pending")
                if table == "jobs":
                    row.setdefault("status", "open")
                    row.setdefault("experience_years", 0)
                    row.setdefault("required_skills", [])
                self._check_insert(table, row, rows)
                rows.append(row)
                inserted.append(dict(row))
            return FakeResponse(201, inserted)
        if method == "PATCH":
            matched = [r for r in rows if self._matches(r, params)]
            for row in matched:
                candidate = dict(row)
                candidate.update(payload or {})
                self._check_insert(table, candidate, [r for r in rows if r is not row])
                row.update(payload or {})
            return FakeResponse(200, [dict(r) for r in matched])
        if method == "DELETE":
            matched = [r for r in rows if self._matches(r, params)]
            for row in matched:
                rows.remove(row)
            return FakeResponse(200, [dict(r) for r in matched])
        raise AssertionError(f"unsupported method {method}")

    # -- HTTP dispatch -------------------------------------------------------------
    def _request(self, method, url, headers=None, params=None, json=None, data=None, timeout=None):
        self.patches.append((method, url))
        if url.startswith(f"{BASE}/rest/v1/"):
            table = url.split("/rest/v1/", 1)[1]
            return self.handle_rest(method, table, params, json)
        raise AssertionError(f"unexpected request {method} {url}")

    def _get(self, url, headers=None, params=None, timeout=None):
        if url == f"{BASE}/auth/v1/user":
            token = (headers or {}).get("Authorization", "").removeprefix("Bearer ").strip()
            user = self.tokens.get(token)
            return FakeResponse(200, user) if user else FakeResponse(401, {"message": "invalid"})
        if url.startswith(f"{BASE}/auth/v1/admin/users/"):
            user_id = url.rsplit("/", 1)[1]
            email = self.emails.get(user_id)
            return FakeResponse(200, {"email": email}) if email else FakeResponse(404, {})
        if url.startswith(f"{BASE}/rest/v1/"):
            table = url.split("/rest/v1/", 1)[1]
            return self.handle_rest("GET", table, params, None)
        raise AssertionError(f"unexpected GET {url}")

    def _post(self, url, headers=None, data=None, json=None, timeout=None):
        if url.startswith(f"{BASE}/storage/v1/object/resumes/"):
            path = url.split("/storage/v1/object/resumes/", 1)[1]
            self.storage[path] = data
            return FakeResponse(200, {"Key": f"resumes/{path}"})
        if url.startswith(f"{BASE}/storage/v1/object/sign/resumes/"):
            path = url.split("/storage/v1/object/sign/resumes/", 1)[1]
            if path not in self.storage:
                return FakeResponse(404, {"message": "not found"})
            return FakeResponse(200, {"signedURL": f"/object/sign/resumes/{path}?token=test"})
        if url.startswith(f"{BASE}/rest/v1/"):
            table = url.split("/rest/v1/", 1)[1]
            return self.handle_rest("POST", table, None, json)
        raise AssertionError(f"unexpected POST {url}")

    def _delete(self, url, headers=None, json=None, timeout=None):
        if url == f"{BASE}/storage/v1/object/resumes":
            for path in (json or {}).get("prefixes", []):
                self.storage.pop(path, None)
            return FakeResponse(200, [])
        raise AssertionError(f"unexpected DELETE {url}")

    def start(self):
        patches = [
            patch("requests.request", side_effect=self._request),
            patch("requests.get", side_effect=self._get),
            patch("requests.post", side_effect=self._post),
            patch("requests.delete", side_effect=self._delete),
        ]
        for item in patches:
            item.start()
        return patches
