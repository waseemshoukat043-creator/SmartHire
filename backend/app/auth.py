import os
from functools import wraps

import requests
from flask import request, jsonify, g

from .supabase_client import rest, SupabaseError, supabase_base, anon_key


def _bearer_token():
    header = request.headers.get("Authorization", "")
    return header.removeprefix("Bearer ").strip()


def verify_token(token):
    """Return the Supabase Auth user for a token, None if invalid. Raises requests errors if Auth is down."""
    response = requests.get(
        f"{supabase_base()}/auth/v1/user",
        headers={"apikey": anon_key(), "Authorization": f"Bearer {token}"},
        timeout=20,
    )
    if not response.ok:
        return None
    return response.json()


def get_role(user_id):
    profiles = rest("profiles", params={"id": f"eq.{user_id}", "select": "role"}, service=True) or []
    return profiles[0].get("role") if profiles else None


def require_auth(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        token = _bearer_token()
        if not token:
            return jsonify(error="Authorization required"), 401
        try:
            user = verify_token(token)
        except requests.RequestException:
            return jsonify(error="Authentication service is unavailable. Try again shortly."), 503
        if not user or not user.get("id"):
            return jsonify(error="Invalid or expired session"), 401
        g.user = user
        g.token = token
        return fn(*args, **kwargs)
    return wrapped


def require_role(role):
    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapped(*args, **kwargs):
            try:
                current = get_role(g.user["id"])
            except SupabaseError:
                return jsonify(error="Profile service is unavailable"), 503
            if current != role:
                return jsonify(error=f"{role.capitalize()} role required"), 403
            g.role = current
            return fn(*args, **kwargs)
        return wrapped
    return decorator


def admin_email(user_id):
    """Look up an Auth user's email with the service role. Returns '' when unavailable."""
    try:
        response = requests.get(
            f"{supabase_base()}/auth/v1/admin/users/{user_id}",
            headers={
                "apikey": os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""),
                "Authorization": f"Bearer {os.getenv('SUPABASE_SERVICE_ROLE_KEY', '')}",
            },
            timeout=20,
        )
        return response.json().get("email", "") if response.ok else ""
    except requests.RequestException:
        return ""
