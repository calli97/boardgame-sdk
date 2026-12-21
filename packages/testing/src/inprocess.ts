import type { GameLogic, Json } from "@boardgames/protocol";

/**
 * Cómo el host llama a la lógica: nombre de la función, argumentos en JSON
 * (args + ctx) y si hay `ctx.random`. Devuelve el resultado en JSON.
 */
export type LogicCall = (name: string, argsJSON: string, withRandom: boolean) => string;

export interface LoadedLogic {
  call: LogicCall;
  /** Conecta la fuente de ctx.random (o null para view y status). */
  setRandom(int: ((n: number) => number) | null): void;
  logs: string[];
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze((o as Record<string, unknown>)[k]);
  }
  return o;
}

/**
 * Un juego importado directo del código fuente (tests rápidos sin bundle, o
 * el host de prueba en el navegador), llamado igual que el host: JSON de ida
 * y vuelta, ctx congelado, ctx.random solo en setup y move.
 */
export function fromGame(game: GameLogic<any, any, any>): LoadedLogic {
  for (const f of ["setup", "move", "view", "status"] as const) {
    if (typeof game?.[f] !== "function") throw new Error("falta la función " + f);
  }
  let rand: ((n: number) => number) | null = null;
  const int = (n: number) => {
    if (typeof n !== "number" || n !== Math.floor(n) || n < 1 || n > 2147483647) throw new Error("random.int(n): n tiene que ser un entero de 1 a 2^31-1");
    if (!rand) throw new Error("ctx.random solo está disponible en setup y move");
    return rand(n);
  };
  const random = Object.freeze({
    int,
    die: (sides = 6) => int(sides) + 1,
    shuffle<T>(items: readonly T[]): T[] {
      const a = Array.prototype.slice.call(items) as T[];
      for (let i = a.length - 1; i > 0; i--) {
        const j = int(i + 1);
        const t = a[i] as T;
        a[i] = a[j] as T;
        a[j] = t;
      }
      return a;
    },
  });
  return {
    call: (name, argsJSON, withRandom) => {
      const a = JSON.parse(argsJSON) as { args: Json[]; ctx: Record<string, unknown> };
      deepFreeze(a.ctx.players);
      deepFreeze(a.ctx.options);
      if (withRandom) a.ctx.random = random;
      const fn = (game as unknown as Record<string, (...x: unknown[]) => unknown>)[name]!;
      let r = fn.apply(game, [...a.args, a.ctx]);
      if (r === undefined) r = null;
      return JSON.stringify(r);
    },
    setRandom: (i) => {
      rand = i;
    },
    logs: [],
  };
}
