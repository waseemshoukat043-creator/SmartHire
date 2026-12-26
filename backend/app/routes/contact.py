import os

from flask import Blueprint, jsonify, request

from ..notifications import send_email, smtp_configured
from ..rate_limit import allow
from ..validation import clean_text, is_email, ValidationError

bp = Blueprint("contact", __name__, url_prefix="/api")


@bp.post("/contact")
def contact():
    client = (request.headers.get("X-Forwarded-For", request.remote_addr or "unknown")).split(",")[0].strip()
    if not allow(f"contact:{client}", 5, 600):
        return jsonify(error="Too many messages. Please wait a few minutes and try again."), 429
    data = request.get_json(silent=True) or request.form.to_dict()
    try:
        name = clean_text(data.get("name"), 100, "Name", required=True)
        email = clean_text(data.get("email"), 254, "Email", required=True)
        if not is_email(email):
            raise ValidationError("Enter a valid email address")
        message = clean_text(data.get("message"), 2000, "Message", required=True)
        if len(message) < 10:
            raise ValidationError("Message must be at least 10 characters")
    except ValidationError as exc:
        return jsonify(error=str(exc)), 400
    if not smtp_configured():
        return jsonify(
            error="Email delivery is not configured on this server yet. Ask the administrator to set SMTP_HOST in backend/.env.",
            configured=False,
        ), 503
    recipient = os.getenv("CONTACT_RECIPIENT") or os.getenv("EMAIL_FROM", "")
    if not recipient:
        return jsonify(error="CONTACT_RECIPIENT is not set on the server", configured=False), 503
    sent, error = send_email(recipient, f"SmartHire contact from {name}",
                             f"From: {name} <{email}>\n\n{message}", reply_to=email)
    if not sent:
        return jsonify(error=error, configured=True), 502
    return jsonify(message="Thanks, your message was sent."), 201
