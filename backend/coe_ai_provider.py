"""Provider boundary for COE AI suggestions.

This module returns suggestions only. It never writes marks or publishes results.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request


def mask_student_identifiers(text: str) -> str:
    value = str(text or "")
    value = re.sub(r"\b[A-Z]{0,4}\d{5,}\b", "[STUDENT_ID]", value, flags=re.IGNORECASE)
    value = re.sub(r"\b\d{10,12}\b", "[IDENTIFIER]", value)
    return value


def max_completion_tokens():
    try:
        return max(128, min(8000, int(os.getenv("OPENAI_EVALUATION_MAX_COMPLETION_TOKENS", "1200"))))
    except (TypeError, ValueError):
        return 1200


def _ocr_pdf(source: str, directory: str) -> str:
    """OCR scanned pages with the optional Poppler + Tesseract toolchain."""
    renderer = shutil.which("pdftoppm")
    tesseract = shutil.which("tesseract")
    if not renderer or not tesseract:
        raise RuntimeError("The PDF contains no extractable text; configure pdftoppm and tesseract for OCR.")
    prefix = os.path.join(directory, "page")
    rendered = subprocess.run(
        [renderer, "-png", "-r", os.getenv("ERP_OCR_DPI", "200"), source, prefix],
        capture_output=True, timeout=180, check=False,
    )
    if rendered.returncode != 0:
        raise RuntimeError("OCR page rendering failed.")
    pages = sorted(
        os.path.join(directory, name) for name in os.listdir(directory)
        if name.startswith("page-") and name.lower().endswith(".png")
    )
    if not pages:
        raise RuntimeError("OCR page rendering produced no pages.")
    if len(pages) > 200:
        raise RuntimeError("OCR refused a PDF with more than 200 pages.")
    chunks = []
    for page in pages:
        result = subprocess.run([tesseract, page, "stdout", "-l", os.getenv("ERP_OCR_LANG", "eng")],
                                capture_output=True, timeout=90, check=False)
        if result.returncode == 0:
            chunks.append(result.stdout.decode("utf-8", errors="replace"))
    return "\n\n".join(chunks).strip()


def extract_pdf_text(pdf_bytes: bytes) -> str:
    """Prefer native text and use the configured local OCR toolchain for scans."""
    executable = shutil.which("pdftotext")
    with tempfile.TemporaryDirectory(prefix="coe-ai-") as directory:
        source = os.path.join(directory, "script.pdf")
        target = os.path.join(directory, "script.txt")
        with open(source, "wb") as handle:
            handle.write(pdf_bytes)
        text = ""
        if executable:
            result = subprocess.run([executable, "-layout", source, target], capture_output=True, timeout=60, check=False)
            if result.returncode == 0 and os.path.exists(target):
                with open(target, "r", encoding="utf-8", errors="replace") as handle:
                    text = handle.read().strip()
        if not text:
            text = _ocr_pdf(source, directory)
    if not text:
        raise RuntimeError("OCR completed but produced no readable text; manual evaluation is required.")
    return text


def evaluate_with_openai(*, extracted_text: str, paper_setup: dict, model: str = "") -> dict:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is not configured; AI evaluation remains queued.")
    model = model.strip() or os.getenv("OPENAI_EVALUATION_MODEL", "gpt-4o-mini").strip()
    safe_text = mask_student_identifiers(extracted_text)[:180000]
    prompt = {
        "instruction": "Suggest question-wise marks using only the supplied paper setup and answer text. Return JSON with scores, confidence and flags. Never invent missing answers.",
        "paper_setup": paper_setup,
        "answer_text": safe_text,
    }
    body = {
        "model": model,
        "temperature": 0,
        "max_completion_tokens": max_completion_tokens(),
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": json.dumps(prompt, ensure_ascii=False)}],
    }
    request = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers={"content-type": "application/json", "authorization": f"Bearer {api_key}"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = json.loads(response.read().decode("utf-8"))
    content = payload.get("choices", [{}])[0].get("message", {}).get("content", "")
    parsed = json.loads(content)
    parsed["model"] = model
    parsed["usage"] = payload.get("usage") or {}
    parsed["input_hash"] = hashlib.sha256(safe_text.encode("utf-8")).hexdigest()
    return parsed


def evaluate_with_provider(*, provider: str, extracted_text: str, paper_setup: dict, model: str = "") -> dict:
    """Dispatch through the configured provider boundary without changing the AI safety contract."""
    name = str(provider or "openai").strip().lower()
    if name == "openai":
        return evaluate_with_openai(extracted_text=extracted_text, paper_setup=paper_setup, model=model)
    if name in {"openai_compatible", "compatible"}:
        endpoint = os.getenv("COE_AI_PROVIDER_ENDPOINT", "").strip()
        if not endpoint:
            raise RuntimeError("COE_AI_PROVIDER_ENDPOINT is not configured for the OpenAI-compatible provider.")
        # The compatible provider intentionally reuses the same request/response contract.
        # Its endpoint and credential remain deployment configuration, never user input.
        return _evaluate_with_endpoint(extracted_text=extracted_text, paper_setup=paper_setup, model=model,
                                       endpoint=endpoint, api_key=os.getenv("OPENAI_API_KEY", ""))
    raise RuntimeError(f"Unsupported COE AI provider: {provider}")


def _evaluate_with_endpoint(*, extracted_text: str, paper_setup: dict, model: str, endpoint: str, api_key: str) -> dict:
    """OpenAI-compatible transport; kept separate so provider dispatch remains testable."""
    if not api_key.strip():
        raise RuntimeError("OPENAI_API_KEY is not configured; AI evaluation remains queued.")
    model = model.strip() or os.getenv("OPENAI_EVALUATION_MODEL", "gpt-4o-mini").strip()
    safe_text = mask_student_identifiers(extracted_text)[:180000]
    prompt = {"instruction": "Suggest question-wise marks using only the supplied paper setup and answer text. Return JSON with scores, confidence and flags. Never invent missing answers.", "paper_setup": paper_setup, "answer_text": safe_text}
    body = {"model": model, "temperature": 0, "max_completion_tokens": max_completion_tokens(), "response_format": {"type": "json_object"}, "messages": [{"role": "user", "content": json.dumps(prompt, ensure_ascii=False)}]}
    request = urllib.request.Request(endpoint.rstrip("/") + "/chat/completions", data=json.dumps(body).encode("utf-8"), headers={"content-type": "application/json", "authorization": f"Bearer {api_key}"}, method="POST")
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = json.loads(response.read().decode("utf-8"))
    content = payload.get("choices", [{}])[0].get("message", {}).get("content", "")
    parsed = json.loads(content)
    parsed.update(model=model, usage=payload.get("usage") or {}, input_hash=hashlib.sha256(safe_text.encode("utf-8")).hexdigest())
    return parsed
