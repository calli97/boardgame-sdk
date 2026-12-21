import type { GameLogic, GameStatus, Json, PlayerID } from "@boardgames/protocol";
import type { LoadedLogic } from "./inprocess.js";
import { MatchError, TestMatch, type MatchOptions } from "./match.js";
import { createRandom, type SeededRandom } from "./random.js";

export interface RandomPlayOptions<S extends Json, M extends Json, V extends Json> extends MatchOptions {
  /** Elige una jugada para `player` mirando solo su vista (como un jugador de verdad). */
  choose: (view: V, player: PlayerID, status: GameStatus, rng: SeededRandom) => M;
  /** Tope de jugadas (por si el juego no termina). Por defecto 5000. */
  maxMoves?: number;
  /** Se llama después de cada jugada aceptada (p. ej. checkNoLeaks). */
  after?: (m: TestMatch<S, M, V>) => void;
  /** Reintentos si `choose` propone una jugada inválida. Por defecto 50. */
  retries?: number;
}

/**
 * Juega una partida entera eligiendo jugadas al azar. Sirve para encontrar
 * excepciones, estados inválidos y partidas que no terminan.
 */
export function playRandom<S extends Json, M extends Json, V extends Json>(
  game: GameLogic<S, M, V> | LoadedLogic,
  o: RandomPlayOptions<S, M, V>,
): TestMatch<S, M, V> {
  const m = new TestMatch<S, M, V>(game, o);
  const rng = createRandom("elegir:" + String(o.seed ?? "semilla"));
  const max = o.maxMoves ?? 5000;
  for (let i = 0; i < max; i++) {
    const st = m.status();
    if (st.phase === "over") return m;
    if (st.activePlayers.length === 0) throw new MatchError("la partida no terminó pero nadie puede mover");
    const player = st.activePlayers[rng.int(st.activePlayers.length)]!;
    let ok = false;
    let last = "";
    for (let t = 0; t < (o.retries ?? 50) && !ok; t++) {
      const mv = o.choose(m.view(player), player, st, rng);
      const r = m.move(player, mv);
      ok = r.ok;
      if (!r.ok) last = `${JSON.stringify(mv)}: ${r.error.message}`;
    }
    if (!ok) throw new MatchError(`${player} no encontró una jugada válida (última: ${last})`);
    o.after?.(m);
  }
  throw new MatchError(`la partida no terminó en ${max} jugadas`);
}
