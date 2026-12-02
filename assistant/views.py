"""
Views for the assistant app.
"""

import json

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_POST
from openai import AuthenticationError, OpenAIError, RateLimitError

from .ai_service import (
    TranslationBackendError,
    generate_reply,
    is_openai_configured,
    translate_text,
)
from .greetings_model import TRAINED_GREETINGS

MAX_MESSAGE_LENGTH = 4000
SUPPORTED_LANGS = {"ur", "en"}


@ensure_csrf_cookie
def index(request):
    """Show the Voxa AI Urdu-English Voice Translator dashboard."""
    context = {
        "openai_configured": is_openai_configured(),
        "openai_model": settings.OPENAI_MODEL,
        "trained_greetings_count": len(TRAINED_GREETINGS),
    }
    return render(request, "assistant/index.html", context)


def greetings(request):
    """Return the trained Urdu-English greeting pairs."""
    return JsonResponse({"greetings": TRAINED_GREETINGS})


def _parse_json_body(request):
    """Parse and validate a JSON object body from a POST request."""
    try:
        payload = json.loads(request.body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, JsonResponse(
            {"error": "Invalid JSON request body.", "code": "INVALID_JSON"},
            status=400,
        )

    if not isinstance(payload, dict):
        return None, JsonResponse(
            {"error": "Request body must be a JSON object.", "code": "INVALID_PAYLOAD"},
            status=400,
        )
    return payload, None


@require_POST
def translate(request):
    """Translate text between Urdu and English via the configured translation backend."""
    payload, error_response = _parse_json_body(request)
    if error_response:
        return error_response

    raw_text = payload.get("text", "")
    if not isinstance(raw_text, str) or not raw_text.strip():
        return JsonResponse(
            {
                "error": "Please speak or type text before translating.",
                "code": "EMPTY_TEXT",
            },
            status=400,
        )

    source_lang = str(payload.get("source_lang", "ur")).strip().lower()
    target_lang = str(payload.get("target_lang", "en")).strip().lower()
    if source_lang not in SUPPORTED_LANGS or target_lang not in SUPPORTED_LANGS or source_lang == target_lang:
        return JsonResponse(
            {
                "error": "Unsupported translation direction. Use ur->en or en->ur.",
                "code": "INVALID_DIRECTION",
            },
            status=400,
        )

    input_text = raw_text.strip()
    if len(input_text) > MAX_MESSAGE_LENGTH:
        return JsonResponse(
            {
                "error": f"Input is too long (max {MAX_MESSAGE_LENGTH} characters).",
                "code": "TEXT_TOO_LONG",
            },
            status=400,
        )

    enhance_voice = bool(payload.get("enhance_voice", True))

    try:
        result = translate_text(
            input_text,
            source_lang=source_lang,
            target_lang=target_lang,
            enhance_voice=enhance_voice,
        )
    except TranslationBackendError as exc:
        return JsonResponse({"error": exc.message, "code": exc.code}, status=exc.status_code)
    except AuthenticationError:
        return JsonResponse(
            {
                "error": "OpenAI authentication failed. Check OPENAI_API_KEY in your .env file.",
                "code": "OPENAI_AUTH_ERROR",
            },
            status=401,
        )
    except RateLimitError:
        return JsonResponse(
            {
                "error": "OpenAI rate limit or quota exceeded. Please try again later.",
                "code": "OPENAI_RATE_LIMIT",
            },
            status=429,
        )
    except OpenAIError as exc:
        return JsonResponse(
            {"error": f"OpenAI translation failed: {exc}", "code": "OPENAI_ERROR"},
            status=502,
        )

    return JsonResponse(result)


@require_POST
def chat(request):
    """Handle general chat messages when OpenAI is configured."""
    payload, error_response = _parse_json_body(request)
    if error_response:
        return error_response

    raw_message = payload.get("message", "")
    if not isinstance(raw_message, str) or not raw_message.strip():
        return JsonResponse(
            {"error": "Please enter or speak a message before sending."},
            status=400,
        )

    message = raw_message.strip()
    if len(message) > MAX_MESSAGE_LENGTH:
        return JsonResponse(
            {"error": f"Message is too long (max {MAX_MESSAGE_LENGTH} characters)."},
            status=400,
        )

    try:
        result = generate_reply(message, history=payload.get("history"))
    except TranslationBackendError as exc:
        return JsonResponse({"error": exc.message, "code": exc.code}, status=exc.status_code)
    except AuthenticationError:
        return JsonResponse(
            {
                "error": "OpenAI authentication failed. Please check OPENAI_API_KEY in your .env file."
            },
            status=401,
        )
    except RateLimitError:
        return JsonResponse(
            {"error": "OpenAI rate limit or quota exceeded. Please try again later."},
            status=429,
        )
    except OpenAIError as exc:
        return JsonResponse({"error": f"OpenAI request failed: {exc}"}, status=502)

    return JsonResponse(result)
