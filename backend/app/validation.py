import io
import re
import zipfile

MAX_RESUME_BYTES = 5 * 1024 * 1024
ALLOWED_RESUME_EXTENSIONS = {".pdf", ".docx"}
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
UUID_PATTERN = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


class ValidationError(ValueError):
    pass


def is_uuid(value):
    return bool(value) and bool(UUID_PATTERN.match(str(value)))


def is_email(value):
    return bool(value) and len(value) <= 254 and bool(EMAIL_PATTERN.match(value))


def clean_text(value, max_length, field, required=False):
    text = (value or "").strip() if isinstance(value, str) else ""
    if value is not None and not isinstance(value, str):
        raise ValidationError(f"{field} must be text")
    if required and not text:
        raise ValidationError(f"{field} is required")
    if len(text) > max_length:
        raise ValidationError(f"{field} must be {max_length} characters or fewer")
    return text


def clean_int(value, field, minimum, maximum, default=0):
    if value in (None, ""):
        return default
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        raise ValidationError(f"{field} must be a whole number")
    if number < minimum or number > maximum:
        raise ValidationError(f"{field} must be between {minimum} and {maximum}")
    return number


def clean_skills(value):
    if value is None or value == "":
        return []
    if isinstance(value, str):
        value = value.split(",")
    if not isinstance(value, list):
        raise ValidationError("required_skills must be a list")
    skills = []
    for item in value:
        skill = str(item).strip()[:40]
        if skill and skill.lower() not in {s.lower() for s in skills}:
            skills.append(skill)
    if len(skills) > 30:
        raise ValidationError("required_skills can include at most 30 skills")
    return skills


def check_resume(filename, content):
    """Validate extension, size and file signature. Returns the lowercase extension."""
    name = (filename or "").strip().lower()
    dot = name.rfind(".")
    extension = name[dot:] if dot != -1 else ""
    if extension not in ALLOWED_RESUME_EXTENSIONS:
        raise ValidationError("Only PDF and DOCX resumes are accepted")
    if not content:
        raise ValidationError("The resume file is empty")
    if len(content) > MAX_RESUME_BYTES:
        raise ValidationError("Resume exceeds 5 MB")
    if extension == ".pdf" and not content.startswith(b"%PDF-"):
        raise ValidationError("The file is not a valid PDF")
    if extension == ".docx":
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                if "word/document.xml" not in archive.namelist():
                    raise ValidationError("The file is not a valid DOCX document")
        except zipfile.BadZipFile:
            raise ValidationError("The file is not a valid DOCX document")
    return extension
