// Writes the default-size SVG for every parametric box type into public/templates/.
// Run: node scripts/build-dielines.mjs
import fs from "fs";
import path from "path";
import { BOX_TYPES } from "../lib/dielines/boxTypes.js";
import { generateDieline } from "../lib/dielines/generateDieline.js";

for (const t of BOX_TYPES) {
  const res = generateDieline(t.id, t.defaultSize);
  if (!res.ok) throw new Error(`${t.id}: ${res.error}`);
  const out = path.join(process.cwd(), "public", "templates", `${t.id}.svg`);
  fs.writeFileSync(out, res.svgText);
  console.log(`${t.id}.svg  flat ${res.artworkDimensions.width} x ${res.artworkDimensions.height} mm`);
}
