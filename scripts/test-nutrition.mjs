// node scripts/test-nutrition.mjs
import assert from "node:assert/strict";
import { buildNutritionSvg, defaultNutrition, percentDV, NUTRITION_FORMATS } from "../lib/nutritionLabel.js";

assert.equal(percentDV("8", 78), 10);
assert.equal(percentDV("160", 2300), 7);
assert.equal(percentDV("abc", 78), 0);
assert.equal(percentDV("3", null), null);

for (const f of NUTRITION_FORMATS) {
  const { svg, width, height } = buildNutritionSvg({ ...defaultNutrition(), format: f.id });
  assert.ok(svg.startsWith("<svg") && height > 200 && width > 200, f.id);
  assert.ok(svg.includes("Nutrition Facts"));
}

// user text is escaped
const evil = { ...defaultNutrition(), servingSize: '<script>"x"</script>' };
assert.ok(!buildNutritionSvg(evil).svg.includes("<script>"));

// dual column multiplies by servings: 230 kcal x 8 = 1840
assert.ok(buildNutritionSvg({ ...defaultNutrition(), format: "dual-column" }).svg.includes(">1840<"));

// simplified drops zero nutrients into the footnote, keeps required ones
const simple = buildNutritionSvg({ ...defaultNutrition(), format: "simplified" }).svg;
assert.ok(simple.includes("Not a significant source of trans fat, cholesterol"));
assert.ok(simple.includes(">Total Fat<"));
console.log("nutrition label tests passed");
