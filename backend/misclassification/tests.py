"""
Offline tests: the model clients are replaced by fakes, so no API key or
network access is needed.  Run with:  python manage.py test
"""

from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import SimpleTestCase
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from misclassification.models import MisclassificationLog
from misclassification.pipeline import PipelineRejection, run_check
from misclassification.pipeline.clients import ClimateGPTClient
from misclassification.pipeline.language import detect_language_local, is_arabic, is_question

URL = "/api/misclassifications/check-misclassification/"


class FakeLLM:
    """Answers each prompt type with a fixed reply."""

    def __init__(self, verdict="1", sanity="0", language="english", relevant=True, fail_language=False):
        self.verdict, self.sanity, self.language = verdict, sanity, language
        self.relevant, self.fail_language = relevant, fail_language

    def invoke(self, prompt, system=None, temperature=None):
        system = system or ""
        if "Identify the language" in system:
            if self.fail_language:
                raise RuntimeError("OpenAI down")
            return self.language
        if "strict text classifier" in prompt:
            return "Output: 1" if self.relevant else "Output: 0"
        if "Reply with exactly ONE digit: 0 or 2" in system:
            return self.sanity
        if "Reply with exactly ONE digit" in system:
            return self.verdict
        if "VAR referee" in system:
            return "RED CARD! test answer"
        return "backup scientific answer"


class FakeClimateGPT:
    def __init__(self, available=True):
        self.available = available

    def get_scientific_answer(self, query):
        return ("scientific answer", False) if self.available else (None, True)


class PipelineTests(SimpleTestCase):
    def test_misinformation_primary_path(self):
        r = run_check("Climate change is a hoax made up.", "english", llm=FakeLLM("1"), climategpt=FakeClimateGPT())
        self.assertEqual((r.verdict, r.source), (1, "climategpt"))

    def test_backup_when_climategpt_down(self):
        r = run_check("Climate change is a hoax made up.", "english", llm=FakeLLM("2"), climategpt=FakeClimateGPT(False))
        self.assertEqual((r.verdict, r.source), (2, "backup"))

    def test_sanity_check_downgrades_accurate_statement(self):
        r = run_check("Electric vehicles produce zero emissions.", "english", llm=FakeLLM("0", sanity="2"), climategpt=FakeClimateGPT())
        self.assertEqual((r.initial_verdict, r.verdict), (0, 2))

    def test_sanity_check_skipped_for_questions(self):
        r = run_check("Are humans causing climate change?", "english", llm=FakeLLM("0", sanity="2"), climategpt=FakeClimateGPT())
        self.assertEqual(r.verdict, 0)

    def test_skip_sanity_option(self):
        r = run_check("Electric vehicles produce zero emissions.", "english", llm=FakeLLM("0", sanity="2"), climategpt=FakeClimateGPT(), skip_sanity=True)
        self.assertEqual(r.verdict, 0)

    def test_rejections(self):
        with self.assertRaises(PipelineRejection):
            run_check("short", "english", llm=FakeLLM(), climategpt=FakeClimateGPT())
        with self.assertRaises(PipelineRejection):
            run_check("Who won the World Cup in 2022?", "english", llm=FakeLLM(relevant=False), climategpt=FakeClimateGPT())
        with self.assertRaises(PipelineRejection):
            run_check("Bonjour, le climat change beaucoup.", "french", llm=FakeLLM(language="other"), climategpt=FakeClimateGPT())

    def test_local_language_fallback(self):
        r = run_check("O aquecimento global é uma farsa inventada.", "english", llm=FakeLLM(fail_language=True), climategpt=FakeClimateGPT())
        self.assertEqual(r.language, "portuguese")

    def test_language_helpers(self):
        self.assertTrue(is_arabic("التغير المناخي ليس سببه النشاط البشري"))
        self.assertTrue(is_question("Iklim değişikliği gerçek mi"))
        self.assertEqual(detect_language_local("El cambio climático es una mentira inventada"), "spanish")


class ClimateGPTClientTests(SimpleTestCase):
    """The reasoning model can return a truncated final text; it must not be used."""

    def _client(self, content, reasoning, finish_reason="length"):
        from types import SimpleNamespace
        msg = SimpleNamespace(content=content, reasoning_content=reasoning, model_extra={})
        resp = SimpleNamespace(choices=[SimpleNamespace(message=msg, finish_reason=finish_reason)])
        c = ClimateGPTClient(api_key="test")
        c.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **kw: resp)))
        return c

    def test_complete_content_is_used(self):
        text = "Sea level rise is driven by thermal expansion and melting land ice."
        reasoning = "The user asks about sea level rise; I should explain thermal expansion and ice melt in detail."
        self.assertEqual(self._client(text, reasoning, "stop").get_scientific_answer("q"), (text, False))

    def test_half_sentence_cut_uses_longer_reasoning(self):
        cut = "The statement is an oversimplification. While wind"
        reasoning = "Wind power emits no greenhouse gases in operation, but manufacturing, transport and disposal have impacts."
        self.assertEqual(self._client(cut, reasoning).get_scientific_answer("q"), (reasoning, False))

    def test_truncated_content_falls_back_to_reasoning(self):
        reasoning = "Wind turbines emit no greenhouse gases in operation, but their lifecycle does."
        self.assertEqual(self._client("The", reasoning).get_scientific_answer("q"), (reasoning, False))

    def test_both_too_short_triggers_backup(self):
        self.assertEqual(self._client("The", "").get_scientific_answer("q"), (None, True))


class EndpointTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.partner = User.objects.create_user("partner", password="x-pass-123")
        self.admin = User.objects.create_superuser("admin", "a@example.com", "x-pass-123")
        self.partner_token = Token.objects.create(user=self.partner).key
        self.admin_token = Token.objects.create(user=self.admin).key
        patcher = patch("misclassification.views.get_clients", return_value=(FakeLLM("1"), FakeClimateGPT()))
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, token, data, **extra):
        self.client.credentials(HTTP_AUTHORIZATION="Token " + token)
        return self.client.post(URL, data, format="json", **extra)

    def test_requires_token(self):
        self.assertEqual(self.client.post(URL, {"text": "x" * 20}).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_public_response_and_log(self):
        r = self.post(self.partner_token, {"text": "Climate change is a hoax made up."})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(set(r.data), {"llm_response", "misinformation", "references", "source"})
        self.assertEqual(MisclassificationLog.objects.count(), 1)

    def test_eval_mode_not_logged_and_has_diagnostics(self):
        r = self.post(self.admin_token, {"text": "Climate change is a hoax made up.", "eval_options": {"force_backup": True}}, HTTP_X_CLIMAVAR_EVAL="true")
        self.assertEqual(r.data["source"], "backup")
        self.assertIn("diagnostics", r.data)
        self.assertEqual(MisclassificationLog.objects.count(), 0)

    def test_eval_header_ignored_for_non_admin(self):
        r = self.post(self.partner_token, {"text": "Climate change is a hoax made up.", "eval_options": {"force_backup": True}}, HTTP_X_CLIMAVAR_EVAL="true")
        self.assertEqual(r.data["source"], "climategpt")
        self.assertNotIn("diagnostics", r.data)
        self.assertEqual(MisclassificationLog.objects.count(), 1)

    def test_length_error(self):
        r = self.post(self.partner_token, {"text": "Climate"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("Input", r.data["message"])
