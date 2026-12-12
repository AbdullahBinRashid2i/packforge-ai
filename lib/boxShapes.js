// Box shapes the user can pick on /create and in the editor.
// Both pages read this one list, so they always load the same die-cut.
// (Sleeve Box and Flat Pouch demo shapes were removed: they were rough
// placeholder drawings, not printable die-cuts.)
// group: which tab of the shape picker it is in (see SHAPE_GROUPS below).
export const BOX_SHAPES = [
  {
    id: "tuck-top-box",
    group: "box",
    name: "Tuck-Top Box (real die-cut)",
    subtitle: "100 x 50 x 150 mm • Engineered flaps",
    svgUrl: "/templates/tuck-top-api.svg",
    flatDimensions: { width: 313, height: 250, unit: "mm" },
    defaultSize: { length: 100, width: 50, height: 150 },
    // Size rules of the online die-cut service (it rejects anything outside them):
    // length at least 30 mm, width (depth) at least 25 mm, width not bigger than length.
    limits: { length: [30, 500], width: [25, 500], height: [30, 500] },
  },
  // Printable die-cuts drawn by PackForge itself (lib/dielines). Work offline, no API credits.
  // boxType tells /api/diecut which shape to redraw when the user types a custom size.
  {
    id: "reverse-tuck",
    group: "box",
    boxType: "reverse-tuck",
    name: "Reverse Tuck End Box",
    subtitle: "70 x 40 x 120 mm • Cosmetics, tea, medicine",
    svgUrl: "/templates/reverse-tuck.svg",
    flatDimensions: { width: 231, height: 224, unit: "mm" },
    defaultSize: { length: 70, width: 40, height: 120 },
  },
  {
    id: "tuck-glued-bottom",
    group: "box",
    boxType: "tuck-glued-bottom",
    name: "Tuck Top, Glued Bottom",
    subtitle: "110 x 45 x 170 mm • Heavier food, sweets",
    svgUrl: "/templates/tuck-glued-bottom.svg",
    flatDimensions: { width: 323, height: 273, unit: "mm" },
    defaultSize: { length: 110, width: 45, height: 170 },
  },
  {
    id: "seal-end",
    group: "box",
    boxType: "seal-end",
    name: "Cereal Box (glued ends)",
    subtitle: "130 x 45 x 190 mm • Cereal, biscuits, crackers",
    svgUrl: "/templates/seal-end.svg",
    flatDimensions: { width: 363, height: 278, unit: "mm" },
    defaultSize: { length: 130, width: 45, height: 190 },
  },
  {
    id: "hang-tab",
    group: "box",
    boxType: "hang-tab",
    name: "Hanging Tuck Box",
    subtitle: "80 x 30 x 110 mm • Hangs on shop hooks",
    svgUrl: "/templates/hang-tab.svg",
    flatDimensions: { width: 230, height: 219, unit: "mm" },
    defaultSize: { length: 80, width: 30, height: 110 },
  },
  // Horizontal (landscape) boxes: the front is wider than it is tall, like
  // biscuit packs, chocolate boxes and gift sweets lying on the shelf.
  // Same printable die-cuts as above, just a wide size.
  {
    id: "seal-end-wide",
    group: "box",
    boxType: "seal-end",
    horizontal: true,
    name: "Horizontal Biscuit Box",
    subtitle: "200 x 50 x 120 mm • Wide front: biscuits, crackers, wafers",
    svgUrl: "/templates/seal-end-wide.svg",
    flatDimensions: { width: 514, height: 218, unit: "mm" },
    defaultSize: { length: 200, width: 50, height: 120 },
  },
  {
    id: "tuck-wide",
    group: "box",
    boxType: "tuck-glued-bottom",
    horizontal: true,
    name: "Horizontal Sweets Box",
    subtitle: "170 x 40 x 100 mm • Wide front: sweets, dates, gift packs",
    svgUrl: "/templates/tuck-wide.svg",
    flatDimensions: { width: 431, height: 191, unit: "mm" },
    defaultSize: { length: 170, width: 40, height: 100 },
  },
  {
    id: "reverse-tuck-wide",
    group: "box",
    boxType: "reverse-tuck",
    horizontal: true,
    name: "Horizontal Chocolate Box",
    subtitle: "150 x 30 x 85 mm • Slim wide front: chocolate, tea bags",
    svgUrl: "/templates/reverse-tuck-wide.svg",
    flatDimensions: { width: 370, height: 165, unit: "mm" },
    defaultSize: { length: 150, width: 30, height: 85 },
  },
  // Labels and cans: a flat label that wraps round the pack (3D: the label
  // spins round and sticks to the bottle / jar / can).
  {
    id: "can-wrap",
    group: "label",
    boxType: "can-wrap",
    name: "Drink Can (330 ml)",
    subtitle: "Ø 66 x 115 mm • Soft drinks, juice, energy",
    svgUrl: "/templates/can-wrap.svg",
    flatDimensions: { width: 207, height: 115, unit: "mm" },
    defaultSize: { length: 66, width: 20, height: 115 },
  },
  {
    id: "bottle-label",
    group: "label",
    boxType: "bottle-label",
    name: "Bottle Label",
    subtitle: "Ø 70 x 90 mm • Sauces, oils, juice, honey",
    svgUrl: "/templates/bottle-label.svg",
    flatDimensions: { width: 228, height: 90, unit: "mm" },
    defaultSize: { length: 70, width: 20, height: 90 },
  },
  {
    id: "jar-label",
    group: "label",
    boxType: "jar-label",
    name: "Jar Label",
    subtitle: "Ø 85 x 62 mm • Chili oil, pickles, jam",
    svgUrl: "/templates/jar-label.svg",
    flatDimensions: { width: 277, height: 62, unit: "mm" },
    defaultSize: { length: 85, width: 20, height: 62 },
  },
  // Pouches and wrappers (flexible film packs)
  {
    id: "standup-pouch",
    group: "pouch",
    boxType: "standup-pouch",
    name: "Stand-up Pouch",
    subtitle: "160 x 80 x 230 mm • Coffee, nuts, snacks",
    svgUrl: "/templates/standup-pouch.svg",
    flatDimensions: { width: 320, height: 270, unit: "mm" },
    defaultSize: { length: 160, width: 80, height: 230 },
  },
  {
    id: "pillow-pouch",
    group: "pouch",
    boxType: "pillow-pouch",
    name: "Chips Bag (pillow pouch)",
    subtitle: "150 x 220 mm • Chips, peanuts, candy",
    svgUrl: "/templates/pillow-pouch.svg",
    flatDimensions: { width: 318, height: 220, unit: "mm" },
    defaultSize: { length: 150, width: 40, height: 220 },
  },
  {
    id: "flow-wrap",
    group: "pouch",
    boxType: "flow-wrap",
    name: "Biscuit Wrapper (horizontal)",
    subtitle: "210 x 75 mm • Biscuits, cookies, bars",
    svgUrl: "/templates/flow-wrap.svg",
    flatDimensions: { width: 210, height: 166, unit: "mm" },
    defaultSize: { length: 210, width: 30, height: 75 },
  },
  {
    id: "sachet",
    group: "pouch",
    boxType: "sachet",
    name: "Sachet / Stick Pack",
    subtitle: "70 x 150 mm • Coffee sticks, sauces, samples",
    svgUrl: "/templates/sachet.svg",
    flatDimensions: { width: 140, height: 150, unit: "mm" },
    defaultSize: { length: 70, width: 20, height: 150 },
  },
];

// Tabs of the shape picker on /create and in the editor
export const SHAPE_GROUPS = [
  { id: "box", label: "Boxes" },
  { id: "label", label: "Bottles, jars & cans" },
  { id: "pouch", label: "Pouches & wrappers" },
];

export function getShapesInGroup(groupId) {
  return BOX_SHAPES.filter((shape) => (shape.group || "box") === groupId);
}

export const DEFAULT_BOX_SHAPE = BOX_SHAPES[0];

// Find a built-in shape by its id (returns undefined for custom sizes).
export function getBoxShapeById(id) {
  return BOX_SHAPES.find((shape) => shape.id === id);
}
