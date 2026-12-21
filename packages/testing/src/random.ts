import type { Random } from "@boardgames/protocol";

/**
 * Aleatoriedad sembrada con el mismo contrato que `ctx.random` del host:
 *
 * - `int(n)`: entero uniforme en [0, n); n tiene que ser entero de 1 a 2^31-1
 *   (si no, tira error, igual que el host).
 * - `die(sides = 6)`: `int(sides) + 1`.
 * - `shuffle(items)`: copia mezclada con Fisher-Yates desde el final, usando
 *   `int(i + 1)` para cada posición i (como el host).
 *
 * El generador es sfc32 sembrado desde un string, no el ChaCha8 del host:
 * los mismos rangos y la misma uniformidad, pero no los mismos números. Una
 * partida de prueba no se puede reproducir bit a bit en el host.
 *
 * No va en el logic.js: los juegos siempre usan `ctx.random`.
 */
export interface SeededRandom extends Random {
  /** Estado del generador, para volver atrás (el host lo hace si una jugada se rechaza). */
  snapshot(): number[];
  restore(s: readonly number[]): void;
  /** Cuántos números se pidieron. */
  readonly calls: number;
}

function hashSeed(seed: string): number[] {
  // cyrb128
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

export function createRandom(seed: string | number = "semilla"): SeededRandom {
  let [a, b, c, d] = hashSeed(String(seed)) as [number, number, number, number];
  let calls = 0;
  const u32 = (): number => {
    // sfc32
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    const r = (t + d) | 0;
    c = (c + r) | 0;
    return r >>> 0;
  };
  for (let i = 0; i < 12; i++) u32();
  const int = (n: number): number => {
    if (typeof n !== "number" || n !== Math.floor(n) || n < 1 || n > 2147483647) {
      throw new Error("random.int(n): n tiene que ser un entero de 1 a 2^31-1");
    }
    calls++;
    // Rechazo para no sesgar: uniforme exacto en [0, n).
    const limit = Math.floor(4294967296 / n) * n;
    let x: number;
    do x = u32(); while (x >= limit);
    return x % n;
  };
  return {
    int,
    die: (sides = 6) => int(sides) + 1,
    shuffle<T>(items: readonly T[]): T[] {
      const out = Array.prototype.slice.call(items) as T[];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        const t = out[i] as T;
        out[i] = out[j] as T;
        out[j] = t;
      }
      return out;
    },
    snapshot: () => [a, b, c, d, calls],
    restore: (s) => {
      [a, b, c, d, calls] = s as [number, number, number, number, number];
    },
    get calls() {
      return calls;
    },
  };
}
