import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeText,
  validateDocument,
  encodeDocument,
  decodeDocument,
  getIssueReadiness,
} from "./certificate-domain.js";
const doc = {
  schema: "certificate-studio",
  version: 1,
  width: 1123,
  height: 794,
  pages: [{ objects: [{ type: "Textbox", text: "{{name}} {{father_name}}" }] }],
};
test("roundtrip preserves Unicode, pages and structured properties", () => {
  const unicode = structuredClone(doc);
  unicode.pages[0].objects[0].text = "विद्यार्थी {{name}}";
  assert.deepEqual(decodeDocument(encodeDocument(unicode, "<svg/>")), unicode);
});
test("student values remain literal text rather than expressions", () =>
  assert.equal(
    mergeText("{{name}}", { name: "<script>alert(1)</script>" }),
    "<script>alert(1)</script>",
  ));
test("missing data, unknown fields and nested groups are detected", () => {
  assert.deepEqual(validateDocument(doc, { name: "Student" }), [
    "Missing Father name",
  ]);
  assert.deepEqual(
    validateDocument(
      { pages: [{ objects: [{ objects: [{ text: "{{unknown}}" }] }] }] },
      {},
    ),
    ["Unknown placeholder: unknown"],
  );
});
test("hidden text is excluded from required fields", () =>
  assert.deepEqual(
    validateDocument(
      { pages: [{ objects: [{ visible: false, text: "{{name}}" }] }] },
      {},
    ),
    [],
  ));
test("legacy HTML and corrupt documents are not parsed as designs", () => {
  assert.equal(decodeDocument("<p>legacy</p>"), null);
  assert.equal(decodeDocument("<!--CERTIFICATE_STUDIO_V1:AAAA-->"), null);
});

test("generation is gated by actual selected, ready and skip counts", () => {
  const valid = { loaded: 3, selected: 3, ready: 2 };
  assert.equal(getIssueReadiness({ loaded: 0 }).code, "empty");
  assert.equal(
    getIssueReadiness({ loaded: 3, selected: 0 }).code,
    "unselected",
  );
  assert.equal(getIssueReadiness({ ...valid, ready: 0 }).code, "incomplete");
  assert.equal(
    getIssueReadiness({ ...valid, skipIncomplete: false }).enabled,
    false,
  );
  assert.equal(
    getIssueReadiness({ ...valid, skipIncomplete: false }).code,
    "blocked",
  );
  assert.equal(getIssueReadiness(valid).enabled, true);
  assert.match(
    getIssueReadiness(valid).message,
    /1 incomplete selected record will be skipped/,
  );
  assert.equal(getIssueReadiness({ ...valid, loading: true }).enabled, false);
  assert.equal(getIssueReadiness({ ...valid, issuing: true }).code, "issuing");
  assert.equal(
    getIssueReadiness({ ...valid, canIssue: false }).code,
    "permission",
  );
});
