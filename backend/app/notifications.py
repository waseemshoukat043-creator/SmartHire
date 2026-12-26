import logging
import os
import smtplib
from email.message import EmailMessage

from .supabase_client import rest, SupabaseError

log = logging.getLogger("smarthire.notifications")


def smtp_configured():
    return bool(os.getenv("SMTP_HOST"))


def send_email(to, subject, body, reply_to=None):
    """Returns (sent, error). Never raises, so a mail outage cannot break a recruiter action."""
    if not smtp_configured():
        return False, "SMTP is not configured on the server. Set SMTP_HOST and related variables in backend/.env."
    if not to:
        return False, "Recipient email is missing"
    message = EmailMessage()
    message["From"] = os.getenv("EMAIL_FROM", "no-reply@smarthire.local")
    message["To"] = to
    message["Subject"] = subject
    if reply_to:
        message["Reply-To"] = reply_to
    message.set_content(body)
    try:
        with smtplib.SMTP(os.getenv("SMTP_HOST"), int(os.getenv("SMTP_PORT", "587")), timeout=20) as server:
            server.starttls()
            if os.getenv("SMTP_USER"):
                server.login(os.getenv("SMTP_USER"), os.getenv("SMTP_PASSWORD", ""))
            server.send_message(message)
        return True, None
    except Exception as exc:  # network, auth, or TLS failures are reported, not raised
        log.warning("Email send failed: %s", exc.__class__.__name__)
        return False, f"Email could not be sent ({exc.__class__.__name__})"


def notify(to, subject, body):
    """Send an email and record it in email_logs. Returns (sent, error)."""
    sent, error = send_email(to, subject, body)
    try:
        rest("email_logs", "POST", payload=[{
            "recipient": to or "",
            "subject": subject,
            "body": body,
            "status": "sent" if sent else "failed",
            "error": error,
        }], service=True)
    except SupabaseError as exc:
        log.warning("Could not write email log: %s", exc.status)
    return sent, error
