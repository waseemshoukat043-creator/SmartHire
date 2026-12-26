import re


COMMON_SKILLS = (
    "python", "javascript", "typescript", "react", "node", "node.js", "sql", "postgresql", "mongodb",
    "flask", "django", "angular", "html", "css", "aws", "docker", "kubernetes", "git", "linux",
    "machine learning", "data analysis", "communication", "leadership", "rest api", "express",
)
EDUCATION_PATTERN = re.compile(
    r"\b(bachelor|master|phd|bs|bsc|b\.sc|ms|msc|m\.sc|mba|diploma|university|college|degree)\b", re.IGNORECASE
)
EXPERIENCE_YEARS_PATTERN = re.compile(r"(\d{1,2})\+?\s*(?:years?|yrs?)", re.IGNORECASE)


def _matches(skill, text):
    return re.search(r"(?<![a-z0-9])" + re.escape(skill.lower()) + r"(?![a-z0-9])", text.lower()) is not None


def extract_skills(text, extra_skills=()):
    skills = {skill for skill in COMMON_SKILLS if _matches(skill, text)}
    skills.update(skill.strip() for skill in extra_skills if skill and _matches(skill.strip(), text))
    return sorted(skills)


def _lines_with(text, pattern, limit=5):
    found = []
    for line in text.splitlines():
        cleaned = line.strip()
        if cleaned and pattern.search(cleaned):
            found.append(cleaned[:160])
        if len(found) >= limit:
            break
    return found


def analyze(resume_text, job_description, required_skills=None):
    """Deterministic fallback used when no AI provider answers. Scores skills and keyword coverage."""
    required = [skill for skill in (required_skills or []) if skill]
    resume_skills = set(extract_skills(resume_text, required))
    job_skills = set(extract_skills(job_description, required))
    missing = sorted(job_skills - resume_skills)
    if job_skills:
        skill_score = (len(job_skills & resume_skills) / len(job_skills)) * 70
    else:
        skill_score = 35
    description_words = set(re.findall(r"[a-z0-9+#.-]{3,}", job_description.lower()))
    resume_words = set(re.findall(r"[a-z0-9+#.-]{3,}", resume_text.lower()))
    coverage = len(description_words & resume_words) / max(len(description_words), 1)
    score = round(max(0, min(100, skill_score + coverage * 30)))
    strengths = sorted(resume_skills & job_skills)
    years = [int(value) for value in EXPERIENCE_YEARS_PATTERN.findall(resume_text)]
    feedback = (
        "The resume covers several requested skills. Review the missing skills before the interview."
        if strengths
        else "The resume needs clearer evidence of the skills listed in the job requirements."
    )
    return {
        "match_score": score,
        "extracted": {
            "skills": sorted(resume_skills),
            "education": _lines_with(resume_text, EDUCATION_PATTERN),
            "experience": _lines_with(resume_text, re.compile(r"experience|intern|engineer|developer", re.IGNORECASE)),
            "projects": _lines_with(resume_text, re.compile(r"\bproject", re.IGNORECASE)),
            "years_experience": max(years) if years else 0,
        },
        "strengths": strengths,
        "missing_skills": missing,
        "feedback": feedback,
        "technical_questions": [f"Describe a project where you used {skill}." for skill in strengths[:5]],
        "behavioral_questions": [
            "Describe a challenging project and how you delivered it.",
            "Tell us about a disagreement with a teammate and how it was resolved.",
        ],
    }
