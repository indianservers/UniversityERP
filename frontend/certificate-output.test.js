import { test } from "node:test";
import assert from "node:assert/strict";
import { planSheets } from "./certificate-output.js";
const frame = (w = 1123, h = 794) => ({
  width: w,
  height: h,
  image: "test",
  label: "test",
});
function fits(sheets, margin) {
  for (const sheet of sheets)
    for (const item of sheet.items) {
      assert(item.x >= margin - 1e-8);
      assert(item.y >= margin - 1e-8);
      assert(item.x + item.width <= sheet.width - margin + 1e-8);
      assert(item.y + item.height <= sheet.height - margin + 1e-8);
      assert(
        Math.abs(
          item.width / item.height - item.frame.width / item.frame.height,
        ) < 1e-8,
      );
    }
}
test("full A4 uses each certificate orientation and safe margins", () => {
  const sheets = planSheets([frame(), frame(794, 1123)], {
    layout: "full",
    margin: 5,
  });
  assert.deepEqual(
    sheets.map((s) => s.orientation),
    ["landscape", "portrait"],
  );
  fits(sheets, 5);
});
test("half A4 fits whole designs in the top or left half", () => {
  for (const source of [frame(), frame(794, 1123)]) {
    const sheets = planSheets([source], { layout: "half", margin: 5 });
    fits(sheets, 5);
    const s = sheets[0],
      item = s.items[0];
    assert(
      s.orientation === "portrait"
        ? item.y + item.height < 148.5
        : item.x + item.width < 148.5,
    );
  }
});
test("two-up packs an odd batch into two A4 pages without crossing the fold", () => {
  const sheets = planSheets([frame(), frame(), frame()], {
    layout: "two-up",
    margin: 3,
  });
  assert.deepEqual(
    sheets.map((s) => s.items.length),
    [2, 1],
  );
  fits(sheets, 3);
  assert(sheets[0].items[0].y + sheets[0].items[0].height <= 148.5);
  assert(sheets[0].items[1].y >= 148.5);
});
test("original and duplicate repeat each certificate on its own A4 sheet", () => {
  const sheets = planSheets([frame(), frame()], {
    layout: "duplicate",
    margin: 10,
  });
  assert.equal(sheets.length, 2);
  fits(sheets, 10);
  for (const s of sheets) {
    assert.equal(s.items[0].frame, s.items[1].frame);
    assert.deepEqual(
      s.items.map((i) => i.copyLabel),
      ["Original", "Duplicate"],
    );
  }
});
test("landscape two-up has safe side by side slots", () => {
  const sheets = planSheets([frame(794, 1123), frame(794, 1123)], {
    layout: "two-up",
    orientation: "landscape",
    margin: 10,
  });
  fits(sheets, 10);
  assert(
    sheets[0].items[0].x + sheets[0].items[0].width < sheets[0].items[1].x,
  );
});
test("all layouts preserve aspect ratio for every safe margin", () => {
  for (const layout of ["full", "half", "two-up", "duplicate"])
    for (const orientation of ["auto", "portrait", "landscape"])
      for (const margin of [0, 3, 5, 10, 20])
        fits(
          planSheets([frame(), frame(794, 1123), frame()], {
            layout,
            orientation,
            margin,
          }),
          margin,
        );
});
test("invalid dimensions and margins fail rather than silently clipping", () => {
  assert.throws(() => planSheets([frame(0, 100)]));
  assert.throws(() => planSheets([frame()], { margin: "invalid" }));
});
