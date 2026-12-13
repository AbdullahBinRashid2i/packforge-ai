// Light presets for AI designs (no canvas code, safe on the server).

export const LIGHT_PREFIX = "Light: ";

// angle = where the light comes FROM, in degrees: -90 = top, 0 = right,
// 180 = left, -135 = top-left. strength 0..1.
export const DEFAULT_LIGHTING = { angle: -125, strength: 0.75 };

export const LIGHT_DIRECTIONS = [
  { label: "Top left", angle: -135 },
  { label: "Top", angle: -90 },
  { label: "Top right", angle: -45 },
  { label: "Left", angle: 180 },
  { label: "Right", angle: 0 },
  { label: "Below", angle: 90 },
];

const STYLE_LIGHT = {
  Premium: { angles: [-125, -60, -100], strength: 0.85 },
  Festive: { angles: [-90, -125, -55], strength: 0.9 },
  Modern: { angles: [-45, -135, 180], strength: 0.7 },
  Minimal: { angles: [-120, -60], strength: 0.45 },
  Kids: { angles: [-90, -60, -120], strength: 0.65 },
  Vintage: { angles: [-135, -110], strength: 0.6 },
  Organic: { angles: [-120, -60, -90], strength: 0.5 },
  Pop: { angles: [-45, 180, -135], strength: 0.8 },
  Fresh: { angles: [-90, -60, -45], strength: 0.7 },
};

export function pickLighting(style, rng = Math.random) {
  const s = STYLE_LIGHT[style] || STYLE_LIGHT.Modern;
  const angle = s.angles[Math.floor(rng() * s.angles.length) % s.angles.length];
  return { angle, strength: s.strength };
}

