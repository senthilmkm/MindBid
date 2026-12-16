/**
 * Deterministic Mulberry32 PRNG.
 * Produces identical sequences across JS engines for shared seeds & Daily Mind Duel.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically hash any string (e.g. '2026-12-15') into a positive 31-bit integer seed.
 */
export function hashStringToSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 2147483645) + 1;
}

/**
 * Deterministic Fisher-Yates shuffle without mutating input array.
 */
export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Returns UTC date key YYYY-MM-DD for Daily Mind Duel synchronization.
 */
export function getDailyDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeed(dateKey: string = getDailyDateKey()): number {
  return hashStringToSeed(`mindbid-daily-${dateKey}`);
}

export function createRandomSeed(): number {
  return 10000 + Math.floor(Math.random() * 900000);
}
