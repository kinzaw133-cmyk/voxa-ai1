"""
AI translation service for Voxa AI (bidirectional Urdu <-> English).
Prioritizes the trained real-time greetings vector model for exact/near greeting
phrases, uses OpenAI (conditioned with all trained greeting pairs) when
configured, or falls back to the public MyMemory translation API.
Never fabricates a fake translation when no backend is available.
"""

import json
import math
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from django.conf import settings
from openai import OpenAI

from .greetings_model import build_few_shot_examples_text, match_trained_greeting
from .speech_service import clean_speech_transcript, format_for_natural_speech

PLACEHOLDER_KEY = "your-openai-api-key"

UR_TO_EN_SYSTEM_PROMPT = (
    "You are Voxa AI, a real-time Urdu-to-English voice assistant translator. "
    "Translate the user's spoken or typed Urdu accurately into natural, fluent English. "
    "Follow these exact canonical translations whenever those greetings or phrases appear:\n"
    f"{build_few_shot_examples_text('ur')}\n\n"
    "Return ONLY the English translation with proper punctuation and capitalization, "
    "with no explanations or extra text."
)

EN_TO_UR_SYSTEM_PROMPT = (
    "You are Voxa AI, a real-time English-to-Urdu voice assistant translator. "
    "Translate the user's spoken or typed English accurately into natural, fluent Urdu script. "
    "Follow these exact canonical translations whenever those greetings or phrases appear:\n"
    f"{build_few_shot_examples_text('en')}\n\n"
    "Return ONLY the Urdu translation in proper Urdu script, with no transliteration, "
    "explanations, or extra text."
)

CHAT_SYSTEM_PROMPT = (
    "You are Voxa AI, a helpful, concise voice-enabled AI assistant. "
    "Keep responses clear and conversational."
)


class TranslationBackendError(Exception):
    """Raised when no real translation backend can complete the translation."""

    def __init__(self, message: str, status_code: int = 503, code: str = "BACKEND_UNAVAILABLE"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def is_openai_configured() -> bool:
    """Return True when a non-placeholder OpenAI API key is present."""
    key = (settings.OPENAI_API_KEY or "").strip()
    return bool(key) and key != PLACEHOLDER_KEY


def preprocess_text(text: str) -> dict:
    """Normalize whitespace and compute real preprocessing & vector stats."""
    normalized = re.sub(r"\s+", " ", text).strip()
    tokens = [tok for tok in re.split(r"\s+", normalized) if tok]
    char_count = len(normalized)
    dims = 8
    buckets = [0.0] * dims
    for idx, ch in enumerate(normalized):
        buckets[(ord(ch) + idx) % dims] += 1.0
    norm = math.sqrt(sum(v * v for v in buckets)) or 1.0
    vector_preview = [round(v / norm, 3) for v in buckets]
    return {
        "normalized_text": normalized,
        "token_count": len(tokens),
        "char_count": char_count,
        "vector_dims": dims,
        "vector_preview": vector_preview,
    }


def _translate_via_openai(text: str, source_lang: str, target_lang: str) -> dict:
    """Translate text between Urdu and English using the configured OpenAI model."""
    system_prompt = (
        EN_TO_UR_SYSTEM_PROMPT
        if (source_lang == "en" and target_lang == "ur")
        else UR_TO_EN_SYSTEM_PROMPT
    )
    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    response = client.chat.completions.create(
        model=settings.OPENAI_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": text},
        ],
        temperature=0.2,
    )
    translated = (response.choices[0].message.content or "").strip()
    if not translated:
        raise TranslationBackendError(
            "OpenAI returned an empty translation. Please try again.",
            status_code=502,
            code="EMPTY_TRANSLATION",
        )
    return {
        "translated_text": translated,
        "engine": f"OpenAI ({settings.OPENAI_MODEL})",
        "mode": "openai",
    }


def _translate_via_mymemory(text: str, source_lang: str, target_lang: str) -> dict:
    """Translate text using the public MyMemory translation API."""
    langpair = f"{source_lang}|{target_lang}"
    query = urllib.parse.urlencode({"q": text, "langpair": langpair})
    url = f"https://api.mymemory.translated.net/get?{query}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "VoxaAI-Translator/1.0"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status != 200:
                raise TranslationBackendError(
                    "Translation service returned an unexpected response.",
                    status_code=503,
                    code="FALLBACK_HTTP_ERROR",
                )
            data = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise TranslationBackendError(
            "Translation backend is unavailable. Configure a valid OPENAI_API_KEY in .env "
            "or check your internet connection.",
            status_code=503,
            code="OPENAI_NOT_CONFIGURED",
        ) from exc

    status_code = data.get("responseStatus")
    translated = (data.get("responseData") or {}).get("translatedText", "").strip()
    if status_code != 200 or not translated or translated.upper().startswith("MYMEMORY WARNING"):
        raise TranslationBackendError(
            "Translation service could not process this request right now. "
            "Configure OPENAI_API_KEY in .env for reliable AI translation.",
            status_code=503,
            code="FALLBACK_UNAVAILABLE",
        )

    return {
        "translated_text": translated,
        "engine": "MyMemory Translation API",
        "mode": "mymemory",
    }


