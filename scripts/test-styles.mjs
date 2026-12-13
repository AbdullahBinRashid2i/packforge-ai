// node scripts/test-styles.mjs
import assert from "node:assert/strict";
import { STYLE_RECIPES, FRONT_ARCHETYPES, chooseThreeFrontSpecs, chooseLayoutSpec } from "../lib/layouts/chooseLayoutSpec.js";
import { STYLE_PALETTE_POOLS, STYLE_DEFAULT_PALETTE, getPaletteById, paletteForTone, PALETTE_TONES } from "../lib/palettes.js";
import { STYLE_FONT_POOLS, FONT_PAIRINGS } from "../lib/fonts.js";

const styles = Object.keys(STYLE_RECIPES);
assert.ok(styles.length >= 9, "at least 9 styles");

for (const s of styles) {
  const r = STYLE_RECIPES[s];
  r.fronts.forEach((f) => assert.ok(FRONT_ARCHETYPES.includes(f), `${s}: unknown front ${f}`));
  r.tones.forEach((t) => assert.ok(PALETTE_TONES.includes(t), `${s}: unknown tone ${t}`));
  assert.ok(getPaletteById(STYLE_DEFAULT_PALETTE[s]), `${s}: default palette`);
  STYLE_PALETTE_POOLS[s].forEach((id) => assert.ok(getPaletteById(id), `${s}: palette ${id}`));
  STYLE_FONT_POOLS[s].forEach((id) => assert.ok(FONT_PAIRINGS[id], `${s}: fonts ${id}`));

  // the 3 front options: 3 different layouts, and different tones when the style has them
  for (let seed = 1; seed < 40; seed++) {
    const specs = chooseThreeFrontSpecs(s, { frontAspect: 0.67 }, seed);
    assert.equal(new Set(specs.map((x) => x.frontArchetype)).size, 3, `${s} seed ${seed}: layouts repeat`);
    assert.equal(new Set(specs.map((x) => x.tone)).size, Math.min(3, r.tones.length), `${s} seed ${seed}: tones repeat`);
    assert.ok(r.tones.includes(chooseLayoutSpec(s, {}, seed).tone));
  }
}

// tones keep the brand colours, only swap their roles
const c = getPaletteById("crimson").colors;
assert.equal(paletteForTone(c, "rich"), c);
assert.equal(paletteForTone(c, "deep").dominant, c.dominantDark);
assert.equal(paletteForTone(c, "light").dominantDark, c.dominant);
assert.match(paletteForTone(c, "light").dominant, /^#[0-9A-F]{6}$/);
assert.equal(paletteForTone(c, undefined), c);

console.log(`ok: ${styles.length} styles`);
