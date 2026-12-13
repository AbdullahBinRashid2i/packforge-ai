import { pickLighting } from "../lightingPresets.js";
import { mulberry32, pickRandom } from "../random.js";
import { PATTERN_IDS as ALL_PATTERN_IDS } from "../patterns.js";
import { STYLE_FONT_POOLS } from "../fonts.js";

// Front layouts. The first 4 are the original ones; the next 4 were learned
// from the reference packs (spice label card, snack photo bleed, dark coffee
// poster, organic colour blocks).
export const FRONT_ARCHETYPES = [
  "heroCenter",
  "diagonalSplit",
  "bigType",
  "archWindow",
  "labelCard",
  "heroBleed",
  "darkEditorial",
  "colorBlock",
  // Compositions learned from the 15 reference packs (lib/layouts/compositions.js)
  "poster",
  "bands",
  "giantCrop",
  "swoosh",
  "scenic",
  "flatArt",
  "sideStack",
];

export const FRONT_ARCHETYPE_LABELS = {
  heroCenter: "Hero Center",
  diagonalSplit: "Diagonal Split",
  bigType: "Big Type",
  archWindow: "Arch Window",
  labelCard: "Label Card",
  heroBleed: "Big Photo",
  darkEditorial: "Poster Type",
  colorBlock: "Colour Blocks",
  poster: "Poster",
  bands: "Product Bands",
  giantCrop: "Giant Crop",
  swoosh: "Swoosh",
  scenic: "Scenic",
  flatArt: "Flat Art",
  sideStack: "Side Title",
};

// Which compositions suit which product (first = best fit)
export const THEME_FRONTS = {
  dates: ["swoosh", "labelCard", "scenic"],
  arabicSweets: ["swoosh", "labelCard"],
  coffee: ["poster", "scenic", "swoosh"],
  tea: ["scenic", "flatArt", "swoosh"],
  spice: ["labelCard", "poster", "bands"],
  bakery: ["bands", "poster", "giantCrop"],
  chocolate: ["poster", "swoosh", "bands"],
  snack: ["giantCrop", "bands", "sideStack"],
  nuts: ["bands", "flatArt", "poster"],
  juice: ["giantCrop", "flatArt", "sideStack"],
  honey: ["scenic", "swoosh", "labelCard"],
  candy: ["giantCrop", "flatArt", "sideStack"],
  dairy: ["scenic", "flatArt", "giantCrop"],
  beauty: ["flatArt", "scenic", "swoosh"],
  tech: ["sideStack", "poster", "giantCrop"],
};

export function preferredFront(style, themeId, frontAspect = 0.67, seed = 1) {
  const recipe = getStyleRecipe(style, frontAspect);
  const pref = (THEME_FRONTS[themeId] || []).filter((f) => recipe.fronts.includes(f));
  if (pref.length) return pref[(Number(seed) || 0) % Math.min(2, pref.length)];
  return recipe.fronts[(Number(seed) || 0) % recipe.fronts.length];
}

export const SIDE_STYLES = ["stripeVertical", "claimsColumn", "storyPanel"];
export const BACK_STYLES = ["centeredCard", "infoCard", "infoDark"];
export const PATTERN_IDS = ALL_PATTERN_IDS;

export const WORDMARK_STYLES = ["foil", "boldOutline", "emboss"];
export const WORDMARK_ORIENTATIONS = ["horizontal", "stacked", "vertical"];
export const ORNAMENT_SETS = ["classic", "modern", "playful"];