def translate_text(
    text: str,
    source_lang: str = "ur",
    target_lang: str = "en",
    enhance_voice: bool = True,
) -> dict:
    """
    Preprocess text, optionally run AI speech transcript cleanup & prosody
    enhancement, check the trained bidirectional greeting vector model, and
    otherwise delegate to OpenAI or the public translation backend.
    Never fabricates a fake translation if backends are unavailable.
    """
    prep = preprocess_text(text)
    cleaned = prep["normalized_text"]
    enhancements = []

    if enhance_voice:
        transcript_res = clean_speech_transcript(cleaned, source_lang=source_lang)
        cleaned = transcript_res["cleaned_text"]
        enhancements.extend(transcript_res["applied"])

    greeting_match = match_trained_greeting(cleaned, source_lang=source_lang)
    if greeting_match:
        confidence_pct = int(round(greeting_match["confidence"] * 100))
        entry = greeting_match["entry"]
        translated_val = entry["urdu"] if target_lang == "ur" else entry["english"]
        result = {
            "translated_text": translated_val,
            "engine": f"Trained Greeting Model ({confidence_pct}% match)",
            "mode": "trained_greetings",
        }
    elif is_openai_configured():
        result = _translate_via_openai(cleaned, source_lang, target_lang)
    else:
        allow_fallback = getattr(settings, "ENABLE_PUBLIC_TRANSLATION_FALLBACK", True)
        if not allow_fallback:
            raise TranslationBackendError(
                "OPENAI_API_KEY is not configured in .env. Please add a valid API key to enable translation.",
                status_code=503,
                code="OPENAI_NOT_CONFIGURED",
            )
        result = _translate_via_mymemory(cleaned, source_lang, target_lang)

    final_translated = result["translated_text"]
    if enhance_voice:
        # Preserve canonical short greeting strings; apply natural speech prosody for general phrases
        use_ai_polish = result["mode"] != "trained_greetings" and is_openai_configured()
        if result["mode"] != "trained_greetings":
            speech_res = format_for_natural_speech(
                final_translated,
                target_lang=target_lang,
                use_ai_polish=use_ai_polish,
                api_key=settings.OPENAI_API_KEY,
                model=settings.OPENAI_MODEL,
            )
            final_translated = speech_res["enhanced_text"]
            enhancements.extend(speech_res["applied"])
        else:
            enhancements.append("canonical_greeting_prosody")

    urdu_text = cleaned if source_lang == "ur" else final_translated
    english_text = final_translated if target_lang == "en" else cleaned

    return {
        "source_lang": source_lang,
        "target_lang": target_lang,
        "source_text": cleaned,
        "translated_text": final_translated,
        "urdu_text": urdu_text,
        "english_text": english_text,
        "engine": result["engine"],
        "mode": result["mode"],
        "voice_enhanced": enhance_voice,
        "enhancements": enhancements,
        "pipeline": {
            "token_count": prep["token_count"],
            "char_count": prep["char_count"],
            "vector_dims": prep["vector_dims"],
            "vector_preview": prep["vector_preview"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    }


def translate_urdu_to_english(urdu_text: str) -> dict:
    """Backward-compatible wrapper for Urdu -> English translation."""
    return translate_text(urdu_text, source_lang="ur", target_lang="en")


def _sanitize_history(history: list | None) -> list[dict[str, str]]:
    """Keep up to the last 10 valid user/assistant turns for chat context."""
    if not isinstance(history, list):
        return []

    cleaned: list[dict[str, str]] = []
    for item in history[-10:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            cleaned.append({"role": role, "content": content.strip()[:2000]})
    return cleaned


def generate_reply(message: str, history: list | None = None) -> dict[str, str]:
    """Generate an assistant reply via OpenAI when configured."""
    if not is_openai_configured():
        raise TranslationBackendError(
            "OPENAI_API_KEY is not configured in .env.",
            status_code=503,
            code="OPENAI_NOT_CONFIGURED",
        )

    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    messages = [{"role": "system", "content": CHAT_SYSTEM_PROMPT}]
    messages.extend(_sanitize_history(history))
    messages.append({"role": "user", "content": message})

    response = client.chat.completions.create(
        model=settings.OPENAI_MODEL,
        messages=messages,
    )
    reply_text = (response.choices[0].message.content or "").strip()
    if not reply_text:
        reply_text = "I received an empty response. Please try asking again."

    return {
        "reply": reply_text,
        "mode": "openai",
        "model": settings.OPENAI_MODEL,
    }
