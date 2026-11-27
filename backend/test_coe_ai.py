import os
import json
import unittest
from unittest.mock import Mock, patch, mock_open

from coe_ai_provider import mask_student_identifiers, evaluate_with_openai, evaluate_with_provider, extract_pdf_text, max_completion_tokens
from COEEvaluationRouter import ai_daily_request_limit, ai_review_routing
from COEScansRouter import encrypt_document, decrypt_document, _encrypt_with_key, _decrypt_with_key


class COEAIProviderTests(unittest.TestCase):
    def test_masks_common_student_identifiers_before_provider_use(self):
        value = mask_student_identifiers("Student STU20260017 has identifier 987654321012")
        self.assertNotIn("STU20260017", value)
        self.assertNotIn("987654321012", value)
        self.assertEqual(value.count("[STUDENT_ID]"), 2)

    def test_provider_fails_closed_without_api_key(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}, clear=False):
            with self.assertRaisesRegex(RuntimeError, "OPENAI_API_KEY"):
                evaluate_with_openai(extracted_text="answer", paper_setup={})

    def test_answer_sheet_encryption_round_trips_with_deployment_key(self):
        import base64
        with patch.dict(os.environ, {"ERP_COE_DOCUMENT_KEY": base64.urlsafe_b64encode(b"k" * 32).decode()}, clear=False):
            encrypted, was_encrypted = encrypt_document(b"private answer sheet")
            self.assertTrue(was_encrypted)
            self.assertNotEqual(encrypted, b"private answer sheet")
            self.assertEqual(decrypt_document(encrypted, True), b"private answer sheet")

    def test_answer_sheet_key_rotation_reencrypts_without_changing_plaintext(self):
        old_key = b"o" * 32
        new_key = b"n" * 32
        original = b"immutable answer-sheet bytes"
        old_ciphertext = _encrypt_with_key(original, old_key)
        rotated_ciphertext = _encrypt_with_key(_decrypt_with_key(old_ciphertext, old_key), new_key)
        self.assertNotEqual(old_ciphertext, rotated_ciphertext)
        self.assertEqual(_decrypt_with_key(rotated_ciphertext, new_key), original)
        with self.assertRaises(Exception):
            _decrypt_with_key(rotated_ciphertext, old_key)

    def test_ai_low_confidence_and_missing_confidence_require_manual_review(self):
        with patch.dict(os.environ, {"OPENAI_EVALUATION_CONFIDENCE_THRESHOLD": "0.80"}, clear=False):
            self.assertEqual(ai_review_routing(0.79), ("manual_review", 0.8, True))
            self.assertEqual(ai_review_routing(None), ("manual_review", 0.8, True))
            self.assertEqual(ai_review_routing(0.80), ("awaiting_human", 0.8, False))

    def test_ai_daily_request_limit_is_bounded_and_fail_safe(self):
        with patch.dict(os.environ, {"OPENAI_EVALUATION_DAILY_REQUEST_LIMIT": "25"}, clear=False):
            self.assertEqual(ai_daily_request_limit(), 25)
        with patch.dict(os.environ, {"OPENAI_EVALUATION_DAILY_REQUEST_LIMIT": "not-a-number"}, clear=False):
            self.assertEqual(ai_daily_request_limit(), 0)

    def test_ai_completion_budget_has_safe_default(self):
        with patch.dict(os.environ, {"OPENAI_EVALUATION_MAX_COMPLETION_TOKENS": "invalid"}, clear=False):
            self.assertEqual(max_completion_tokens(), 1200)

    @patch("coe_ai_provider.os.listdir", return_value=["page-1.png"])
    @patch("coe_ai_provider.subprocess.run")
    @patch("coe_ai_provider.shutil.which")
    def test_image_only_pdf_uses_local_ocr_fallback(self, which, run, _listdir):
        which.side_effect = lambda name: {"pdftotext": None, "pdftoppm": "pdftoppm", "tesseract": "tesseract"}.get(name)
        render = Mock(returncode=0)
        ocr = Mock(returncode=0, stdout=b"Question 1\nanswer text")
        run.side_effect = [render, ocr]
        with patch("coe_ai_provider.tempfile.TemporaryDirectory") as temp:
            temp.return_value.__enter__.return_value = "C:/ocr"
            with patch("builtins.open", mock_open()):
                self.assertIn("answer text", extract_pdf_text(b"%PDF-scanned"))

    @patch("coe_ai_provider.urllib.request.urlopen")
    def test_openai_provider_sends_masked_json_and_returns_suggestions(self, urlopen):
        response = Mock()
        response.read.return_value = json.dumps({
            "choices": [{"message": {"content": '{"scores":{"1":4},"confidence":0.91}'}}]
        }).encode()
        urlopen.return_value.__enter__.return_value = response
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False):
            result = evaluate_with_openai(
                extracted_text="STU20260017 answer: photosynthesis",
                paper_setup={"questions": [{"label": "1", "maximum": 5}]},
            )
        self.assertEqual(result["scores"], {"1": 4})
        request = urlopen.call_args.args[0]
        body = json.loads(request.data)
        self.assertNotIn("STU20260017", body["messages"][0]["content"])
        self.assertEqual(request.headers["Authorization"], "Bearer test-key")

    @patch("coe_ai_provider.urllib.request.urlopen")
    def test_openai_compatible_provider_uses_configured_endpoint(self, urlopen):
        response = Mock()
        response.read.return_value = json.dumps({"choices": [{"message": {"content": '{"scores":{"1":3},"confidence":0.8}'}}]}).encode()
        urlopen.return_value.__enter__.return_value = response
        with patch.dict(os.environ, {"OPENAI_API_KEY": "compatible-key", "COE_AI_PROVIDER_ENDPOINT": "https://ai.example/v1"}, clear=False):
            result = evaluate_with_provider(provider="openai_compatible", extracted_text="answer", paper_setup={})
        self.assertEqual(result["scores"], {"1": 3})
        self.assertEqual(urlopen.call_args.args[0].full_url, "https://ai.example/v1/chat/completions")

    def test_unknown_provider_fails_closed(self):
        with self.assertRaisesRegex(RuntimeError, "Unsupported COE AI provider"):
            evaluate_with_provider(provider="unknown", extracted_text="answer", paper_setup={})


if __name__ == "__main__":
    unittest.main()
