/**
 * @boardgames/logic: lo que usa el `logic.js` de un juego. Todo es ES2017 sin
 * APIs de Node ni del navegador: corre en el host con goja.
 */
export { defineGame, LOGIC_GLOBAL, HOST_API } from "@boardgames/protocol";
export type {
  GameLogic, SetupContext, MoveContext, ViewContext, Random,
  GameStatus, Json, MoveError, MoveResult, Player, PlayerID, OptionValues, Manifest, GameOption,
} from "@boardgames/protocol";
export * from "./cards.js";
export * from "./turns.js";
export * from "./util.js";
