import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ERROR_CODES, HOST_API, IFRAME_PROTOCOL, LOGIC_GLOBAL, defaultOptions, defineGame, isGameToHost, isHostToGame, validateManifest,
  type Manifest,
} from "./index.js";

const chinchon: Manifest = {
  id: "chinchon",
  name: "Chinchón",
  version: "0.1.0",
  hostApi: HOST_API,
  players: { min: 2, max: 6 },
  logic: "logic.js",
  client: "client/index.html",
  options: [
    { id: "puntos", label: "Se juega hasta", type: "int", default: 100, min: 50, max: 200 },
    { id: "comodines", label: "Con comodines", type: "bool", default: true },
  ],
};

test("manifest válido", () => {
  assert.deepEqual(validateManifest(chinchon), []);
  assert.deepEqual(defaultOptions(chinchon), { puntos: 100, comodines: true });
});

test("manifest inválido", () => {
  const errs = validateManifest({ ...chinchon, id: "Chin Chon", hostApi: "9", logic: "../logic.js", players: { min: 3, max: 2 } });
  assert.equal(errs.length, 4, errs.join("\n"));
  assert.ok(validateManifest({ ...chinchon, client: "/etc/passwd" }).some((e) => e.startsWith("client")));
  assert.ok(
    validateManifest({ ...chinchon, options: [{ id: "x", label: "x", type: "choice", default: "c", choices: [{ value: "a", label: "A" }] }] })
      .some((e) => e.includes("choices")),
  );
  assert.deepEqual(validateManifest(null), ["el manifest debe ser un objeto JSON"]);
});

test("mensajes del iframe", () => {
  assert.ok(isGameToHost({ protocol: IFRAME_PROTOCOL, type: "move", moveId: "m1", move: { card: "7E" } }));
  assert.ok(isGameToHost({ protocol: IFRAME_PROTOCOL, type: "ready", hostApi: "1" }));
  assert.ok(!isGameToHost({ protocol: IFRAME_PROTOCOL, type: "move", moveId: "<script>", move: 1 }));
  assert.ok(!isGameToHost({ protocol: "otro", type: "move", moveId: "m1", move: 1 }));
  assert.ok(!isGameToHost({ protocol: IFRAME_PROTOCOL, type: "admin.start" }));
  assert.ok(isGameToHost({ protocol: IFRAME_PROTOCOL, type: "shown", seq: 0 }));
  for (const seq of [-1, 1.5, "1", undefined]) assert.ok(!isGameToHost({ protocol: IFRAME_PROTOCOL, type: "shown", seq }));
  assert.ok(isHostToGame({ protocol: IFRAME_PROTOCOL, type: "state", view: {}, status: { phase: "playing", activePlayers: [] }, seq: 3 }));
  assert.ok(!isHostToGame({ protocol: IFRAME_PROTOCOL, type: "state", seq: 3 }));
});

test("defineGame registra la global que lee el host", () => {
  const g = defineGame<{ n: number }, number, { n: number }>({
    setup: () => ({ n: 0 }),
    move: (s, _p, m) => (m > 0 ? { ok: true, state: { n: s.n + m } } : { ok: false, error: { code: "neg", message: "tiene que ser positivo" } }),
    view: (s) => s,
    status: (s, ctx) => (s.n >= 10 ? { phase: "over", ranking: [ctx.players.map((p) => p.id)] } : { phase: "playing", activePlayers: [] }),
  });
  assert.equal((globalThis as Record<string, unknown>)[LOGIC_GLOBAL], g);
  const ctx = { players: [], options: {} };
  const r = g.move({ n: 0 }, "p1", -1, { ...ctx, random: { int: () => 0, die: () => 1, shuffle: (x) => [...x] } });
  assert.equal(r.ok, false);
});

test("códigos de error: sin repetidos e incluye new_author", () => {
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length);
  assert.ok(ERROR_CODES.includes("new_author"));
});
