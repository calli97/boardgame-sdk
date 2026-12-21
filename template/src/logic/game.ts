// Reglas del juego. Corren en el host (goja): nada de Math.random, Date.now,
// red ni timers. La aleatoriedad viene de ctx.random.
import { accept, defineGame, nextPlayer, reject, seatOrder, type PlayerID } from "@boardgames/logic";

export type State = {
  order: PlayerID[];
  turn: PlayerID;
  scores: Record<PlayerID, number>;
  last: { player: PlayerID; roll: number } | null;
  winner: PlayerID | null;
  meta: number;
};

export type Move = { type: "tirar" };

export type View = Omit<State, "order">;

export default defineGame<State, Move, View>({
  setup(ctx) {
    const order = seatOrder(ctx.players);
    const scores: Record<PlayerID, number> = {};
    for (const id of order) scores[id] = 0;
    const meta = typeof ctx.options.meta === "number" ? ctx.options.meta : 20;
    return { order, turn: order[0]!, scores, last: null, winner: null, meta };
  },

  move(s, player, m, ctx) {
    if (s.winner) return reject("terminado", "la partida ya terminó");
    if (player !== s.turn) return reject("turno", "no es tu turno");
    if (!m || m.type !== "tirar") return reject("jugada", "jugada desconocida");
    const roll = ctx.random.die(6);
    const total = s.scores[player]! + roll;
    const scores = { ...s.scores, [player]: total };
    const winner = total >= s.meta ? player : null;
    return accept({ ...s, scores, last: { player, roll }, winner, turn: winner ? s.turn : nextPlayer(s.order, player)! });
  },

  // Este juego no tiene información oculta: todos ven lo mismo.
  view(s) {
    const { order: _order, ...rest } = s;
    return rest;
  },

  status(s) {
    if (s.winner) {
      const others = s.order.filter((p) => p !== s.winner).sort((a, b) => s.scores[b]! - s.scores[a]!);
      return { phase: "over", ranking: [[s.winner], ...others.map((p) => [p])], scores: s.scores };
    }
    return { phase: "playing", activePlayers: [s.turn], label: "Meta: " + s.meta };
  },
});
