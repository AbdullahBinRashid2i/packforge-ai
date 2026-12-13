// node scripts/test-caption.mjs
import assert from "node:assert/strict";
import { captionFromPoster } from "../lib/poster/caption.js";

const text = { kicker: "CRAFTED WITH CARE", headline: "Taste of Gold", brand: "Sunny Crumbs", offer: "30% OFF", cta: "Made to be savoured" };
assert.equal(
  captionFromPoster(text, ["SUNNY CRUMBS", "“Golden Butter\nBiscuits”", "BAKED FRESH", "Baked Fresh", "NET WT 120g"]),
  "CRAFTED WITH CARE\nTaste of Gold by Sunny Crumbs\n\nGolden Butter Biscuits · BAKED FRESH · NET WT 120g\n\n30% OFF\nMade to be savoured"
);
assert.equal(captionFromPoster({ headline: "Sunny Crumbs Cookies", brand: "Sunny Crumbs" }), "Sunny Crumbs Cookies");
console.log("PASS  caption uses only the poster's and the pack's words");
