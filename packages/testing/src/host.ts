import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { LOGIC_GLOBAL, type GameLogic } from "@boardgames/protocol";
import type { LoadedLogic, LogicCall } from "./inprocess.js";

// Copias del prelude y el puente de Boardgames-host
// (internal/gameengine/runtime.go). Mantener iguales.
export const HOST_PRELUDE = `(function (g) {
  "use strict";
  var log = g.__hostLog;
  delete g.__hostLog;
  function fmt(args) {
    var out = [];
    for (var i = 0; i < args.length; i++) {
      var a = args[i];
      if (typeof a === "string") { out.push(a); continue; }
      try { out.push(JSON.stringify(a)); } catch (e) { out.push(String(a)); }
    }
    return out.join(" ");
  }
  g.console = {
    log: function () { log("log", fmt(arguments)); },
    info: function () { log("info", fmt(arguments)); },
    warn: function () { log("warn", fmt(arguments)); },
    error: function () { log("error", fmt(arguments)); },
    debug: function () { log("debug", fmt(arguments)); }
  };
  Math.random = function () { throw new Error("Math.random no está permitido: usá ctx.random"); };
  var RealDate = g.Date;
  function HostDate() {
    if (arguments.length === 0) throw new Error("new Date() sin argumentos no está permitido: la lógica tiene que ser determinística");
    var a = Array.prototype.slice.call(arguments);
    return new (Function.prototype.bind.apply(RealDate, [null].concat(a)))();
  }
  HostDate.prototype = RealDate.prototype;
  HostDate.UTC = RealDate.UTC;
  HostDate.parse = RealDate.parse;
  HostDate.now = function () { throw new Error("Date.now no está permitido: la lógica tiene que ser determinística"); };
  g.Date = HostDate;
})(globalThis);`;

export const HOST_BRIDGE = `(function (g) {
  "use strict";
  var game = g.__boardgame__;
  var hostInt = g.__hostInt;
  delete g.__hostInt;
  if (!game || typeof game !== "object") throw new Error("logic.js no registró el juego (falta defineGame)");
  ["setup", "move", "view", "status"].forEach(function (f) {
    if (typeof game[f] !== "function") throw new Error("falta la función " + f);
  });
  function int(n) {
    if (typeof n !== "number" || n !== Math.floor(n) || n < 1 || n > 2147483647) throw new Error("random.int(n): n tiene que ser un entero de 1 a 2^31-1");
    return hostInt(n);
  }
  var random = Object.freeze({
    int: int,
    die: function (sides) {
      if (sides === undefined) sides = 6;
      return int(sides) + 1;
    },
    shuffle: function (items) {
      var a = Array.prototype.slice.call(items);
      for (var i = a.length - 1; i > 0; i--) {
        var j = int(i + 1);
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }
  });
  function deepFreeze(o) {
    if (o && typeof o === "object" && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
    }
    return o;
  }
  return function (name, argsJSON, withRandom) {
    var a = JSON.parse(argsJSON);
    var ctx = a.ctx;
    deepFreeze(ctx.players);
    deepFreeze(ctx.options);
    if (withRandom) ctx.random = random;
    var r = game[name].apply(game, a.args.concat([ctx]));
    if (r === undefined) r = null;
    return JSON.stringify(r);
  };
})(globalThis)`;

/**
 * Carga un logic.js (el bundle que va en el zip) en un contexto aislado de
 * Node con el mismo prelude y el mismo puente que el host: sin Math.random,
 * Date.now ni `new Date()`, con console que solo anota. No es goja: la
 * sintaxis ES2017 la asegura el bundle (ver la plantilla).
 */
export function loadLogicFile(path: string): LoadedLogic {
  return loadLogicSource(readFileSync(path, "utf8"), path);
}

export function loadLogicSource(source: string, filename = "logic.js"): LoadedLogic {
  const logs: string[] = [];
  let rand: ((n: number) => number) | null = null;
  const ctx = createContext({
    __hostLog: (level: string, msg: string) => {
      if (logs.length < 1000) logs.push(level + ": " + msg);
    },
    __hostInt: (n: number) => {
      if (!rand) throw new Error("ctx.random solo está disponible en setup y move");
      return rand(n);
    },
  });
  runInContext(HOST_PRELUDE, ctx, { filename: "prelude.js" });
  runInContext(source, ctx, { filename, timeout: 5000 });
  const call = runInContext(HOST_BRIDGE, ctx, { filename: "bridge.js" }) as LogicCall;
  return {
    call,
    setRandom: (int) => {
      rand = int;
    },
    logs,
  };
}

/** Lee el juego que dejó defineGame en globalThis (si se importó el módulo). */
export function registeredGame(): GameLogic<any, any, any> | undefined {
  return (globalThis as Record<string, unknown>)[LOGIC_GLOBAL] as GameLogic<any, any, any> | undefined;
}
