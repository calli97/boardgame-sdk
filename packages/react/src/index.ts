import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { GameStatus, Json, MoveError, PlayerID } from "@boardgames/protocol";
import { AnimationQueue, type AnimationOptions, type AnimationPlan, type GameAnimation } from "./animation.js";
import { GameClient, type GameSnapshot, type MoveReply } from "./client.js";

export { GameClient, type GameSnapshot, type MoveReply, type FrameEnv } from "./client.js";
export { AnimationQueue, type AnimationOptions, type AnimationPlan, type AnimationState, type GameAnimation } from "./animation.js";

let shared: GameClient<any, any> | null = null;

/** El cliente único de la página (se crea la primera vez y manda ready). */
export function gameClient<V = Json, M = Json>(): GameClient<V, M> {
  if (!shared) shared = new GameClient(window as unknown as ConstructorParameters<typeof GameClient>[0]);
  return shared as GameClient<V, M>;
}

export interface UseGame<V = Json, M = Json> extends GameSnapshot<V> {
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
export function useGame<V = Json, M = Json>(): UseGame<V, M> {
  const client = gameClient<V, M>();
  const snap = useSyncExternalStore(
    (fn) => client.subscribe(fn),
    () => client.snapshot,
  );
  return useMoves(client, snap);
}

/** Le agrega a un estado lo que hace falta para jugar. */
function useMoves<V, M>(client: GameClient<V, M>, snap: GameSnapshot<V>): UseGame<V, M> {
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

export interface UseAnimatedGame<V = Json, M = Json, E = unknown> extends UseGame<V, M> {
  /** Lo que hay que animar ahora, o null. Al terminar, llamar a `animation.done()`. */
  animation: GameAnimation<V, E> | null;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Como useGame, pero cada jugada (propia o de otro) puede mostrar una
 * animación antes de que se vea su resultado. Mientras dura, `view` y `status`
 * siguen siendo los anteriores y `busy` es true.
 *
 *   const plan = (prev: MiVista, next: MiVista) => prev.fase === "tirar" ? { dado: next.dado } : null;
 *   const g = useAnimatedGame<MiVista, MiJugada, MiEfecto>(plan);
 *   {g.animation && <Dado key={g.animation.id} {...g.animation.effect} onEnd={g.animation.done} />}
 *
 * `plan` y `options` se toman del primer render. No se anima con la pestaña
 * oculta ni si el sistema pide reducir el movimiento.
 */
export function useAnimatedGame<V = Json, M = Json, E = unknown>(plan: AnimationPlan<V, E>, options: AnimationOptions = {}): UseAnimatedGame<V, M, E> {
  const client = gameClient<V, M>();
  const [queue] = useState(
    () => new AnimationQueue<V, E>(client.snapshot, plan, { ...options, skip: () => document.hidden || reducedMotion() || !!options.skip?.() }),
  );
  useEffect(() => {
    const push = () => queue.push(client.snapshot);
    const onHide = () => document.hidden && queue.flush();
    push(); // lo que haya llegado antes de suscribirse
    const off = client.subscribe(push);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onHide);
      queue.flush(); // sin timers sueltos
    };
  }, [client, queue]);
  const st = useSyncExternalStore(
    (fn) => queue.subscribe(fn),
    () => queue.state,
  );
  const { view, seq } = st.shown;
  useEffect(() => {
    if (view !== null) client.shown(seq);
  }, [client, view, seq]);
  const g = useMoves(client, st.shown);
  return { ...g, busy: g.busy || st.animation !== null, animation: st.animation };
}
