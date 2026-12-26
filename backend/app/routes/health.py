import os

from flask import Blueprint, jsonify

from ..supabase_client import configured

bp = Blueprint("health", __name__, url_prefix="/api")


@bp.get("/health")
def health():
    return jsonify(status="ok")


@bp.get("/health/services")
def services():
    """Reports which optional services are configured. Never returns secret values."""
    return jsonify(
        supabase=configured(),
        gemini=bool(os.getenv("GEMINI_API_KEY")),
        groq=bool(os.getenv("GROQ_API_KEY")),
        smtp=bool(os.getenv("SMTP_HOST")),
    )
