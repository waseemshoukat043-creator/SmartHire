import re

from flask import Blueprint, jsonify, request, g

from ..auth import require_auth
from ..supabase_client import rest, SupabaseError
from ..validation import clean_text, ValidationError

bp = Blueprint("auth", __name__, url_prefix="/api")

PROFILE_FIELDS = {"full_name": 100, "phone": 30, "bio": 500, "address": 300}
AVATAR_PATTERN = re.compile(r"^https://[^\s]{1,500}$")


@bp.get("/me")
@require_auth
def me():
    user = g.user
    try:
        profiles = rest("profiles", params={"id": f"eq.{user['id']}", "select": "*"}, service=True) or []
    except SupabaseError:
        return jsonify(error="Profile service is unavailable"), 503
    return jsonify(user={"id": user.get("id"), "email": user.get("email")}, profile=(profiles or [None])[0])


@bp.patch("/profile")
@require_auth
def update_profile():
    data = request.get_json(silent=True) or {}
    payload = {}
    try:
        for field, limit in PROFILE_FIELDS.items():
            if field in data:
                payload[field] = clean_text(data[field], limit, field.replace("_", " ").capitalize())
        if "avatar_url" in data:
            avatar = clean_text(data["avatar_url"], 500, "Avatar URL")
            if avatar and not AVATAR_PATTERN.match(avatar):
                raise ValidationError("Avatar URL must start with https://")
            payload["avatar_url"] = avatar or None
    except ValidationError as exc:
        return jsonify(error=str(exc)), 400
    if not payload:
        return jsonify(error="No valid profile fields provided"), 400
    try:
        updated = rest("profiles", "PATCH", params={"id": f"eq.{g.user['id']}"}, payload=payload, service=True) or []
    except SupabaseError as exc:
        if exc.code in {"42703", "PGRST204"}:
            return jsonify(error="Profile schema is missing columns. Run supabase/setup.sql or the migrations."), 503
        return jsonify(error="Unable to save profile"), 502
    if not updated:
        return jsonify(error="Profile not found"), 404
    return jsonify(profile=updated[0])
