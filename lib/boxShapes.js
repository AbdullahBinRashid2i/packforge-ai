// Box shapes the user can pick on /create and in the editor.
// Both pages read this one list, so they always load the same die-cut.
// (Sleeve Box and Flat Pouch demo shapes were removed: they were rough
// placeholder drawings, not printable die-cuts.)
export const BOX_SHAPES = [
  {
    id: "tuck-top-box",
    name: "Tuck-Top Box (real die-cut)",
    subtitle: "100 x 50 x 150 mm • Engineered flaps",
    svgUrl: "/templates/tuck-top-api.svg",
    flatDimensions: { width: 313, height: 250, unit: "mm" },
    defaultSize: { length: 100, width: 50, height: 150 },
  },
  // Printable die-cuts drawn by PackForge itself (lib/dielines). Work offline, no API credits.
  // boxType tells /api/diecut which shape to redraw when the user types a custom size.
  {
    id: "reverse-tuck",
    boxType: "reverse-tuck",
    name: "Reverse Tuck End Box",
    subtitle: "70 x 40 x 120 mm • Cosmetics, tea, medicine",
    svgUrl: "/templates/reverse-tuck.svg",
    flatDimensions: { width: 231, height: 224, unit: "mm" },
    defaultSize: { length: 70, width: 40, height: 120 },
  },
  {
    id: "tuck-glued-bottom",
    boxType: "tuck-glued-bottom",
    name: "Tuck Top, Glued Bottom",
    subtitle: "110 x 45 x 170 mm • Heavier food, sweets",
    svgUrl: "/templates/tuck-glued-bottom.svg",
    flatDimensions: { width: 323, height: 273, unit: "mm" },
    defaultSize: { length: 110, width: 45, height: 170 },
  },
  {
    id: "seal-end",
    boxType: "seal-end",
    name: "Cereal Box (glued ends)",
    subtitle: "130 x 45 x 190 mm • Cereal, biscuits, crackers",
    svgUrl: "/templates/seal-end.svg",
    flatDimensions: { width: 363, height: 278, unit: "mm" },
    defaultSize: { length: 130, width: 45, height: 190 },
  },
  {
    id: "hang-tab",
    boxType: "hang-tab",
    name: "Hanging Tuck Box",
    subtitle: "80 x 30 x 110 mm • Hangs on shop hooks",
    svgUrl: "/templates/hang-tab.svg",
    flatDimensions: { width: 230, height: 219, unit: "mm" },
    defaultSize: { length: 80, width: 30, height: 110 },
  },
];

export const DEFAULT_BOX_SHAPE = BOX_SHAPES[0];

// Find a built-in shape by its id (returns undefined for custom sizes).
export function getBoxShapeById(id) {
  return BOX_SHAPES.find((shape) => shape.id === id);
}
