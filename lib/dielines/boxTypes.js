// Box types that PackForge can draw itself (no API, no credits, works offline).
// Each one is a standard folding-carton style used by real print shops.
// Sizes are inside sizes in mm: length (front width) x width (depth) x height.

export const BOX_TYPES = [
  {
    id: "reverse-tuck",
    name: "Reverse Tuck End Box",
    use: "Cosmetics, tea, medicine, small gifts",
    howItCloses: "Top tucks in from the front, bottom tucks in from the back. No glue on the ends.",
    defaultSize: { length: 70, width: 40, height: 120 },
    limits: { length: [30, 250], width: [20, 150], height: [30, 350] },
  },
  {
    id: "tuck-glued-bottom",
    name: "Tuck Top, Glued Bottom",
    use: "Heavier food boxes, sweets, spices",
    howItCloses: "Top tucks in. Bottom flaps are glued shut, so it carries more weight.",
    defaultSize: { length: 110, width: 45, height: 170 },
    limits: { length: [40, 300], width: [20, 150], height: [40, 350] },
  },
  {
    id: "seal-end",
    name: "Glued Both Ends (Cereal Box)",
    use: "Cereal, biscuits, crackers, dry food",
    howItCloses: "Top and bottom flaps are glued shut. Strongest, tamper evident.",
    defaultSize: { length: 130, width: 45, height: 190 },
    limits: { length: [40, 300], width: [20, 150], height: [40, 350] },
  },
  {
    id: "hang-tab",
    name: "Hanging Tuck Box",
    use: "Shop hooks: batteries, earphones, toys, accessories",
    howItCloses: "Reverse tuck box with a double-layer hang tab and euro hole on top.",
    defaultSize: { length: 80, width: 30, height: 110 },
    limits: { length: [50, 200], width: [15, 80], height: [40, 250] },
  },
];

export function getBoxType(id) {
  return BOX_TYPES.find((t) => t.id === id);
}