// Each style is its own "recipe": which layouts, wordmark looks, ornaments,
// background treatments, fonts and back panels it may use. This is what makes
// Kids look different from Premium, even for the same product.
export const STYLE_RECIPES = {
  Premium: {
    fronts: ["swoosh", "poster", "scenic", "labelCard", "darkEditorial"],
    wordmarks: ["foil", "emboss"],
    ornaments: ["classic", "modern"],
    backdrops: ["giantMotif", "pattern", "frame"],
    sides: ["claimsColumn", "storyPanel"],
    backs: ["infoCard", "infoDark"],
    tones: ["rich", "deep", "light"],
  },
  Festive: {
    fronts: ["swoosh", "giantCrop", "bands", "labelCard", "poster", "heroBleed"],
    wordmarks: ["foil", "boldOutline"],
    ornaments: ["playful", "classic"],
    backdrops: ["rays", "pattern", "giantMotif"],
    sides: ["claimsColumn", "stripeVertical"],
    backs: ["infoCard"],
    tones: ["rich", "deep", "light"],
  },
  Modern: {
    fronts: ["poster", "giantCrop", "sideStack", "bands", "colorBlock", "heroBleed"],
    wordmarks: ["boldOutline", "emboss"],
    ornaments: ["modern"],
    backdrops: ["giantMotif", "waves", "pattern"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoDark", "infoCard"],
    tones: ["rich", "light", "deep"],
  },
  Minimal: {
    fronts: ["scenic", "flatArt", "labelCard", "colorBlock"],
    wordmarks: ["emboss", "boldOutline"],
    ornaments: ["modern"],
    backdrops: ["none", "giantMotif"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoCard"],
    tones: ["rich", "light"],
  },
  Kids: {
    fronts: ["giantCrop", "bands", "flatArt", "sideStack", "heroBleed"],
    wordmarks: ["boldOutline"],
    ornaments: ["playful"],
    backdrops: ["blobs", "pattern", "rays"],
    sides: ["claimsColumn", "storyPanel"],
    backs: ["infoCard"],
    tones: ["rich", "light"],
  },
  // Heritage label look: framed cards, serif type, badges
  Vintage: {
    fronts: ["labelCard", "poster", "darkEditorial", "swoosh", "bands"],
    wordmarks: ["emboss", "foil", "boldOutline"],
    ornaments: ["classic"],
    backdrops: ["frame", "pattern", "rays"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoCard", "infoDark"],
    tones: ["rich", "light", "deep"],
  },
  // Natural and earthy: calm cream or muted fronts, leaves, soft light
  Organic: {
    fronts: ["flatArt", "scenic", "labelCard", "colorBlock", "heroBleed"],
    wordmarks: ["emboss", "boldOutline"],
    ornaments: ["modern", "classic"],
    backdrops: ["none", "giantMotif", "waves"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoCard"],
    tones: ["light", "rich"],
  },
  // Loud pop: huge type, big product, colour blocks
  Pop: {
    fronts: ["giantCrop", "sideStack", "colorBlock", "heroBleed", "poster"],
    wordmarks: ["boldOutline"],
    ornaments: ["modern", "playful"],
    backdrops: ["rays", "blobs", "giantMotif"],
    sides: ["stripeVertical", "claimsColumn"],
    backs: ["infoDark", "infoCard"],
    tones: ["rich", "deep", "light"],
  },
  // Bright and juicy: sunny colours, airy layouts
  Fresh: {
    fronts: ["giantCrop", "scenic", "flatArt", "swoosh", "heroBleed"],
    wordmarks: ["boldOutline", "emboss"],
    ornaments: ["playful", "modern"],
    backdrops: ["waves", "blobs", "rays"],
    sides: ["claimsColumn", "storyPanel"],
    backs: ["infoCard"],
    tones: ["rich", "light"],
  },
};

export const AI_STYLE_IDS = Object.keys(STYLE_RECIPES);

// Wide fronts (horizontal boxes): "Big Type" needs a tall panel, use "Hero Center" instead
export function getStyleRecipe(style, frontAspect = 0.67) {
  const recipe = STYLE_RECIPES[style] || STYLE_RECIPES.Modern;
  if (Number(frontAspect) < 1.2) return recipe;
  return {
    ...recipe,
    fronts: recipe.fronts.map((f) => (f === "bigType" ? "heroCenter" : f)),
  };
}

export function chooseLayoutSpec(
  style = "Modern",
  panelAspects = {},
  seed = 1,
  previousSpec = null,
  forcedFrontArchetype = null
) {
  const rng = mulberry32(seed);
  const frontAspect = Number(panelAspects?.frontAspect || 0.67);
  const recipe = getStyleRecipe(style, frontAspect);

  const frontArchetype =
    forcedFrontArchetype && FRONT_ARCHETYPES.includes(forcedFrontArchetype)
      ? forcedFrontArchetype
      : pickRandom(rng, recipe.fronts, previousSpec?.frontArchetype);

  const sideStyleLeft = pickRandom(rng, recipe.sides, previousSpec?.sideStyleLeft);
  const sideStyleRight =
    recipe.sides.length > 1
      ? recipe.sides.find((s) => s !== sideStyleLeft) || sideStyleLeft
      : "stripeVertical";
  // Dark editorial fronts get the matching dark back, like the coffee & cookie packs
  const backStyle =
    frontArchetype === "darkEditorial" && recipe.backs.includes("infoDark")
      ? "infoDark"
      : pickRandom(rng, recipe.backs, previousSpec?.backStyle);

  // The layout draws a product-themed pattern itself (see decor.js)
  const patternId = "theme";
  const backdrop = pickRandom(rng, recipe.backdrops, previousSpec?.backdrop);

  const wordmarkStyle = pickRandom(rng, recipe.wordmarks, previousSpec?.wordmarkStyle);

  const orientationPool =
    style === "Minimal" || style === "Premium" || style === "Vintage" || style === "Organic"
      ? ["horizontal", "stacked"]
      : frontAspect < 0.85
        ? ["stacked", "horizontal", "stacked", "vertical"]
        : ["horizontal", "stacked", "vertical"];
  const wordmarkOrientation = pickRandom(rng, orientationPool, previousSpec?.wordmarkOrientation);

  const ornamentSet = pickRandom(rng, recipe.ornaments, previousSpec?.ornamentSet);
  const fontPairing = pickRandom(
    rng,
    STYLE_FONT_POOLS[style] || STYLE_FONT_POOLS.Modern,
    previousSpec?.fontPairing
  );
  const mirrored = rng() > 0.5;
  // One soft light source per design (direction + strength), see lib/lighting.js
  const lighting = pickLighting(style, rng);
  // Colour tone (see paletteForTone): the style's first tone is the most likely
  const tones = recipe.tones || ["rich"];
  const tone = pickRandom(rng, [tones[0], ...tones], previousSpec?.tone);

  return {
    seed: Number(seed) || 1,
    style,
    frontArchetype,
    sideStyleLeft,
    sideStyleRight,
    backStyle,
    patternId,
    backdrop,
    wordmarkStyle,
    wordmarkOrientation,
    ornamentSet,
    fontPairing,
    mirrored,
    lighting,
    tone,
  };
}

// Build 3 clearly different front options reusing the same AI assets (zero extra AI cost).
// Options only use the layouts that belong to the chosen style.
export function chooseThreeFrontSpecs(
  style = "Modern",
  panelAspects = {},
  baseSeed = 1,
  previousBatch = []
) {
  const rng = mulberry32(baseSeed);
  const recipe = getStyleRecipe(style, panelAspects?.frontAspect);
  const shuffled = [...new Set(recipe.fronts)];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Ensure rotation across batches when clicking "More options"
  const prevFirst = previousBatch?.[0]?.frontArchetype;
  if (prevFirst && shuffled[0] === prevFirst && shuffled.length > 1) {
    shuffled.push(shuffled.shift());
  }

  const pickedArchetypes = shuffled.slice(0, 3);
  const specs = [];
  let prev = previousBatch?.[previousBatch.length - 1] || null;
  // The 3 options also get different colour tones (rich / deep / light)
  const tones = recipe.tones || ["rich"];
  const toneStart = Math.floor(rng() * tones.length);

  for (let i = 0; i < pickedArchetypes.length; i++) {
    const optSeed = (Number(baseSeed) || 1) + i * 137 + 19;
    const spec = chooseLayoutSpec(style, panelAspects, optSeed, prev, pickedArchetypes[i]);
    spec.tone = tones[(toneStart + i) % tones.length];
    specs.push(spec);
    prev = spec;
  }

  return specs;
}
