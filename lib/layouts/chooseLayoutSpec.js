import { mulberry32, pickRandom } from "../random.js";
import { PATTERN_IDS as ALL_PATTERN_IDS, STYLE_PATTERNS } from "../patterns.js";

// Step V4 (Front First): 4 distinct front archetypes (F1-F4)
export const FRONT_ARCHETYPES = [
  "heroCenter",
  "diagonalSplit",
  "bigType",
  "archWindow",
];

export const FRONT_ARCHETYPE_LABELS = {
  heroCenter: "Hero Center",
  diagonalSplit: "Diagonal Split",
  bigType: "Big Type",
  archWindow: "Arch Window",
};

// Side & back registries expand in the next step (V3 Sides & Back)
export const SIDE_STYLES = ["stripeVertical"];
export const BACK_STYLES = ["centeredCard"];
export const PATTERN_IDS = ALL_PATTERN_IDS;

export const WORDMARK_STYLES = ["foil", "boldOutline", "emboss"];
export const WORDMARK_ORIENTATIONS = ["horizontal", "stacked", "vertical"];
export const ORNAMENT_SETS = ["classic", "modern", "playful"];

// Compatibility table: front archetype -> allowed side, back & default pattern hints
export const FRONT_COMPATIBILITY = {
  heroCenter: {
    sides: ["stripeVertical"],
    back: ["centeredCard"],
  },
  diagonalSplit: {
    sides: ["stripeVertical"],
    back: ["centeredCard"],
  },
  bigType: {
    sides: ["stripeVertical"],
    back: ["centeredCard"],
  },
  archWindow: {
    sides: ["stripeVertical"],
    back: ["centeredCard"],
  },
};

export function chooseLayoutSpec(
  style = "Modern",
  panelAspects = {},
  seed = 1,
  previousSpec = null,
  forcedFrontArchetype = null
) {
  const rng = mulberry32(seed);
  const frontAspect = Number(panelAspects?.frontAspect || 0.67);

  const frontArchetype =
    forcedFrontArchetype && FRONT_ARCHETYPES.includes(forcedFrontArchetype)
      ? forcedFrontArchetype
      : pickRandom(rng, FRONT_ARCHETYPES, previousSpec?.frontArchetype);

  const compat =
    FRONT_COMPATIBILITY[frontArchetype] || FRONT_COMPATIBILITY.heroCenter;

  const sideStyleLeft = pickRandom(rng, compat.sides, previousSpec?.sideStyleLeft);
  const sideStyleRight = pickRandom(rng, compat.sides, previousSpec?.sideStyleRight);
  const backStyle = pickRandom(rng, compat.back, previousSpec?.backStyle);

  const stylePatternPool = STYLE_PATTERNS[style] || PATTERN_IDS;
  const patternId = pickRandom(rng, stylePatternPool, previousSpec?.patternId);

  const wordmarkPool =
    style === "Minimal"
      ? ["boldOutline", "emboss"]
      : style === "Kids"
        ? ["boldOutline", "foil", "emboss"]
        : WORDMARK_STYLES;
  const wordmarkStyle = pickRandom(rng, wordmarkPool, previousSpec?.wordmarkStyle);

  const orientationPool =
    frontAspect < 0.85
      ? ["stacked", "horizontal", "stacked", "vertical"]
      : ["horizontal", "stacked", "vertical"];
  const wordmarkOrientation = pickRandom(
    rng,
    orientationPool,
    previousSpec?.wordmarkOrientation
  );

  const ornamentSet = pickRandom(rng, ORNAMENT_SETS, previousSpec?.ornamentSet);
  const mirrored = rng() > 0.5;

  return {
    seed: Number(seed) || 1,
    frontArchetype,
    sideStyleLeft,
    sideStyleRight,
    backStyle,
    patternId,
    wordmarkStyle,
    wordmarkOrientation,
    ornamentSet,
    mirrored,
  };
}

// Build 3 clearly different front options reusing the same AI assets (zero extra AI cost)
export function chooseThreeFrontSpecs(
  style = "Modern",
  panelAspects = {},
  baseSeed = 1,
  previousBatch = []
) {
  const rng = mulberry32(baseSeed);
  const shuffled = [...FRONT_ARCHETYPES];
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
    const spec = chooseLayoutSpec(
      style,
      panelAspects,
      optSeed,
      prev,
      pickedArchetypes[i]
    );
    specs.push(spec);
    prev = spec;
  }

  return specs;
}
