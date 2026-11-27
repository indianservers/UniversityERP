import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterBatchRows,
  batchPage,
} from "./certificate-bulk-review-domain.js";
const rows = [
  { search: "Aarav A001 X A", selected: true, errors: [] },
  { search: "Ananya A002 X B", selected: false, errors: ["Missing course"] },
  { search: "Rohan A003 X A", selected: true, errors: [] },
];
test("batch search, selected scope and review status compose without changing selections", () => {
  assert.equal(
    filterBatchRows(rows, { query: "a002", status: "review" }).length,
    1,
  );
  assert.equal(
    filterBatchRows(rows, { scope: "selected", status: "ready" }).length,
    2,
  );
  assert.equal(
    filterBatchRows(rows, { scope: "selected", status: "review" }).length,
    0,
  );
  assert.equal(rows[1].selected, false);
});
test("batch paging is bounded and retains the final partial page", () => {
  const data = Array.from({ length: 29 }, (_, i) => i);
  assert.deepEqual(batchPage(data, 2).rows, [24, 25, 26, 27, 28]);
  assert.equal(batchPage(data, 99).page, 2);
  assert.equal(batchPage(data, -1).page, 0);
  assert.equal(batchPage([], 0).total, 0);
});
