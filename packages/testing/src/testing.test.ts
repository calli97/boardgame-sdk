import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameLogic } from "@boardgames/protocol";
import { checkNoLeaks, createRandom, findIn, loadLogicSource, makePlayers, MatchError, playRandom, TestMatch } from "./index.js";

test("random: rangos y errores como el host", () => {
  const r = createRandom("x");
  for (let i = 0; i < 2000; i++) {
    const v = r.int(7);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 7);
    const d = r.die();
    assert.ok(d >= 1 && d <= 6);
  }
  assert.equal(r.int(1), 0);
  for (const bad of [0, -1, 1.5, 2 ** 31, NaN, "3" as unknown as number]) assert.throws(() => r.int(bad), /random.int/);
  r.int(2147483647);
  assert.deepEqual(createRandom("a").shuffle([1, 2, 3, 4]), createRandom("a").shuffle([1, 2, 3, 4]));
  assert.notDeepEqual(createRandom("a").shuffle([...Array(20).keys()]), createRandom("b").shuffle([...Array(20).keys()]));
});

test("random: uniforme (dado y mezcla)", () => {
  const r = createRandom("uniforme");
  const N = 60000;
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < N; i++) counts[r.die() - 1]!++;
  // chi² con 5 grados de libertad: 20.5 ≈ p 0.001
  const chi = counts.reduce((s, c) => s + (c - N / 6) ** 2 / (N / 6), 0);
  assert.ok(chi < 20.5, `dado sesgado: ${counts} chi²=${chi}`);
  const perms = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    const k = r.shuffle(["a", "b", "c"]).join("");
    perms.set(k, (perms.get(k) ?? 0) + 1);
  }
  assert.equal(perms.size, 6);
  const chi2 = [...perms.values()].reduce((s, c) => s + (c - N / 6) ** 2 / (N / 6), 0);
  assert.ok(chi2 < 20.5, `mezcla sesgada: ${[...perms]} chi²=${chi2}`);
  const items = Object.freeze([1, 2, 3]);
  r.shuffle(items); // no muta
  assert.deepEqual(items, [1, 2, 3]);
});

test("random: snapshot y restore", () => {
  const r = createRandom(1);
  r.int(10);
  const s = r.snapshot();
  const a = [r.int(1000), r.int(1000)];
  r.restore(s);
  assert.deepEqual([r.int(1000), r.int(1000)], a);
});

// Juego de prueba: cada jugador tiene una carta secreta; por turnos se suma 1..3 hasta 10.
type S = { total: number; turn: number; secret: Record<string, string>; rolls: number[] };
type M = { add?: number; roll?: boolean };
const game: GameLogic<S, M, any> = {
  setup(ctx) {
    const cards = ctx.random.shuffle(["o1", "c2", "e3", "b4"]);
    const secret: Record<string, string> = {};
    ctx.players.forEach((p, i) => (secret[p.id] = cards[i]!));
    return { total: 0, turn: 0, secret, rolls: [] };
  },
  move(s, player, m, ctx) {
    if (ctx.players[s.turn]!.id !== player) return { ok: false, error: { code: "turno", message: "no es tu turno" } };
    const add = m.roll ? ctx.random.die(3) : m.add;
    if (typeof add !== "number" || add < 1 || add > 3) return { ok: false, error: { code: "bad", message: "de 1 a 3" } };
    return { ok: true, state: { ...s, total: s.total + add, turn: (s.turn + 1) % ctx.players.length, rolls: m.roll ? [...s.rolls, add] : s.rolls } };
  },
  view(s, viewer) {
    return { total: s.total, mine: viewer ? s.secret[viewer] ?? null : null };
  },
  status(s, ctx) {
    if (s.total >= 10) return { phase: "over", ranking: [[ctx.players[(s.turn + ctx.players.length - 1) % ctx.players.length]!.id]] };
    return { phase: "playing", activePlayers: [ctx.players[s.turn]!.id] };
  },
};

test("TestMatch: jugadas, rechazos, vistas y determinismo", () => {
  const m = new TestMatch(game, { players: 3, seed: "s" });
  assert.deepEqual(m.active(), ["p1"]);
  m.reject("p2", { add: 1 }, "turno");
  m.reject("p1", { add: 9 }, "bad");
  const before = m.random.calls;
  m.play("p1", { roll: true });
  assert.equal(m.random.calls, before + 1);
  m.play("p2", { add: 3 }).play("p3", { roll: true });
  assert.equal(m.view("p2").mine, m.state.secret.p2);
  checkNoLeaks(m, (s, p) => [s.secret[p]!]);
  m.checkDeterministic(game);
  assert.throws(() => m.play("p2", { add: 1 }), MatchError);
});

test("checkNoLeaks detecta una filtración", () => {
  const leaky = { ...game, view: (s: S) => ({ total: s.total, all: s.secret }) };
  const m = new TestMatch(leaky, { players: 2 });
  assert.throws(() => checkNoLeaks(m, (s, p) => [s.secret[p]!]), /filtrada/);
  assert.deepEqual(findIn({ a: [{ b: "o1" }], t: "tenés el o1" }, "o1"), ["$.a[0].b", "$.t (texto)"]);
  assert.deepEqual(findIn({ a: ["o10", "o1.2", "xo1", "o1."] }, "o1"), ["$.a[3] (texto)"]);
});

test("playRandom juega hasta el final", () => {
  const m = playRandom(game, {
    players: makePlayers(2),
    seed: 7,
    choose: (_v, _p, _st, rng) => (rng.int(4) === 0 ? { add: 5 } : { add: rng.int(3) + 1 }),
    after: (mm) => checkNoLeaks(mm, (s, p) => [s.secret[p]!]),
  });
  assert.ok(m.isOver());
});

test("logic.js cargado como el host: prelude, defineGame y JSON", () => {
  const src = `
    (function () {
      var g = {
        setup: function (ctx) { return { n: ctx.random.int(100), opt: ctx.options.meta }; },
        move: function (s, p, m, ctx) {
          if (m === "rand") return { ok: true, state: { n: Math.random() } };
          if (m === "now") return { ok: true, state: { n: Date.now() } };
          if (m === "mut") { s.n = -1; return { ok: false, error: { code: "x", message: "x" } }; }
          console.log("jugada", m);
          return { ok: true, state: { n: s.n + 1, opt: s.opt, frozen: Object.isFrozen(ctx.players) } };
        },
        view: function (s, v, ctx) { return { n: s.n, random: typeof ctx.random }; },
        status: function () { return { phase: "playing", activePlayers: ["p1"] }; }
      };
      globalThis.__boardgame__ = g;
    })();`;
  const logic = loadLogicSource(src);
  const m = new TestMatch<any, any, any>(logic, { players: 1, options: { meta: 5 }, seed: "z" });
  assert.equal(m.state.opt, 5);
  assert.throws(() => m.move("p1", "rand"), /Math.random/);
  assert.throws(() => m.move("p1", "now"), /Date.now/);
  m.reject("p1", "mut"); // mutar el estado recibido no lo cambia (va por JSON)
  m.play("p1", 1);
  assert.equal((m.state as { frozen: boolean }).frozen, true);
  assert.equal(m.view(null).random, "undefined");
  assert.deepEqual(logic.logs, ["log: jugada 1"]);
  assert.throws(() => loadLogicSource("var x = 1;", "vacio.js"), /defineGame/);
});
