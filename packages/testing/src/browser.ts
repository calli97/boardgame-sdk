/** Lo de @boardgames/testing que anda también en el navegador (sin node:vm ni node:fs). */
export { createRandom, type SeededRandom } from "./random.js";
export { TestMatch, MatchError, makePlayers, checkStatus, type MatchOptions, type MoveOutcome } from "./match.js";
export { fromGame, type LoadedLogic, type LogicCall } from "./inprocess.js";
