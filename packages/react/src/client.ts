import {
  HOST_API, IFRAME_PROTOCOL, isHostToGame,
  type GameStatus, type HostToGame, type Json, type MoveError, type OptionValues, type Player, type PlayerID,
} from "@boardgames/protocol";

/** Lo que el juego sabe en cada momento. */
export interface GameSnapshot<V = Json> {
  /** Llegó init (ya se sabe quién soy y quiénes juegan). */
  ready: boolean;
  gameId: string;
  gameVersion: string;
  me: PlayerID | null;
  players: Player[];
  options: OptionValues;
  locale: string;
  /** Mi vista (null hasta el primer state). */
  view: V | null;
  status: GameStatus | null;
  seq: number;
}

export type MoveReply = { ok: true } | { ok: false; error: MoveError };

/** window.parent y window, abstraídos para poder probar en Node. */
export interface FrameEnv {
  parent: { postMessage(msg: unknown, targetOrigin: string): void };
  addEventListener(type: "message", fn: (ev: { source: unknown; data: unknown }) => void): void;
  removeEventListener(type: "message", fn: (ev: { source: unknown; data: unknown }) => void): void;
}

const EMPTY: GameSnapshot = {
  ready: false, gameId: "", gameVersion: "", me: null, players: [], options: {}, locale: "es", view: null, status: null, seq: -1,
};

/**
 * Lado juego del protocolo del iframe, sin React. Manda ready, guarda init y
 * state (descarta estados viejos por seq) y resuelve cada sendMove con su
 * moveResult. Solo acepta mensajes de la ventana padre.
 */
export class GameClient<V = Json, M = Json> {
  private snap: GameSnapshot<V> = EMPTY as GameSnapshot<V>;
  private listeners = new Set<() => void>();
  private pending = new Map<string, (r: MoveReply) => void>();
  private counter = 0;
  private readonly onMessage = (ev: { source: unknown; data: unknown }) => {
    if (ev.source !== this.env.parent) return;
    if (!isHostToGame(ev.data)) return;
    this.receive(ev.data as HostToGame<V>);
  };

  constructor(private readonly env: FrameEnv, private readonly timeoutMs = 15000) {
    env.addEventListener("message", this.onMessage);
    this.post({ protocol: IFRAME_PROTOCOL, type: "ready", hostApi: HOST_API });
  }

  private post(m: unknown) {
    // El host está en otro origen (nosotros somos opacos): "*" es la única opción.
    this.env.parent.postMessage(m, "*");
  }

  private receive(m: HostToGame<V>) {
    switch (m.type) {
      case "init":
        this.set({ ...this.snap, ready: true, gameId: m.gameId, gameVersion: m.gameVersion, me: m.me, players: m.players, options: m.options ?? {}, locale: m.locale ?? "es" });
        break;
      case "state":
        if (m.seq < this.snap.seq) return;
        this.set({ ...this.snap, view: m.view, status: m.status, seq: m.seq });
        break;
      case "moveResult": {
        const done = this.pending.get(m.moveId);
        if (!done) return;
        this.pending.delete(m.moveId);
        done(m.ok ? { ok: true } : { ok: false, error: m.error ?? { code: "rechazada", message: "jugada rechazada" } });
        break;
      }
    }
  }

  private set(s: GameSnapshot<V>) {
    this.snap = s;
    this.listeners.forEach((l) => l());
  }

  get snapshot(): GameSnapshot<V> {
    return this.snap;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Propone una jugada. La promesa se resuelve con la respuesta del host (nunca se rechaza). */
  sendMove(move: M): Promise<MoveReply> {
    const moveId = "m" + Date.now().toString(36) + "-" + (++this.counter).toString(36);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(moveId)) resolve({ ok: false, error: { code: "timeout", message: "el host no respondió" } });
      }, this.timeoutMs);
      this.pending.set(moveId, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      this.post({ protocol: IFRAME_PROTOCOL, type: "move", moveId, move });
    });
  }

  /** Pide un alto para el iframe. */
  resize(height: number) {
    this.post({ protocol: IFRAME_PROTOCOL, type: "resize", height: Math.max(0, Math.min(10000, Math.round(height))) });
  }

  /** Avisa que la UI ya muestra el estado `seq`, con las animaciones terminadas. */
  shown(seq: number) {
    this.post({ protocol: IFRAME_PROTOCOL, type: "shown", seq });
  }

  close() {
    this.env.removeEventListener("message", this.onMessage);
    this.listeners.clear();
  }
}
