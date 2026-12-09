// Seeded pseudo-random number generator (mulberry32)
export function mulberry32(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSeed() {
  return Math.floor(100000 + Math.random() * 900000);
}

export function randInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function randFloat(rng, min, max) {
  return rng() * (max - min) + min;
}

export function pickRandom(rng, list, avoidValue = null) {
  if (!Array.isArray(list) || list.length === 0) return null;
  if (list.length === 1) return list[0];
  const filtered =
    avoidValue !== null && avoidValue !== undefined
      ? list.filter((item) => item !== avoidValue)
      : list;
  const pool = filtered.length > 0 ? filtered : list;
  return pool[Math.floor(rng() * pool.length)];
}
