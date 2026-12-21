import type { Json } from "@boardgames/protocol";
import type { GameSnapshot } from "./client.js";

/** Una animación en curso: va del estado que se ve (`prev`) al que se va a mostrar (`next`). */
export interface GameAnimation<V = Json, E = unknown> {
  /** Distinto en cada animación: sirve de `key` en React. */
  id: number;
  /** Lo que devolvió `plan`. */
  effect: E;
  prev: V;
  next: V;
  /** Llamar al terminar: muestra `next` y sigue con la cola. Llamarlo de más no hace nada. */
  done: () => void;
}

/**
 * Compara dos vistas seguidas y dice qué animar, o null para pasar directo a
 * la nueva. Recibe solo vistas: no puede mostrar nada que el jugador no vea.
 */
export type AnimationPlan<V = Json, E = unknown> = (prev: V, next: V) => E | null;

export interface AnimationOptions {
  /** Si `done` no llega en este tiempo, se sigue igual. Por defecto 6000 ms. */
  timeoutMs?: number;
  /** Con más jugadas que estas esperando, se saltean animaciones para ponerse al día. Por defecto 3. */
  maxWaiting?: number;
  /** true = no animar ahora (pestaña oculta, "reducir movimiento"). */
  skip?: () => boolean;
}

export interface AnimationState<V = Json, E = unknown> {
  /** El estado que hay que dibujar. */
  shown: GameSnapshot<V>;
  animation: GameAnimation<V, E> | null;
}

/**
 * Cola de estados, sin React. El host manda el estado nuevo apenas alguien
 * juega; la cola lo retiene mientras dura la animación y lo muestra después.
 * Solo se animan jugadas consecutivas (seq + 1): al entrar, recargar o
 * reconectarse se va directo al último estado.
 */
export class AnimationQueue<V = Json, E = unknown> {
  private st: AnimationState<V, E>;
  private waiting: GameSnapshot<V>[] = [];
  /** Estado al que lleva la animación en curso. */
  private target: GameSnapshot<V> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private counter = 0;
  private listeners = new Set<() => void>();

  constructor(first: GameSnapshot<V>, private readonly plan: AnimationPlan<V, E>, private readonly o: AnimationOptions = {}) {
    this.st = { shown: first, animation: null };
  }

  get state(): AnimationState<V, E> {
    return this.st;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Estado nuevo del host. */
  push(s: GameSnapshot<V>) {
    const last = this.waiting[this.waiting.length - 1];
    if (s === (last ?? this.target ?? this.st.shown)) return;
    // El mismo estado otra vez (p. ej. cambió init): reemplaza al que esperaba.
    if (last && last.seq === s.seq) this.waiting.pop();
    this.waiting.push(s);
    if (!this.st.animation) this.advance();
  }

  /** Corta la animación en curso y muestra el último estado. */
  flush() {
    const last = this.waiting.pop() ?? this.target;
    this.waiting = [];
    if (last) this.show(last, null);
  }

  private advance() {
    let shown = this.target ?? this.st.shown;
    let next: GameSnapshot<V> | undefined;
    while ((next = this.waiting.shift())) {
      const effect = this.effect(shown, next);
      if (effect !== null) {
        const id = ++this.counter;
        this.show(shown, next, { id, effect, prev: shown.view as V, next: next.view as V, done: () => this.finish(id) });
        return;
      }
      shown = next;
    }
    this.show(shown, null);
  }

  private effect(prev: GameSnapshot<V>, next: GameSnapshot<V>): E | null {
    if (prev.view === null || next.view === null || prev.me !== next.me || next.seq !== prev.seq + 1) return null;
    if (this.waiting.length >= (this.o.maxWaiting ?? 3) || this.o.skip?.()) return null;
    try {
      return this.plan(prev.view, next.view) ?? null;
    } catch (e) {
      // Una animación rota no tiene que frenar la partida.
      console.error("plan de animación:", e);
      return null;
    }
  }

  private finish(id: number) {
    if (this.st.animation?.id === id) this.advance();
  }

  private show(shown: GameSnapshot<V>, target: GameSnapshot<V> | null, animation: GameAnimation<V, E> | null = null) {
    clearTimeout(this.timer);
    this.target = target;
    this.st = { shown, animation };
    if (animation) this.timer = setTimeout(animation.done, this.o.timeoutMs ?? 6000);
    this.listeners.forEach((l) => l());
  }
}
