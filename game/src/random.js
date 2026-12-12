// Seeded randomness for Lantern Labyrinth. Every labyrinth, collectible
// placement and decorative speckle derives from a seed, so a given seed
// always grows the same maze — that is what makes the screenshot modes
// (?shot=play&seed=7) reproducible, and lets players share a seed.

/** Hash a string or number seed into a 32-bit unsigned integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * A small fast deterministic PRNG (mulberry32). Returns a function that
 * yields floats in [0, 1), with convenience helpers attached.
 */
export function createRandom(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (min, max) => min + next() * (max - min);
  next.int = (min, max) => Math.floor(next.range(min, max + 1));
  next.pick = (items) => items[Math.floor(next() * items.length)];
  next.chance = (probability) => next() < probability;
  next.shuffle = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  return next;
}

/**
 * A stable per-cell hash in [0, 1): the renderer uses it for stone speckles,
 * moss patches and leaf dots that must not shimmer between frames.
 */
export function cellHash(col, row, salt = 0) {
  let hash = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ Math.imul(salt + 1, 2246822519);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}
