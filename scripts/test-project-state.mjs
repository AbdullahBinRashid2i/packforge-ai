// node scripts/test-project-state.mjs
// Save -> reopen round trip for the editor picks kept in projects.canvas_json.editor
import assert from "node:assert/strict";
import { buildEditorState, readEditorState } from "../lib/projectState.js";
import { BOX_SHAPES } from "../lib/boxShapes.js";

const roundTrip = (state) => readEditorState(JSON.parse(JSON.stringify({ editor: buildEditorState(state) })));

// Built-in box (not the default one) + prompt and style picks come back
const builtIn = BOX_SHAPES[BOX_SHAPES.length - 1];
const back = roundTrip({
  selectedShape: builtIn, baseShape: builtIn, sizeDims: { length: 80, width: 40, height: 120 },
  aiPrompt: "Mango juice, tropical", aiStyle: "Vintage", aiColorChoice: "sunset",
  useMagicPrompt: false, enhancedPrompt: "A tropical mango box", userLighting: "Golden Hour",
});
assert.equal(back.shape, builtIn, "built-in box is looked up by id");
assert.equal(back.baseShape, builtIn);
assert.deepEqual(back.sizeDims, { length: 80, width: 40, height: 120 });
assert.equal(back.prompt, "Mango juice, tropical");
assert.equal(back.style, "Vintage");
assert.equal(back.colorChoice, "sunset");
assert.equal(back.useMagicPrompt, false);
assert.equal(back.enhancedPrompt, "A tropical mango box");
assert.equal(back.lighting, "Golden Hour");

// Custom size box keeps its own die-cut SVG and size
const base = BOX_SHAPES.find((s) => s.boxType) || BOX_SHAPES[0];
const custom = { id: "custom-x-50x50x90", name: "Custom 50x50x90", boxType: base.boxType, svgText: "<svg/>", defaultSize: { length: 50, width: 50, height: 90 } };
const c = roundTrip({ selectedShape: custom, baseShape: base, sizeDims: custom.defaultSize, dielineId: "d1", flatDimensions: { width: 300, height: 200 } });
assert.equal(c.shape.svgText, "<svg/>");
assert.equal(c.shape.id, custom.id);
assert.equal(c.baseShape, base);
assert.equal(c.dielineId, "d1");
assert.deepEqual(c.flatDimensions, { width: 300, height: 200 });

// Older saves: no editor block, box comes from projectJson.selectedShape
const old = readEditorState({ projectJson: { selectedShape: { id: builtIn.id } } });
assert.equal(old.shape, builtIn);
assert.equal(old.prompt, "");
assert.equal(readEditorState({ fabric: {} }), null, "nothing to restore");

console.log("project state round trip: ok");
