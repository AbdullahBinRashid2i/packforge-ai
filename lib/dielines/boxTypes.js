// Box types that PackForge can draw itself (no API, no credits, works offline).
// Each one is a standard folding-carton style used by real print shops.
// Sizes are inside sizes in mm: length (front width) x width (depth) x height.
//
// kind tells the app what the pack is, so it can show the right 3D preview:
//   box    = folding carton (components/Box3DViewer.js folds it)
//   wrap   = a label or print that wraps around a round pack (can, bottle, jar)
//   pouch  = a flexible bag made of a front and a back (stand-up pouch, sachet)
//   pillow = a flow-wrap tube with crimped ends (chips bag, biscuit wrapper)
// components/Pack3DViewer.js shows wrap, pouch and pillow.
// fields: what length / width / height mean for this pack (labels in the
// size sliders). A field with hidden: true is not shown and keeps its default.

export const BOX_TYPES = [
  {
    id: "reverse-tuck",
    kind: "box",
    name: "Reverse Tuck End Box",
    use: "Cosmetics, tea, medicine, small gifts",
    howItCloses: "Top tucks in from the front, bottom tucks in from the back. No glue on the ends.",
    defaultSize: { length: 70, width: 40, height: 120 },
    limits: { length: [30, 250], width: [20, 150], height: [30, 350] },
  },
  {
    id: "tuck-glued-bottom",
    kind: "box",
    name: "Tuck Top, Glued Bottom",
    use: "Heavier food boxes, sweets, spices",
    howItCloses: "Top tucks in. Bottom flaps are glued shut, so it carries more weight.",
    defaultSize: { length: 110, width: 45, height: 170 },
    limits: { length: [40, 300], width: [20, 150], height: [40, 350] },
  },
  {
    id: "seal-end",
    kind: "box",
    name: "Glued Both Ends (Cereal Box)",
    use: "Cereal, biscuits, crackers, dry food",
    howItCloses: "Top and bottom flaps are glued shut. Strongest, tamper evident.",
    defaultSize: { length: 130, width: 45, height: 190 },
    limits: { length: [40, 300], width: [20, 150], height: [40, 350] },
  },
  {
    id: "hang-tab",
    kind: "box",
    name: "Hanging Tuck Box",
    use: "Shop hooks: batteries, earphones, toys, accessories",
    howItCloses: "Reverse tuck box with a double-layer hang tab and euro hole on top.",
    defaultSize: { length: 80, width: 30, height: 110 },
    limits: { length: [50, 200], width: [15, 80], height: [40, 250] },
  },
  // ---------- Labels and cans (round packs) ----------
  // length = diameter of the pack, height = how tall the label is.
  // width is not used (kept at 20 so the size check of /api/diecut passes).
  {
    id: "can-wrap",
    kind: "wrap",
    vessel: "can",
    name: "Drink Can Wrap",
    use: "Soft drinks, juice, energy drinks, iced coffee",
    howItCloses: "Printed all the way round the can body. Front faces you, nutrition and barcode go round the back.",
    defaultSize: { length: 66, width: 20, height: 115 },
    limits: { length: [50, 100], width: [20, 20], height: [60, 200] },
    fields: [
      { key: "length", label: "Diameter", hint: "across the can" },
      { key: "width", hidden: true },
      { key: "height", label: "Height", hint: "printed body" },
    ],
  },
  {
    id: "bottle-label",
    kind: "wrap",
    vessel: "bottle",
    name: "Bottle Label",
    use: "Sauces, oils, juice, water, honey",
    howItCloses: "Plain rectangle label that wraps right round the bottle, with a small overlap that is glued.",
    defaultSize: { length: 70, width: 20, height: 90 },
    limits: { length: [30, 120], width: [20, 20], height: [30, 200] },
    fields: [
      { key: "length", label: "Bottle diameter", hint: "across the bottle" },
      { key: "width", hidden: true },
      { key: "height", label: "Label height", hint: "how tall" },
    ],
  },
  {
    id: "jar-label",
    kind: "wrap",
    vessel: "jar",
    name: "Jar Label",
    use: "Chili oil, pickles, jam, spreads, spices",
    howItCloses: "Wide wrap-around label for a glass jar with a lid.",
    defaultSize: { length: 85, width: 20, height: 62 },
    limits: { length: [40, 150], width: [20, 20], height: [25, 150] },
    fields: [
      { key: "length", label: "Jar diameter", hint: "across the jar" },
      { key: "width", hidden: true },
      { key: "height", label: "Label height", hint: "how tall" },
    ],
  },
  // ---------- Pouches and wrappers (flexible packs) ----------
  {
    id: "standup-pouch",
    kind: "pouch",
    name: "Stand-up Pouch",
    use: "Coffee, nuts, dried fruit, snacks, pet food",
    howItCloses: "Front and back film with a folded bottom gusset so it stands. Zip lock and tear notch at the top.",
    defaultSize: { length: 160, width: 80, height: 230 },
    limits: { length: [80, 350], width: [30, 150], height: [100, 450] },
    fields: [
      { key: "length", label: "Width", hint: "front, side to side" },
      { key: "width", label: "Bottom gusset", hint: "how deep it stands" },
      { key: "height", label: "Height", hint: "how tall" },
    ],
  },
  {
    id: "pillow-pouch",
    kind: "pillow",
    name: "Pillow Pouch (chips bag)",
    use: "Chips, crisps, peanuts, popcorn, candy",
    howItCloses: "One film made into a tube, glued along the back (fin seal) and crimp sealed top and bottom.",
    defaultSize: { length: 150, width: 40, height: 220 },
    limits: { length: [60, 400], width: [10, 90], height: [80, 450] },
    fields: [
      { key: "length", label: "Width", hint: "front, side to side" },
      { key: "width", label: "Puff", hint: "how full it looks" },
      { key: "height", label: "Height", hint: "top seal to bottom seal" },
    ],
  },
  {
    id: "flow-wrap",
    kind: "pillow",
    horizontal: true,
    name: "Flow Wrap (biscuits, bars)",
    use: "Biscuits, cookies, wafers, chocolate bars",
    howItCloses: "Lying-down pillow pack: fin seal along the back, crimp seals at the left and right ends.",
    defaultSize: { length: 210, width: 30, height: 75 },
    limits: { length: [80, 400], width: [10, 80], height: [30, 200] },
    fields: [
      { key: "length", label: "Length", hint: "end seal to end seal" },
      { key: "width", label: "Puff", hint: "how full it looks" },
      { key: "height", label: "Height", hint: "front, top to bottom" },
    ],
  },
  {
    id: "sachet",
    kind: "pouch",
    sealAll: true,
    name: "Sachet / Stick Pack",
    use: "Coffee sticks, sugar, sauces, sample packs",
    howItCloses: "Two printed faces, front and back, sealed on all four sides.",
    defaultSize: { length: 70, width: 20, height: 150 },
    limits: { length: [20, 200], width: [20, 20], height: [40, 300] },
    fields: [
      { key: "length", label: "Width", hint: "front, side to side" },
      { key: "width", hidden: true },
      { key: "height", label: "Height", hint: "how tall" },
    ],
  },
];

export function getBoxType(id) {
  return BOX_TYPES.find((t) => t.id === id);
}

// The labels for the size sliders of a pack type
export const BOX_FIELDS = [
  { key: "length", label: "Length", hint: "front width" },
  { key: "width", label: "Width", hint: "depth / side" },
  { key: "height", label: "Height", hint: "how tall" },
];

export function getSizeFields(typeId) {
  return getBoxType(typeId)?.fields || BOX_FIELDS;
}

// "box", "wrap", "pouch" or "pillow"
export function getPackKind(typeId) {
  return getBoxType(typeId)?.kind || "box";
}

// Size in words for the summary line, e.g. "Ø 66 × 115 mm" for a can
export function describeSize(typeId, size) {
  if (!size) return "";
  const kind = getPackKind(typeId);
  const { length: l, width: w, height: h } = size;
  if (kind === "wrap") return `Ø ${l} × ${h} mm`;
  if (typeId === "sachet") return `${l} × ${h} mm`;
  return `${l} × ${w} × ${h} mm`;
}
