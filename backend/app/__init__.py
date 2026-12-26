import os

from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException


def _allowed_origins():
    raw = os.getenv("FRONTEND_URL", "http://localhost:5173")
    return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]


def create_app():
    load_dotenv()
    app = Flask(__name__)
    CORS(app, resources={r"/api/*": {"origins": _allowed_origins()}})
    # Allow a 5 MB resume plus form fields; the resume itself is checked separately.
    app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024

    from .routes.health import bp as health_bp
    from .routes.auth import bp as auth_bp
    from .routes.jobs import bp as jobs_bp
    from .routes.applications import bp as applications_bp
    from .routes.ai import bp as ai_bp
    from .routes.reports import bp as reports_bp
    from .routes.contact import bp as contact_bp
    for blueprint in (health_bp, auth_bp, jobs_bp, applications_bp, ai_bp, reports_bp, contact_bp):
        app.register_blueprint(blueprint)

    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @app.get("/")
    def root():
        return jsonify(status="ok", api="SmartHire API")

    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Not found"), 404

    @app.errorhandler(413)
    def too_large(_):
        return jsonify(error="Request is larger than the allowed 5 MB resume limit"), 413

    @app.errorhandler(405)
    def method_not_allowed(_):
        return jsonify(error="Method not allowed"), 405

    @app.errorhandler(Exception)
    def unexpected(error):
        if isinstance(error, HTTPException):
            return jsonify(error=error.description), error.code
        app.logger.exception("Unhandled server error")
        return jsonify(error="Internal server error"), 500

    return app
