import io

from PyPDF2 import PdfReader
from docx import Document


class ResumeParseError(ValueError):
    pass


def extract_text(filename, content):
    name = (filename or "").lower()
    try:
        if name.endswith(".pdf"):
            reader = PdfReader(io.BytesIO(content))
            if reader.is_encrypted:
                raise ResumeParseError("Encrypted PDFs cannot be read. Upload an unlocked copy.")
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        if name.endswith(".docx"):
            document = Document(io.BytesIO(content))
            parts = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                for row in table.rows:
                    parts.extend(cell.text for cell in row.cells)
            return "\n".join(parts)
    except ResumeParseError:
        raise
    except Exception as exc:
        raise ResumeParseError(f"Could not read the resume text: {exc.__class__.__name__}")
    raise ResumeParseError("Unsupported resume format")
