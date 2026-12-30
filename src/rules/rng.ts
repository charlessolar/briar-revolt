/** Deterministic 32-bit PRNG (Mulberry32). Never use Math.random() in src/rules. */
export interface RngState {
  seed: number;
  state: number;
}

export function createRng(seed: number): RngState {
  const s = (Math.floor(seed) >>> 0) || 1;
  return { seed: s, state: s };
}

export function nextFloat(rng: RngState): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(rng.state ^ (rng.state >>> 15), 1 | rng.state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextRange(rng: RngState, min: number, max: number): number {
  return min + nextFloat(rng) * (max - min);
}

export function nextInt(rng: RngState, minInclusive: number, maxExclusive: number): number {
  return minInclusive + Math.floor(nextFloat(rng) * (maxExclusive - minInclusive));
}
