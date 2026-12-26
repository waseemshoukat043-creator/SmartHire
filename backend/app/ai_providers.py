import json
import os
import re

import requests


class ProviderUnavailable(RuntimeError):
    """An AI provider is not configured, rate limited, or returned an unusable response."""


def gemini(prompt, json_mode=False, timeout=45):
    key = os.getenv("GEMINI_API_KEY", "")
    if not key:
        raise ProviderUnavailable("Gemini API key is not configured")
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    body = {"contents": [{"parts": [{"text": prompt}]}]}
    if json_mode:
        body["generationConfig"] = {"responseMimeType": "application/json"}
    try:
        response = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": key, "Content-Type": "application/json"},
            json=body,
            timeout=timeout,
        )
    except requests.RequestException as exc:
        raise ProviderUnavailable(f"Gemini request failed: {exc.__class__.__name__}")
    if not response.ok:
        raise ProviderUnavailable(f"Gemini returned HTTP {response.status_code}")
    try:
        return response.json()["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, TypeError, ValueError):
        raise ProviderUnavailable("Gemini returned no text")


def groq(prompt, timeout=45):
    key = os.getenv("GROQ_API_KEY", "")
    if not key:
        raise ProviderUnavailable("Groq API key is not configured")
    model = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
    try:
        response = requests.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={"model": model, "messages": [{"role": "user", "content": prompt}]},
            timeout=timeout,
        )
    except requests.RequestException as exc:
        raise ProviderUnavailable(f"Groq request failed: {exc.__class__.__name__}")
    if not response.ok:
        raise ProviderUnavailable(f"Groq returned HTTP {response.status_code}")
    try:
        return response.json()["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError, ValueError):
        raise ProviderUnavailable("Groq returned no text")


def parse_json_object(text):
    """Parse a JSON object from model output, tolerating markdown fences and surrounding prose."""
    if not text:
        raise ValueError("Empty model output")
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("No JSON object in model output")
    data = json.loads(cleaned[start:end + 1])
    if not isinstance(data, dict):
        raise ValueError("Model output is not a JSON object")
    return data


def generate_text(prompt):
    """Gemini first, Groq second. Raises ProviderUnavailable when neither answers."""
    errors = []
    for name, call in (("gemini", gemini), ("groq", groq)):
        try:
            return call(prompt), name
        except ProviderUnavailable as exc:
            errors.append(str(exc))
    raise ProviderUnavailable("; ".join(errors))
