# Sample data removal browser verification

Tested on 2026-11-07 in the explicitly isolated `qa_sample_3a378751b739` school. No production school data was used. Non-sample sentinel fixtures represent real records for preservation checks.

## Issues fixed

The original removal stopped after the samples were used: new health notes, circulation history and module metadata were outside the original import manifest. Cleanup now follows exact owned identities, declared foreign keys, legacy relationships and typed audit references. It includes later sample-only activity and edited sample records, while blocking mixed references and untracked independent master records.

Numeric IDs reused for a real class are distinguished from the old sample class. Cleanup never authorizes deletion by matching the word SAMPLE or a name prefix. The fixture includes a preserved real title containing that word.

Removal archives the current state of the complete selected group for recovery. Restore supports composite keys and binary attachment data; repeat removal is harmless. Removed-state UI counters describe recovery archives separately from live records. Browser caches and local student indexes are invalidated after cleanup.

## Browser execution

1. Attempted removal after sample health, Library and marks workflows; reproduced the original blocking behavior.
2. Added 605 independent non-sample business records across all 14 modules, plus a reused-key real class/section and composite-key non-sample metadata.
3. Deliberately linked a non-sample student to a sample class. Browser removal was blocked. Database verification confirmed all 608 sentinel records and 628 existing record keys were retained.
4. Resolved only that synthetic conflict. The review showed 628 selected records, including 24 related activity records. One original sample master had already been deleted and its key reused by a real class, so it was correctly excluded.
5. Removed samples through Settings. Verified all selected live keys were absent, while all 608 sentinel records were unchanged byte-for-byte.
6. Restored through Settings. Verified all 628 current snapshots and all sentinel records, including composite keys and the reused real class.
7. Removed the restored batch again. Verified the same clean outcome and repeat-removal no-op behavior.
8. Checked every module in the browser. Preserved records remained visible; no removed batch identifiers appeared. Main Students search returned no match for the removed student and opened the preserved student successfully.

## Results

- 20 browser checks passed across all 14 signup modules, with separate event and visitor checks.
- 18 module feeds contain no removed batch identifiers.
- 628 selected record keys are absent across 42 sample-related tables.
- A scan of text and JSON columns across 352 operational tables found no batch-marker leftovers.
- All 608 non-sample sentinel records are unchanged byte-for-byte; the pre-existing non-sample student and built-in certificate templates remain.
- Recovery snapshots remain only in the internal ledger for the explicit Restore action. They are excluded from live module pages and reports.

Evidence is under `artifacts/sample-removal-qa`: `blocked.json`, `restored.json`, `results.json`, `api-results.json`, and `browser/checks.json`. The completed browser screenshot is `browser/removed.jpg`.

`scripts/qa-sample-removal.py` prepares and verifies only this guarded QA tenant. The standalone `scripts/qa-optional-sample-data.py` also checks import, edited samples, new dependent activity, mixed-reference protection, binary attachment recovery and idempotency on a new isolated database.
