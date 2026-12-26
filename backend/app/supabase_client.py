
import os
import json
import requests


class SupabaseError(RuntimeError):
    """Raised when a Supabase REST call fails."""

    def __init__(self, status, text):
        super().__init__(text)
        self.status = status
        self.text = text

    @property
    def code(self):
        try:
            return str(json.loads(self.text).get("code", ""))
        except (ValueError, AttributeError):
            return ""


def supabase_base():
    return os.getenv("SUPABASE_URL", "").rstrip("/")


def service_key():
    return os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")


def anon_key():
    return os.getenv("SUPABASE_ANON_KEY") or os.getenv("SUPABASE_PUBLISHABLE_KEY", "")


def supabase_headers(service=False):
    key = service_key() if service else anon_key()
    return {
        "apikey": key or "",
        "Authorization": f"Bearer {key or ''}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }


def rest(table, method="GET", params=None, payload=None, service=False):
    url = f"{supabase_base()}/rest/v1/{table}"

    response = requests.request(
        method,
        url,
        headers=supabase_headers(service),
        params=params,
        json=payload,
        timeout=30
    )

    if not response.ok:
        print(
            f"[SUPABASE ERROR] Table={table} | Method={method} | "
            f"HTTP={response.status_code} | Error={response.text[:1000]}",
            flush=True
        )
        raise SupabaseError(response.status_code, response.text)

    return response.json() if response.content else None


def configured():
    return bool(supabase_base() and service_key() and anon_key())
