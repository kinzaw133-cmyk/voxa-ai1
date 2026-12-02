"""
Speech & AI Voice Enhancement helpers for Voxa AI.
Cleans speech-to-text transcripts and tunes translated text for clear,
natural-sounding SpeechSynthesis playback.
"""

import re

from django.conf import settings
from openai import OpenAI

_FILLER_EN_RE = re.compile(r"\b(?:um+|uh+|er+|ah+)\b", re.IGNORECASE)
_DUP_WORD_RE = re.compile(r"\b(\w+)(\s+\1\b)+", re.IGNORECASE)


def clean_speech_transcript(text: str, source_lang: str = "ur") -> dict:
    """
    Normalize speech recognition output by removing accidental stutters,
    extra whitespace, and filler artifacts.
    """
    original = (text or "").strip()
    cleaned = re.sub(r"\s+", " ", original)
    applied = []

    if source_lang == "en":
        no_fillers = _FILLER_EN_RE.sub("", cleaned)
        if no_fillers != cleaned:
            cleaned = re.sub(r"\s+", " ", no_fillers).strip()
            applied.append("filler_removal")

    deduped = _DUP_WORD_RE.sub(r"\1", cleaned)
    if deduped != cleaned:
        cleaned = deduped.strip()
        applied.append("stutter_cleanup")

    if source_lang == "en" and cleaned:
        cleaned = cleaned[0].upper() + cleaned[1:]

    return {
        "cleaned_text": cleaned or original,
        "applied": applied,
    }


def format_for_natural_speech(
    text: str,
    target_lang: str = "en",
    use_ai_polish: bool = False,
    api_key: str = "",
    model: str = "gpt-4o-mini",
) -> dict:
    """
    Enhance translated text for natural voice synthesis cadence and clarity.
    """
    enhanced = re.sub(r"\s+", " ", (text or "")).strip()
    applied = ["cadence_spacing"]

    # Normalize spacing around punctuation so TTS pauses naturally
    enhanced = re.sub(r"\s+([,.?!؛،۔])", r"\1", enhanced)
    enhanced = re.sub(r"([,.?!])(?=[^\s])", r"\1 ", enhanced)
    enhanced = re.sub(r"\s+", " ", enhanced).strip()

    if target_lang == "en" and enhanced:
        enhanced = enhanced[0].upper() + enhanced[1:]
        if enhanced[-1] not in ".!?":
            enhanced = f"{enhanced}."
        applied.append("sentence_intonation")
    elif target_lang == "ur" and enhanced:
        if enhanced[-1] not in "۔؟?!.":
            enhanced = f"{enhanced}۔"
        applied.append("urdu_cadence")

    if use_ai_polish and api_key and api_key != "your-openai-api-key" and len(enhanced.split()) > 3:
        try:
            client = OpenAI(api_key=api_key)
            prompt = (
                "Lightly polish punctuation and phrasing of this sentence so it sounds natural "
                "and smooth when spoken aloud by a voice assistant, without changing its meaning. "
                "Return ONLY the polished sentence."
            )
            resp = client.chat.completions.create(
                model=model or getattr(settings, "OPENAI_MODEL", "gpt-4o-mini"),
                messages=[
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": enhanced},
                ],
                temperature=0.1,
            )
            ai_text = (resp.choices[0].message.content or "").strip()
            if ai_text:
                enhanced = ai_text
                applied.append("ai_prosody_polish")
        except Exception:
            # Keep deterministic prosody enhancement if optional AI polish fails
            pass

    return {
        "enhanced_text": enhanced,
        "applied": applied,
    }
