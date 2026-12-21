/**
 * @boardgames/testing: probar las reglas sin el host (Node). Ver README.
 */
export { createRandom, type SeededRandom } from "./random.js";
export { TestMatch, MatchError, makePlayers, checkStatus, MAX_STATE_BYTES, type MatchOptions, type MoveOutcome } from "./match.js";
export { checkNoLeaks, findIn } from "./leaks.js";
export { playRandom, type RandomPlayOptions } from "./play.js";
export { loadLogicFile, loadLogicSource, registeredGame, HOST_PRELUDE, HOST_BRIDGE } from "./host.js";
export { fromGame, type LoadedLogic, type LogicCall } from "./inprocess.js";
