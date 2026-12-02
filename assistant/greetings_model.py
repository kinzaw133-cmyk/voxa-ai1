"""
Bidirectional trained Urdu <-> English greeting & courtesy phrase model.
Combines text normalization, character n-gram vectorization, and cosine similarity
matching for real-time voice assistant responses in both directions, and exports
canonical pairs for OpenAI few-shot prompt conditioning.
"""

import math
import re
from collections import Counter

TRAINED_GREETINGS = [
    {
        "id": "yes",
        "urdu": "جی ہاں",
        "english": "Yes",
        "category_en": "Response",
        "category_ur": "جواب",
        "aliases_ur": ["جی ہاں", "جی ہاں جی", "ہاں جی"],
        "aliases_en": ["yes", "yeah", "yep"],
    },
    {
        "id": "no",
        "urdu": "نہیں",
        "english": "No",
        "category_en": "Response",
        "category_ur": "جواب",
        "aliases_ur": ["نہیں", "جی نہیں"],
        "aliases_en": ["no", "nope"],
    },
    {
        "id": "please",
        "urdu": "براہ کرم",
        "english": "Please",
        "category_en": "Courtesy",
        "category_ur": "شائستگی",
        "aliases_ur": ["براہ کرم", "برائے کرم", "مہربانی کر کے"],
        "aliases_en": ["please"],
    },
    {
        "id": "welcome",
        "urdu": "خوش آمدید",
        "english": "Welcome",
        "category_en": "Greeting",
        "category_ur": "خوش آمدید",
        "aliases_ur": ["خوش آمدید"],
        "aliases_en": ["welcome", "you are welcome"],
    },
    {
        "id": "hello",
        "urdu": "السلام علیکم",
        "english": "Hello",
        "category_en": "Greeting",
        "category_ur": "سلام",
        "aliases_ur": ["السلام علیکم", "اسلام علیکم", "السلام و علیکم", "اسلام و علیکم"],
        "aliases_en": ["hello", "hi", "hey", "assalam o alaikum", "salam"],
    },
    {
        "id": "hello-reply",
        "urdu": "وعلیکم السلام",
        "english": "Hello / Peace be upon you too",
        "category_en": "Greeting",
        "category_ur": "جوابِ سلام",
        "aliases_ur": ["وعلیکم السلام", "و علیکم السلام", "وعلیکم اسلام"],
        "aliases_en": [
            "hello peace be upon you too",
            "peace be upon you too",
            "walaikum assalam",
        ],
    },
    {
        "id": "good-morning",
        "urdu": "صبح بخیر",
        "english": "Good morning",
        "category_en": "Greeting",
        "category_ur": "صبح کا سلام",
        "aliases_ur": ["صبح بخیر", "صبح باخیر", "صبح خیر"],
        "aliases_en": ["good morning"],
    },
    {
        "id": "good-night",
        "urdu": "شب بخیر",
        "english": "Good night",
        "category_en": "Greeting",
        "category_ur": "رات کا سلام",
        "aliases_ur": ["شب بخیر", "شب باخیر"],
        "aliases_en": ["good night", "goodnight"],
    },
    {
        "id": "goodbye",
        "urdu": "خدا حافظ",
        "english": "Goodbye",
        "category_en": "Farewell",
        "category_ur": "الوداع",
        "aliases_ur": ["خدا حافظ", "خداحافظ"],
        "aliases_en": ["goodbye", "good bye", "bye"],
    },
    {
        "id": "how-are-you",
        "urdu": "آپ کیسے ہیں؟",
        "english": "How are you?",
        "category_en": "Conversation",
        "category_ur": "گفتگو",
        "aliases_ur": ["آپ کیسے ہیں", "آپ کیسے ہو", "اپ کیسے ہیں"],
        "aliases_en": ["how are you", "how are you doing"],
    },
    {
        "id": "im-fine",
        "urdu": "میں ٹھیک ہوں",
        "english": "I am fine",
        "category_en": "Conversation",
        "category_ur": "گفتگو",
        "aliases_ur": ["میں ٹھیک ہوں", "میں بالکل ٹھیک ہوں", "میں ٹھیک ہو"],
        "aliases_en": ["i am fine", "im fine", "i'm fine", "i am good"],
    },
    {
        "id": "nice-to-meet-you",
        "urdu": "آپ سے مل کر خوشی ہوئی",
        "english": "Nice to meet you",
        "category_en": "Courtesy",
        "category_ur": "شائستگی",
        "aliases_ur": [
            "آپ سے مل کر خوشی ہوئی",
            "اپ سے مل کر خوشی ہوئی",
            "آپ سے مل کے خوشی ہوئی",
        ],
        "aliases_en": ["nice to meet you", "pleased to meet you", "glad to meet you"],
    },
    {
        "id": "thank-you",
        "urdu": "شکریہ",
        "english": "Thank you",
        "category_en": "Courtesy",
        "category_ur": "شکریہ",
        "aliases_ur": ["شکریہ", "بہت شکریہ", "شکریہ آپ کا"],
        "aliases_en": ["thank you", "thanks", "thank you very much"],
    },
]

_DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED]")
_PUNCT_RE = re.compile(r"[؟?!.,،۔:;/\"'()\[\]{}\-_]+")


def normalize_urdu(text: str) -> str:
    """Normalize Arabic/Urdu variants, diacritics, and punctuation for matching."""
    cleaned = (text or "").strip()
    cleaned = cleaned.replace("ي", "ی").replace("ك", "ک").replace("ة", "ہ")
    cleaned = _DIACRITICS_RE.sub("", cleaned)
    cleaned = _PUNCT_RE.sub(" ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def normalize_english(text: str) -> str:
    """Normalize English casing and punctuation for matching."""
    cleaned = (text or "").strip().lower()
    cleaned = _PUNCT_RE.sub(" ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _ngram_vector(text: str) -> Counter:
    """Build a character trigram + word token frequency vector."""
    padded = f" {text} "
    grams = Counter()
    for i in range(max(0, len(padded) - 2)):
        grams[padded[i : i + 3]] += 1.0
    for token in text.split():
        grams[f"w:{token}"] += 2.0
    return grams


def _cosine_similarity(vec_a: Counter, vec_b: Counter) -> float:
    """Compute cosine similarity between two sparse frequency vectors."""
    if not vec_a or not vec_b:
        return 0.0
    common = set(vec_a.keys()) & set(vec_b.keys())
    dot = sum(vec_a[k] * vec_b[k] for k in common)
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


_INDEXED_URDU = []
_INDEXED_ENGLISH = []
for _entry in TRAINED_GREETINGS:
    _ur_variants = {_entry["urdu"], *_entry["aliases_ur"]}
    _norm_ur = [normalize_urdu(v) for v in _ur_variants if normalize_urdu(v)]
    _INDEXED_URDU.append(
        {
            "entry": _entry,
            "norm_variants": set(_norm_ur),
            "vectors": [_ngram_vector(nv) for nv in _norm_ur],
        }
    )

    _en_variants = {_entry["english"], *_entry["aliases_en"]}
    _norm_en = [normalize_english(v) for v in _en_variants if normalize_english(v)]
    _INDEXED_ENGLISH.append(
        {
            "entry": _entry,
            "norm_variants": set(_norm_en),
            "vectors": [_ngram_vector(nv) for nv in _norm_en],
        }
    )


def match_trained_greeting(
    text: str,
    source_lang: str = "ur",
    threshold: float = 0.88,
) -> dict | None:
    """
    Match spoken or typed text against the trained greeting vectors.
    Supports both source_lang="ur" and source_lang="en".
    """
    if source_lang == "en":
        norm_input = normalize_english(text)
        index = _INDEXED_ENGLISH
    else:
        norm_input = normalize_urdu(text)
        index = _INDEXED_URDU

    if not norm_input:
        return None

    for item in index:
        if norm_input in item["norm_variants"]:
            return {"entry": item["entry"], "confidence": 1.0}

    input_vec = _ngram_vector(norm_input)
    best_item = None
    best_score = 0.0
    for item in index:
        for vec in item["vectors"]:
            score = _cosine_similarity(input_vec, vec)
            if score > best_score:
                best_score = score
                best_item = item["entry"]

    if best_item and best_score >= threshold:
        return {"entry": best_item, "confidence": round(best_score, 3)}
    return None


def build_few_shot_examples_text(source_lang: str = "ur") -> str:
    """Format all trained greeting pairs as prompt conditioning examples."""
    if source_lang == "en":
        lines = [
            f'- "{item["english"]}" -> "{item["urdu"]}"'
            for item in TRAINED_GREETINGS
        ]
    else:
        lines = [
            f'- "{item["urdu"]}" -> "{item["english"]}"'
            for item in TRAINED_GREETINGS
        ]
    return "\n".join(lines)
