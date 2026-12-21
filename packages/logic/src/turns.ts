import type { PlayerID } from "@boardgames/protocol";

/**
 * Siguiente jugador en el orden dado, salteando a los que no están activos
 * (eliminados, ya terminaron…). Devuelve null si no queda ninguno activo.
 * `step` 1 = sentido de las agujas, -1 = al revés.
 */
export function nextPlayer(
  order: readonly PlayerID[],
  current: PlayerID,
  isActive: (id: PlayerID) => boolean = () => true,
  step: 1 | -1 = 1,
): PlayerID | null {
  const n = order.length;
  const i = order.indexOf(current);
  if (i < 0) throw new Error("nextPlayer: " + current + " no está en el orden");
  for (let k = 1; k <= n; k++) {
    const id = order[(((i + step * k) % n) + n) % n]!;
    if (isActive(id)) return id;
  }
  return null;
}

/** Primer jugador activo empezando por `from` (incluido). */
export function firstActive(order: readonly PlayerID[], from: PlayerID, isActive: (id: PlayerID) => boolean): PlayerID | null {
  return isActive(from) ? from : nextPlayer(order, from, isActive);
}

/** Cantidad de jugadores activos. */
export function activeCount(order: readonly PlayerID[], isActive: (id: PlayerID) => boolean): number {
  let n = 0;
  for (const id of order) if (isActive(id)) n++;
  return n;
}

/** Ids de los jugadores en orden de asiento. */
export function seatOrder(players: readonly { id: PlayerID; seat: number }[]): PlayerID[] {
  return players.slice().sort((a, b) => a.seat - b.seat).map((p) => p.id);
}
