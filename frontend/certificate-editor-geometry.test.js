import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fitOrientation,
  alignBoxes,
  distributionOffsets,
  nearestSnap,
  clampCrop,
  movedPageIndex,
} from "./certificate-editor-geometry.js";
const doc = {
  width: 1123,
  height: 794,
  pages: [
    {
      objects: [
        {
          left: 100,
          top: 200,
          scaleX: 1,
          scaleY: 1,
          width: 400,
          height: 200,
          text: "Editable text",
        },
      ],
    },
  ],
};
test("portrait fitting preserves editable objects and repeated orientation changes do not shrink the design", () => {
  const vertical = fitOrientation(doc, "portrait");
  assert.equal(vertical.width, 794);
  assert.equal(vertical.height, 1123);
  assert.equal(vertical.pages[0].objects[0].text, "Editable text");
  const horizontal = fitOrientation(vertical, "landscape");
  assert(Math.abs(horizontal.pages[0].objects[0].left - 100) < 1e-8);
  assert(Math.abs(horizontal.pages[0].objects[0].scaleX - 1) < 1e-8);
  assert.deepEqual(doc.pages[0].objects[0].left, 100);
});
test("all pages resize and keep-size is an explicit alternative", () => {
  const input = { ...doc, pages: [...doc.pages, ...doc.pages] };
  assert.equal(fitOrientation(input, "portrait").pages.length, 2);
  assert.equal(
    fitOrientation(doc, "portrait", false).pages[0].objects[0].scaleX,
    1,
  );
});
test("align edges and centers against a page or selection", () => {
  const boxes = [
    { left: 10, top: 20, width: 100, height: 40 },
    { left: 50, top: 90, width: 20, height: 80 },
  ];
  assert.deepEqual(
    alignBoxes(boxes, "left").map((x) => x.x),
    [0, -40],
  );
  assert.deepEqual(
    alignBoxes(boxes, "bottom").map((x) => x.y),
    [110, 0],
  );
  assert.equal(
    alignBoxes(boxes, "center-x", {
      left: 0,
      top: 0,
      width: 200,
      height: 200,
    })[0].x,
    40,
  );
});
test("horizontal and vertical distribution uses equal gaps while keeping the end objects", () => {
  const boxes = [
    { left: 0, top: 0, width: 20, height: 20 },
    { left: 37, top: 37, width: 20, height: 20 },
    { left: 100, top: 100, width: 20, height: 20 },
  ];
  assert.deepEqual(distributionOffsets(boxes, "x"), [0, 13, 0]);
  assert.deepEqual(distributionOffsets(boxes, "y"), [0, 13, 0]);
});
test("snap chooses nearby object edges and centers, without moving far-away objects", () => {
  const target = { left: 200, top: 200, width: 100, height: 100 };
  const snap = nearestSnap(
    { left: 197, top: 198, width: 50, height: 50 },
    [target],
    6,
  );
  assert.equal(snap.x, 3);
  assert.equal(snap.y, 2);
  assert.equal(snap.guideX, 200);
  assert.equal(
    nearestSnap({ left: 3, top: 3, width: 10, height: 10 }, [target], 6).guideX,
    null,
  );
});
test("crop bounds and aspect ratio cannot exceed the original image", () => {
  assert.deepEqual(
    clampCrop({ x: -5, y: 0, width: 500, height: 20 }, 100, 80),
    { x: 0, y: 0, width: 100, height: 20 },
  );
  const r = clampCrop({ x: 20, y: 20, width: 80, height: 80 }, 100, 80, 1);
  assert.equal(r.width, r.height);
  assert(r.x + r.width <= 100 && r.y + r.height <= 80);
});
test("reordering pages follows the currently selected page", () => {
  assert.equal(movedPageIndex(1, 1, 3), 3);
  assert.equal(movedPageIndex(2, 0, 3), 1);
  assert.equal(movedPageIndex(2, 3, 0), 3);
});

test("object guides take priority over the grid within snap tolerance", () => {
  const snap = nearestSnap(
    { left: 197, top: 198, width: 50, height: 50 },
    [{ left: 200, top: 200, width: 100, height: 100 }],
    6,
    99,
  );
  assert.equal(snap.x, 3);
  assert.equal(snap.guideX, 200);
});
