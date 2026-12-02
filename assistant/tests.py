import json
import urllib.error
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.urls import reverse

from .greetings_model import TRAINED_GREETINGS
from .speech_service import clean_speech_transcript, format_for_natural_speech


class HomePageTests(TestCase):
    def test_homepage_loads(self):
        """The homepage should respond with status 200 (OK)."""
        response = self.client.get(reverse("assistant:index"))
        self.assertEqual(response.status_code, 200)

    def test_homepage_contains_brand_name(self):
        """The homepage should show the name Voxa AI."""
        response = self.client.get(reverse("assistant:index"))
        self.assertContains(response, "Voxa AI")

    def test_greetings_endpoint_returns_all_13_pairs(self):
        """GET /api/greetings/ should return all 13 trained greeting pairs."""
        response = self.client.get(reverse("assistant:greetings"))
        self.assertEqual(response.status_code, 200)
        greetings = response.json()["greetings"]
        self.assertEqual(len(greetings), 13)
        self.assertEqual(len(TRAINED_GREETINGS), 13)


class TranslateApiTests(TestCase):
    def test_translate_rejects_empty_text(self):
        """Empty Urdu input should return HTTP 400 with an error message."""
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "   "}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def test_translate_rejects_invalid_json(self):
        """Malformed JSON bodies should return HTTP 400."""
        response = self.client.post(
            reverse("assistant:translate"),
            data="not-json",
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)

    def test_trained_greetings_match_accurately_in_real_time(self):
        """All 13 trained Urdu greetings should resolve accurately via the trained model."""
        expected_pairs = [
            ("جی ہاں", "Yes"),
            ("نہیں", "No"),
            ("براہ کرم", "Please"),
            ("خوش آمدید", "Welcome"),
            ("السلام علیکم", "Hello"),
            ("وعلیکم السلام", "Hello / Peace be upon you too"),
            ("صبح بخیر", "Good morning"),
            ("شب بخیر", "Good night"),
            ("خدا حافظ", "Goodbye"),
            ("آپ کیسے ہیں؟", "How are you?"),
            ("میں ٹھیک ہوں", "I am fine"),
            ("آپ سے مل کر خوشی ہوئی", "Nice to meet you"),
            ("شکریہ", "Thank you"),
        ]
        for urdu, expected_english in expected_pairs:
            response = self.client.post(
                reverse("assistant:translate"),
                data=json.dumps({"text": urdu}),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertEqual(payload["mode"], "trained_greetings")
            self.assertEqual(payload["english_text"], expected_english)

    def test_trained_greetings_handle_stt_variants(self):
        """Common speech-to-text spelling variants should still match trained greetings."""
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "اسلام علیکم"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["mode"], "trained_greetings")
        self.assertEqual(payload["english_text"], "Hello")

    @override_settings(OPENAI_API_KEY="your-openai-api-key", ENABLE_PUBLIC_TRANSLATION_FALLBACK=False)
    def test_translate_returns_503_when_general_backend_unconfigured(self):
        """Unseen sentences with unconfigured backend must return an error, never a fake translation."""
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "موسم بہت اچھا ہے اور ہم پارک جا رہے ہیں"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 503)
        payload = response.json()
        self.assertEqual(payload["code"], "OPENAI_NOT_CONFIGURED")
        self.assertNotIn("english_text", payload)

    @override_settings(OPENAI_API_KEY="your-openai-api-key", ENABLE_PUBLIC_TRANSLATION_FALLBACK=True)
    @patch("assistant.ai_service.urllib.request.urlopen")
    def test_translate_returns_503_when_fallback_network_unavailable(self, mock_urlopen):
        """Network failure on public fallback must return 503 error, not a fake result."""
        mock_urlopen.side_effect = urllib.error.URLError("offline")
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "آج کا دن بہت خوبصورت ہے"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 503)
        self.assertIn("error", response.json())

    @override_settings(OPENAI_API_KEY="your-openai-api-key", ENABLE_PUBLIC_TRANSLATION_FALLBACK=True)
    @patch("assistant.ai_service.urllib.request.urlopen")
    def test_translate_uses_mymemory_fallback_when_available(self, mock_urlopen):
        """For unseen sentences when OpenAI is unconfigured, real MyMemory API response is returned."""
        fake_body = json.dumps(
            {"responseStatus": 200, "responseData": {"translatedText": "Today is a beautiful day."}}
        ).encode("utf-8")

        class FakeResp:
            status = 200

            def read(self):
                return fake_body

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        mock_urlopen.return_value = FakeResp()

        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "آج کا دن بہت خوبصورت ہے"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["mode"], "mymemory")
        self.assertEqual(payload["english_text"], "Today is a beautiful day.")

    @override_settings(OPENAI_API_KEY="sk-test-key", OPENAI_MODEL="gpt-4o-mini")
    @patch("assistant.ai_service.OpenAI")
    def test_translate_uses_openai_when_configured(self, mock_openai_cls):
        """Configured OpenAI key should translate unseen Urdu sentences via OpenAI."""
        mock_choice = type(
            "Choice",
            (),
            {"message": type("Msg", (), {"content": "Where is the nearest library?"})()},
        )()
        mock_response = type("Resp", (), {"choices": [mock_choice]})()
        mock_openai_cls.return_value.chat.completions.create.return_value = mock_response

        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "قریب ترین لائبریری کہاں ہے؟"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["mode"], "openai")
        self.assertEqual(payload["english_text"], "Where is the nearest library?")
        self.assertEqual(payload["pipeline"]["vector_dims"], 8)

    def test_trained_greetings_translate_english_to_urdu(self):
        """Trained English greetings should resolve to canonical Urdu in en->ur mode."""
        pairs = [
            ("Hello", "السلام علیکم"),
            ("Good morning", "صبح بخیر"),
            ("How are you?", "آپ کیسے ہیں؟"),
            ("Thank you", "شکریہ"),
            ("Nice to meet you", "آپ سے مل کر خوشی ہوئی"),
        ]
        for english, expected_urdu in pairs:
            response = self.client.post(
                reverse("assistant:translate"),
                data=json.dumps(
                    {"text": english, "source_lang": "en", "target_lang": "ur"}
                ),
                content_type="application/json",
            )
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertEqual(payload["mode"], "trained_greetings")
            self.assertEqual(payload["translated_text"], expected_urdu)
            self.assertEqual(payload["urdu_text"], expected_urdu)

    @override_settings(OPENAI_API_KEY="sk-test-key", OPENAI_MODEL="gpt-4o-mini")
    @patch("assistant.ai_service.OpenAI")
    def test_translate_english_to_urdu_uses_openai_when_configured(self, mock_openai_cls):
        """Configured OpenAI key should translate unseen English lines into Urdu."""
        mock_choice = type(
            "Choice",
            (),
            {"message": type("Msg", (), {"content": "میں کتاب پڑھ رہا ہوں۔"})()},
        )()
        mock_response = type("Resp", (), {"choices": [mock_choice]})()
        mock_openai_cls.return_value.chat.completions.create.return_value = mock_response

        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps(
                {
                    "text": "I am reading a book.",
                    "source_lang": "en",
                    "target_lang": "ur",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["mode"], "openai")
        self.assertEqual(payload["translated_text"], "میں کتاب پڑھ رہا ہوں۔")

    def test_translate_rejects_invalid_direction(self):
        """Identical or unsupported source/target languages should return HTTP 400."""
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps({"text": "Hello", "source_lang": "en", "target_lang": "en"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["code"], "INVALID_DIRECTION")


class ChatApiTests(TestCase):
    @override_settings(OPENAI_API_KEY="your-openai-api-key")
    def test_chat_requires_configured_openai(self):
        """Chat endpoint returns 503 when OpenAI is unconfigured."""
        response = self.client.post(
            reverse("assistant:chat"),
            data=json.dumps({"message": "hello"}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 503)

    @override_settings(OPENAI_API_KEY="sk-test-key", OPENAI_MODEL="gpt-4o-mini")
    @patch("assistant.ai_service.OpenAI")
    def test_chat_uses_openai_when_configured(self, mock_openai_cls):
        """Configured OpenAI key should delegate to the OpenAI client."""
        mock_choice = type(
            "Choice",
            (),
            {"message": type("Msg", (), {"content": "Test AI response"})()},
        )()
        mock_response = type("Resp", (), {"choices": [mock_choice]})()
        mock_openai_cls.return_value.chat.completions.create.return_value = mock_response

        response = self.client.post(
            reverse("assistant:chat"),
            data=json.dumps(
                {
                    "message": "Hi there",
                    "history": [{"role": "user", "content": "Previous"}],
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["mode"], "openai")
        self.assertEqual(payload["reply"], "Test AI response")


class VoiceEnhancerTests(TestCase):
    def test_clean_speech_transcript_removes_fillers_and_stutters(self):
        """Speech enhancer should strip filler words and consecutive duplicates."""
        res = clean_speech_transcript("um hello hello", source_lang="en")
        self.assertEqual(res["cleaned_text"], "Hello")
        self.assertIn("filler_removal", res["applied"])
        self.assertIn("stutter_cleanup", res["applied"])

    def test_format_for_natural_speech_adds_cadence_punctuation(self):
        """Voice enhancer should format spacing and terminal punctuation."""
        res = format_for_natural_speech("good morning ,everyone", target_lang="en")
        self.assertEqual(res["enhanced_text"], "Good morning, everyone.")
        self.assertIn("sentence_intonation", res["applied"])

    def test_translate_applies_voice_enhancer_to_stt_input(self):
        """POST /api/translate/ with enhance_voice=True cleans fillers before matching."""
        response = self.client.post(
            reverse("assistant:translate"),
            data=json.dumps(
                {
                    "text": "um thank you thank you",
                    "source_lang": "en",
                    "target_lang": "ur",
                    "enhance_voice": True,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload["voice_enhanced"])
        self.assertEqual(payload["translated_text"], "شکریہ")
