import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sortBatchRows,
  rangeSelection,
  csvText,
  estimateSheetCount,
  fieldInspection,
  scopedPreferenceKey,
  changedFields,
} from "./certificate-preview-tools.js";
test("numeric roll sorting is stable and keeps missing rolls last", () => {
  const rows = [
    { id: "a", student: { Stud_Name: "Z", RollNo: 10 } },
    { id: "b", student: { Stud_Name: "B", RollNo: 2 } },
    { id: "c", student: { Stud_Name: "A" } },
  ];
  assert.deepEqual(
    sortBatchRows(rows, "roll").map((r) => r.id),
    ["b", "a", "c"],
  );
  assert.equal(rows[0].id, "a");
});
test("range selection adds and removes inclusive ranges", () => {
  assert.deepEqual(rangeSelection(["a", "b", "c", "d"], [], "b", "d", true), [
    "b",
    "c",
    "d",
  ]);
  assert.deepEqual(
    rangeSelection(["a", "b", "c"], ["a", "b", "c"], "b", "c", false),
    ["a"],
  );
});
test("CSV quotes values and neutralizes spreadsheet formulas", () => {
  const result = csvText(["Name"], [["=1+1"], ['a,"b']]);
  assert.ok(result.startsWith("\ufeff"));
  assert.ok(result.includes('"\'=1+1"'));
  assert.ok(result.includes('"a,""b"'));
});
test("sheet counts include pages and respect shared A4 layout", () => {
  const doc = { width: 1123, height: 794, pages: [{}, {}] };
  assert.equal(estimateSheetCount([doc, doc, doc], { layout: "two-up" }), 3);
  assert.equal(estimateSheetCount([doc, doc], { layout: "full" }), 4);
});
test("preferences isolate users and school tenants", () => {
  assert.notEqual(
    scopedPreferenceKey({ username: "a" }, { id: 1 }, "x"),
    scopedPreferenceKey({ username: "b" }, { id: 1 }, "x"),
  );
  assert.notEqual(
    scopedPreferenceKey({ username: "a" }, { id: 1 }, "x"),
    scopedPreferenceKey({ username: "a" }, { id: 2 }, "x"),
  );
  assert.equal(scopedPreferenceKey({}, {}, "x"), null);
});
test("field provenance and comparisons preserve saved values", () => {
  const doc = {
    pages: [{ objects: [{ text: "{{name}} {{admission_no}}" }] }],
    fieldRules: {},
  };
  const inspected = fieldInspection(
    doc,
    { name: "Saved", admission_no: "001" },
    { Stud_Name: "Live" },
    true,
  );
  assert.equal(inspected[0].raw, "Saved");
  assert.match(inspected[0].source, /Immutable/);
  assert.equal(changedFields({ name: "A" }, { name: "B" }, ["name"]).length, 1);
});
