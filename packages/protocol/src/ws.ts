import type { GameStatus, Json, MoveError, Player, PlayerID } from "./common.js";
import type { OptionValues } from "./manifest.js";

/**
 * Mensajes WebSocket entre el front del host (navegador) y el servidor Go,
 * en `/ws`. Un socket por pestaña. Todo es JSON con un campo `t` (tipo).
 * Esto es interno del host: los juegos no lo ven, ellos solo hablan por
 * postMessage (iframe.ts). Se publica acá para que el front y el servidor
 * compartan una sola definición.
 *
 * Una sola partida a la vez por host (D-16): hay una única sala.
 */

/** Fases de la sala (doc 03). */
export type RoomPhase = "lobby" | "installing" | "configuring" | "playing" | "results";

export interface Member {
  userId: string;
  name: string;
  role: "admin" | "player" | "guest";
  online: boolean;
}

export interface RoomState {
  phase: RoomPhase;
  members: Member[];
  /** Juego elegido (desde "installing" en adelante). */
  game?: { id: string; name: string; version: string; players: { min: number; max: number } };
  /** Progreso de descarga, 0..1, en "installing". */
  installProgress?: number;
  /** Asientos y opciones (desde "configuring"). */
  seats?: (Player & { userId: string })[];
  options?: OptionValues;
}

// ── cliente → servidor ────────────────────────────────────────

export type ClientMessage =
  | { t: "chat.send"; text: string }
  | { t: "seat.take"; seat: number; color?: string }
  | { t: "seat.leave" }
  // Solo admin:
  | { t: "admin.chooseGame"; repo: string; tag?: string }
  | { t: "admin.setOptions"; options: OptionValues }
  | { t: "admin.start" }
  | { t: "admin.abort" }
  // En partida (lo reenvía el host desde el iframe):
  | { t: "match.move"; moveId: string; move: Json }
  | { t: "ping" };

// ── servidor → cliente ────────────────────────────────────────

export type ServerMessage =
  | { t: "welcome"; you: Member; serverVersion: string }
  | { t: "room"; room: RoomState }
  | { t: "chat"; from: string; text: string; at: string }
  | { t: "match.state"; me: PlayerID | null; view: Json; status: GameStatus; seq: number }
  | { t: "match.moveResult"; moveId: string; ok: boolean; error?: MoveError }
  | { t: "error"; code: string; message: string }
  | { t: "pong" };
