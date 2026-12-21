import { useCallback, useState, useSyncExternalStore } from "react";
import type { GameStatus, Json, MoveError, PlayerID } from "@boardgames/protocol";
import { GameClient, type GameSnapshot, type MoveReply } from "./client.js";

export { GameClient, type GameSnapshot, type MoveReply, type FrameEnv } from "./client.js";

let shared: GameClient<any, any> | null = null;

/** El cliente único de la página (se crea la primera vez y manda ready). */
export function gameClient<V extends Json = Json, M extends Json = Json>(): GameClient<V, M> {
  if (!shared) shared = new GameClient(window as unknown as ConstructorParameters<typeof GameClient>[0]);
  return shared as GameClient<V, M>;
}

export interface UseGame<V extends Json, M extends Json> extends GameSnapshot<V> {
  /** Me toca mover (estoy en activePlayers). */
  myTurn: boolean;
  /** Propone una jugada; se resuelve con la respuesta del host. */
  sendMove: (move: M) => Promise<MoveReply>;
  /** Hay una jugada mía esperando respuesta. */
  busy: boolean;
  /** Último error de jugada (se borra con la siguiente jugada). */
  lastError: MoveError | null;
  /** Nombre de un jugador por id. */
  nameOf: (id: PlayerID) => string;
}

/**
 * Estado del juego para la UI. Ejemplo:
 *
 *   const g = useGame<MiVista, MiJugada>();
 *   if (!g.ready || !g.view) return <p>Cargando…</p>;
 *   <button disabled={!g.myTurn} onClick={() => g.sendMove({ tipo: "robar" })}>
 */
export function useGame<V extends Json = Json, M extends Json = Json>(): UseGame<V, M> {
  const client = gameClient<V, M>();
  const snap = useSyncExternalStore(
    (fn) => client.subscribe(fn),
    () => client.snapshot,
  );
  const [busy, setBusy] = useState(0);
  const [lastError, setLastError] = useState<MoveError | null>(null);
  const sendMove = useCallback(
    async (move: M) => {
      setLastError(null);
      setBusy((b) => b + 1);
      try {
        const r = await client.sendMove(move);
        if (!r.ok) setLastError(r.error);
        return r;
      } finally {
        setBusy((b) => b - 1);
      }
    },
    [client],
  );
  const st: GameStatus | null = snap.status;
  const myTurn = !!(snap.me && st && st.phase === "playing" && st.activePlayers.includes(snap.me));
  const nameOf = useCallback((id: PlayerID) => snap.players.find((p) => p.id === id)?.name ?? id, [snap.players]);
  return { ...snap, myTurn, sendMove, busy: busy > 0, lastError, nameOf };
}
