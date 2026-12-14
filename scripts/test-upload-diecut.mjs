// node scripts/test-upload-diecut.mjs
// Save path of uploaded die-cuts (lib/uploadedDieCuts.js), no browser, no AI.
import assert from "node:assert/strict";
import {
  deleteUploadedDieCut,
  loadUploadedDieCuts,
  normalizeAnalysis,
  saveUploadedDieCut,
  toUploadedShape,
} from "../lib/uploadedDieCuts.js";

// A localStorage stand-in that can run out of room
function fakeStorage(maxChars = Infinity) {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (v.length > maxChars) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
  };
}

// The AI answer is checked: unknown style, silly sizes, bad boxes are fixed or dropped
const a = normalizeAnalysis({
  boxType: "rm -rf",
  hasDesign: true,
  size: { length: 9999, width: 5, height: "abc" },
  panels: { front: [100, 200, 600, 500], back: [1, 2, 3], left: [500, 0, 100, 50] },
  name: "<b>Tea</b> box",
});
assert.equal(a.boxType, "reverse-tuck");
assert.deepEqual(a.size, { length: 250, width: 20, height: 120 });
assert.deepEqual(a.panels, { front: [100, 200, 600, 500] });
assert.equal(a.name, "bTea/b box");
assert.equal(normalizeAnalysis(null, true).hasDesign, true);

// Save, load back, shape keeps its size and gets a clean die-cut
const store = fakeStorage();
const art = "data:image/jpeg;base64,AAAA";
const r = saveUploadedDieCut({ name: "Tea box", boxType: "seal-end", size: { length: 120, width: 40, height: 180 }, artUrl: art }, store);
assert.ok(r.ok);
const list = loadUploadedDieCuts(store);
assert.equal(list.length, 1);
assert.deepEqual(list[0].size, { length: 120, width: 40, height: 180 });
const shape = toUploadedShape(list[0]);
assert.ok(shape.svgText.startsWith("<svg") || shape.svgText.includes("<svg"));
assert.equal(shape.artUrl, art);
assert.equal(shape.uploaded, true);

// A plain upload (no design) saves without a picture; non-image art is refused
saveUploadedDieCut({ name: "Plain", boxType: "hang-tab", size: { length: 80, width: 30, height: 110 }, artUrl: "javascript:x" }, store);
assert.equal(loadUploadedDieCuts(store)[0].artUrl, null);
assert.equal(loadUploadedDieCuts(store).length, 2);

// Unknown style is refused
assert.equal(saveUploadedDieCut({ name: "x", boxType: "nope", size: {} }, store).ok, false);

// Storage full: the oldest uploads are dropped so the new one still saves
const small = fakeStorage(600);
for (let i = 0; i < 4; i++) {
  const res = saveUploadedDieCut({ id: `u${i}`, name: `Box ${i}`, boxType: "reverse-tuck", size: { length: 70, width: 40, height: 120 }, artUrl: `data:image/jpeg;base64,${"A".repeat(150)}` }, small);
  assert.ok(res.ok, `save ${i}`);
}
const kept = loadUploadedDieCuts(small);
assert.equal(kept[0].id, "u3");
assert.ok(kept.length < 4);

// Delete
assert.equal(deleteUploadedDieCut("u3", small).some((e) => e.id === "u3"), false);
console.log("upload die-cut tests passed");
