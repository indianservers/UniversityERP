# COE AI-assisted evaluation

AI assistance is an optional suggestion layer on top of the existing COE scanning, manual evaluation, moderation and marks-publication workflow.

## Safety contract

- The existing human evaluation remains the source of final marks.
- AI responses are stored in `coe_ai_evaluations` and cannot publish results.
- A request is allowed only for a verified, active answer script.
- Student identifiers are masked before provider submission where they match the supported identifier patterns.
- If `OPENAI_API_KEY` is absent, requests remain queued and no external call is made.
- Provider failures are stored as `error`; the original evaluation and marks are unchanged.
- Prompt and rubric versions, model, input hash, response, confidence and audit events are retained.

## Configuration

Set these only in the protected backend environment file, never in frontend code:

```text
OPENAI_API_KEY=...
OPENAI_EVALUATION_MODEL=gpt-4o-mini
OPENAI_EVALUATION_DAILY_REQUEST_LIMIT=0
OPENAI_EVALUATION_MAX_COMPLETION_TOKENS=1200
```

`OPENAI_EVALUATION_DAILY_REQUEST_LIMIT=0` disables the daily request cap. A positive value causes queued requests to fail closed once the daily total is reached. Completion output is bounded to 128–8000 tokens, with a safe default of 1200. Usage is retained in the existing `coe_ai_evaluations.usage_json` field.

The backend prefers the operating-system `pdftotext` executable on the service `PATH`. For image-only PDFs it falls back to `pdftoppm` plus `tesseract` when both are installed. Optional settings are `ERP_OCR_DPI` (default `200`) and `ERP_OCR_LANG` (default `eng`). If extraction/OCR is unavailable or produces no readable text, AI requests fail closed with an actionable error; they do not send an empty answer or guess marks.

Answer-sheet uploads use AES-GCM when `ERP_COE_DOCUMENT_KEY` is configured. The plaintext digest remains available for duplicate detection and integrity checks, while the database blob is encrypted and decrypted only inside the authenticated COE file path. Existing unencrypted rows remain readable for migration compatibility; configure the key before production uploads.

AI requests use the configurable provider boundary in `coe_ai_provider.py`. `openai` uses the OpenAI API; `openai_compatible` (or `compatible`) uses `COE_AI_PROVIDER_ENDPOINT` with the same response contract and deployment-managed `OPENAI_API_KEY`. Provider names are validated, unknown providers fail closed, and all providers still return suggestions for human review only.

The evaluator frontend reads the optional deployment global `window.ERP_COE_AI_PROVIDER`; when absent it submits `openai`. This reuses the existing runtime configuration mechanism and does not create a second settings store.

Key rotation is available to the Controller through the bounded COE encryption-rotation endpoint. Configure the previous key as `ERP_COE_DOCUMENT_OLD_KEY`, preview the affected script IDs, apply rotation in batches, verify the result, and remove the old key. Never submit either key through the API or commit it to source control.

The key must be restricted to the backend service account. Review institutional privacy, retention and data-processing requirements before enabling it for real answer scripts.

## Workflow

1. A verified script is opened in the existing COE evaluator workspace.
2. The evaluator requests AI assistance.
3. The request is recorded in `coe_ai_evaluations`.
4. The provider returns question-wise suggestions, confidence and flags.
5. The evaluator compares the suggestion with the PDF and rubric.
6. The evaluator enters or adjusts marks through the existing score sheet.
7. Existing moderation and marks approval publish the final result.

The provider boundary is `backend/coe_ai_provider.py`; the API and table lifecycle remain in `backend/COEEvaluationRouter.py` so the feature reuses existing COE authorization, workspace transactions and audit history.
