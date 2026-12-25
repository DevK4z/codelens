// Small seeded generator, so a failing test set can be produced again.
export interface Rng { int(lo: number, hi: number): number; pick<T>(items: readonly T[]): T; shuffle<T>(items: readonly T[]): T[]; chance(p: number): boolean }

export function rng(seed: number): Rng {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return {
    int,
    pick: items => items[int(0, items.length - 1)],
    shuffle: items => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) { const j = int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    },
    chance: p => next() < p,
  };
}
