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
    fronts: ["swoosh", "poster", "scenic", "labelCard"],
    wordmarks: ["foil", "emboss"],
    ornaments: ["classic", "modern"],
    backdrops: ["giantMotif", "pattern", "frame"],
    sides: ["claimsColumn", "storyPanel"],
    backs: ["infoCard", "infoDark"],
  },
  Festive: {
    fronts: ["swoosh", "giantCrop", "bands", "labelCard"],
    wordmarks: ["foil", "boldOutline"],
    ornaments: ["playful", "classic"],
    backdrops: ["rays", "pattern", "giantMotif"],
    sides: ["claimsColumn", "stripeVertical"],
    backs: ["infoCard"],
  },
  Modern: {
    fronts: ["poster", "giantCrop", "sideStack", "bands"],
    wordmarks: ["boldOutline", "emboss"],
    ornaments: ["modern"],
    backdrops: ["giantMotif", "waves", "pattern"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoDark", "infoCard"],
  },
  Minimal: {
    fronts: ["scenic", "flatArt", "labelCard"],
    wordmarks: ["emboss", "boldOutline"],
    ornaments: ["modern"],
    backdrops: ["none", "giantMotif"],
    sides: ["storyPanel", "claimsColumn"],
    backs: ["infoCard"],
  },
  Kids: {
    fronts: ["giantCrop", "bands", "flatArt", "sideStack"],
    wordmarks: ["boldOutline"],
    ornaments: ["playful"],
    backdrops: ["blobs", "pattern", "rays"],
    sides: ["claimsColumn", "storyPanel"],
    backs: ["infoCard"],
  },
};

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
    style === "Minimal" || style === "Premium"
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

  for (let i = 0; i < pickedArchetypes.length; i++) {
    const optSeed = (Number(baseSeed) || 1) + i * 137 + 19;
    const spec = chooseLayoutSpec(style, panelAspects, optSeed, prev, pickedArchetypes[i]);
    specs.push(spec);
    prev = spec;
  }

  return specs;
}
