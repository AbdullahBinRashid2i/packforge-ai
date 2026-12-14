// What the editor needs, besides the canvas, to reopen a saved project exactly
// as it was: the box (built-in or custom size), and the prompt and style picks.
// Saved in projects.canvas_json.editor.

import { BOX_SHAPES, getBoxShapeById } from "./boxShapes.js";

// Built-in shapes are saved by id only; custom die-cuts keep their own SVG.
function packShape(shape) {
  if (!shape) return null;
  if (getBoxShapeById(shape.id)) return { id: shape.id };
  if (!shape.svgText) return null;
  const { id, name, boxType, svgText, defaultSize } = shape;
  return { id, name, boxType, svgText, defaultSize };
}

export function buildEditorState(s) {
  return {
    version: 1,
    shape: packShape(s.selectedShape),
    baseShapeId: s.baseShape?.id || null,
    sizeDims: s.sizeDims || null,
    dielineId: s.dielineId || null,
    flatDimensions: s.flatDimensions || null,
    prompt: s.aiPrompt || "",
    style: s.aiStyle || null,
    colorChoice: s.aiColorChoice || null,
    useMagicPrompt: s.useMagicPrompt !== false,
    enhancedPrompt: s.enhancedPrompt || "",
    lighting: s.userLighting || null,
  };
}

// Returns the state to restore, or null for very old saves with nothing to go on.
// Older saves have no `editor` block, but their projectJson kept the shape.
export function readEditorState(canvasJson) {
  if (!canvasJson) return null;
  const saved = canvasJson.editor || {};
  const rawShape = saved.shape || canvasJson.projectJson?.selectedShape || null;
  const shape = getBoxShapeById(rawShape?.id) || (rawShape?.svgText ? rawShape : null);
  if (!shape && !canvasJson.editor) return null;

  const baseShape =
    getBoxShapeById(saved.baseShapeId) ||
    (shape && BOX_SHAPES.find((b) => b.boxType && b.boxType === shape.boxType)) ||
    null;
  return {
    shape,
    baseShape,
    sizeDims: saved.sizeDims || shape?.defaultSize || baseShape?.defaultSize || null,
    dielineId: saved.dielineId || null,
    flatDimensions: saved.flatDimensions || canvasJson.flatDimensions || null,
    prompt: saved.prompt || "",
    style: saved.style || null,
    colorChoice: saved.colorChoice || null,
    useMagicPrompt: saved.useMagicPrompt !== false,
    enhancedPrompt: saved.enhancedPrompt || "",
    lighting: saved.lighting || null,
  };
}
