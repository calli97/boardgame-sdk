import type { GameLogic, GameStatus, Json, MoveError, OptionValues, Player, PlayerID } from "@boardgames/protocol";
import { fromGame, type LoadedLogic } from "./inprocess.js";
import { createRandom, type SeededRandom } from "./random.js";

/** Tope del JSON del estado y de cada vista, igual que el host (1 MiB). */
export const MAX_STATE_BYTES = 1 << 20;

export interface MatchOptions {
  /** Cantidad de jugadores (p1..pn, nombres "Jugador 1"…) o la lista completa. */
  players?: number | Player[];
  options?: OptionValues;
  seed?: string | number;
}

export type MoveOutcome = { ok: true } | { ok: false; error: MoveError };

export class MatchError extends Error {}

/** Arma jugadores p1..pn como los arma el host al empezar. */
export function makePlayers(n: number, colors?: readonly string[]): Player[] {
  const out: Player[] = [];
  for (let i = 0; i < n; i++) {
    const p: Player = { id: "p" + (i + 1), name: "Jugador " + (i + 1), seat: i };
    if (colors && colors[i]) p.color = colors[i]!;
    out.push(p);
  }
  return out;
}

function size(s: string): number {
  return new TextEncoder().encode(s).length;
}

/**
 * Una partida de prueba que llama a la lógica igual que el host: JSON de ida
 * y vuelta en cada llamada, `ctx.random` solo en setup y move, el generador
 * vuelve atrás si una jugada se rechaza, y chequeos de forma de `status`.
 */
export class TestMatch<S extends Json = Json, M extends Json = Json, V extends Json = Json> {
  readonly players: Player[];
  readonly options: OptionValues;
  readonly seed: string;
  readonly random: SeededRandom;
  readonly history: { player: PlayerID; move: M }[] = [];
  private stateJSON: string;
  private logic: LoadedLogic;
  seq = 0;

  constructor(game: GameLogic<S, M, V> | LoadedLogic, o: MatchOptions = {}) {
    this.logic = "call" in game ? game : fromGame(game);
    this.players = typeof o.players === "object" ? o.players : makePlayers(o.players ?? 2);
    this.options = o.options ?? {};
    this.seed = String(o.seed ?? "semilla");
    this.random = createRandom(this.seed);
    this.stateJSON = this.invoke("setup", [], true);
    this.checkSize("estado inicial", this.stateJSON);
  }

  private invoke(name: string, args: Json[], withRandom: boolean): string {
    const ctx = { players: this.players, options: this.options };
    this.logic.setRandom(withRandom ? (n) => this.random.int(n) : null);
    try {
      return this.logic.call(name, JSON.stringify({ args, ctx }), withRandom);
    } finally {
      this.logic.setRandom(null);
    }
  }

  private checkSize(what: string, json: string) {
    if (size(json) > MAX_STATE_BYTES) throw new MatchError(`${what}: el JSON pasa de 1 MiB`);
  }

  /** El estado completo (copia). Solo para tests: la UI nunca lo ve. */
  get state(): S {
    return JSON.parse(this.stateJSON) as S;
  }

  /** Reemplaza el estado (para preparar situaciones puntuales en un test). */
  setState(s: S) {
    this.stateJSON = JSON.stringify(s);
  }

  /** Aplica una jugada como el host. Una excepción de la lógica se propaga. */
  move(player: PlayerID, move: M): MoveOutcome {
    const snap = this.random.snapshot();
    let raw: string;
    try {
      raw = this.invoke("move", [JSON.parse(this.stateJSON), player, move], true);
    } catch (e) {
      this.random.restore(snap);
      throw e;
    }
    const r = JSON.parse(raw) as { ok?: unknown; state?: unknown; error?: { code?: unknown; message?: unknown } } | null;
    if (!r || typeof r !== "object" || typeof r.ok !== "boolean") {
      this.random.restore(snap);
      throw new MatchError("move tiene que devolver {ok: true, state} o {ok: false, error}");
    }
    if (!r.ok) {
      this.random.restore(snap);
      if (!r.error || typeof r.error.code !== "string" || typeof r.error.message !== "string") {
        throw new MatchError("un rechazo tiene que traer error {code, message} con strings");
      }
      return { ok: false, error: { code: r.error.code, message: r.error.message } };
    }
    if (!("state" in r)) throw new MatchError("move aceptó la jugada pero no devolvió state");
    const next = JSON.stringify(r.state === undefined ? null : r.state);
    this.checkSize("estado", next);
    this.stateJSON = next;
    this.seq++;
    this.history.push({ player, move: JSON.parse(JSON.stringify(move)) as M });
    this.status(); // la lógica tiene que poder describir el estado nuevo
    return { ok: true };
  }

  /** Jugada que tiene que ser aceptada (si no, tira error con el mensaje). */
  play(player: PlayerID, move: M): this {
    const r = this.move(player, move);
    if (!r.ok) throw new MatchError(`jugada rechazada de ${player} ${JSON.stringify(move)}: ${r.error.code} ${r.error.message}`);
    return this;
  }

  /** Jugada que tiene que ser rechazada (opcionalmente con ese código). Devuelve el error. */
  reject(player: PlayerID, move: M, code?: string): MoveError {
    const before = this.stateJSON;
    const r = this.move(player, move);
    if (r.ok) throw new MatchError(`se esperaba que rechazara ${JSON.stringify(move)} de ${player}`);
    if (code !== undefined && r.error.code !== code) throw new MatchError(`se esperaba el código ${code} y vino ${r.error.code}`);
    if (this.stateJSON !== before) throw new MatchError("un rechazo cambió el estado");
    return r.error;
  }

  view(viewer: PlayerID | null): V {
    const json = this.invoke("view", [JSON.parse(this.stateJSON), viewer], false);
    this.checkSize("vista", json);
    return JSON.parse(json) as V;
  }

  status(): GameStatus {
    const st = JSON.parse(this.invoke("status", [JSON.parse(this.stateJSON)], false)) as GameStatus;
    checkStatus(st, this.players);
    return st;
  }

  /** Jugadores que pueden mover ahora ([] si terminó). */
  active(): PlayerID[] {
    const st = this.status();
    return st.phase === "playing" ? st.activePlayers : [];
  }

  isOver(): boolean {
    return this.status().phase === "over";
  }

  /** Repite la partida desde cero con la misma semilla y jugadas: tiene que dar lo mismo. */
  checkDeterministic(game: GameLogic<S, M, V> | LoadedLogic) {
    const again = new TestMatch<S, M, V>(game, { players: this.players, options: this.options, seed: this.seed });
    for (const h of this.history) again.play(h.player, h.move);
    if (again.stateJSON !== this.stateJSON) throw new MatchError("la misma semilla y las mismas jugadas dieron otro estado");
  }
}

/** Valida la forma de un GameStatus contra los jugadores. */
export function checkStatus(st: GameStatus, players: readonly Player[]) {
  const ids = new Set(players.map((p) => p.id));
  if (!st || typeof st !== "object") throw new MatchError("status tiene que devolver un objeto");
  if (st.phase === "playing") {
    if (!Array.isArray(st.activePlayers)) throw new MatchError("status playing sin activePlayers");
    for (const p of st.activePlayers) if (!ids.has(p)) throw new MatchError(`activePlayers tiene un jugador que no existe: ${p}`);
  } else if (st.phase === "over") {
    if (!Array.isArray(st.ranking)) throw new MatchError("status over sin ranking");
    const seen = new Set<string>();
    for (const g of st.ranking) {
      if (!Array.isArray(g)) throw new MatchError("ranking es una lista de grupos de jugadores");
      for (const p of g) {
        if (!ids.has(p)) throw new MatchError(`ranking tiene un jugador que no existe: ${p}`);
        if (seen.has(p)) throw new MatchError(`ranking repite a ${p}`);
        seen.add(p);
      }
    }
  } else {
    throw new MatchError(`status.phase inválido: ${JSON.stringify((st as { phase?: unknown }).phase)}`);
  }
}
