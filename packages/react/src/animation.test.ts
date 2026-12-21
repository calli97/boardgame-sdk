import { test } from "node:test";
import assert from "node:assert/strict";
import { AnimationQueue, type AnimationOptions } from "./animation.js";
import type { GameSnapshot } from "./client.js";

type V = { n: number };
const snap = (seq: number, me = "p1"): GameSnapshot<V> => ({
  ready: true, gameId: "g", gameVersion: "1", me, players: [], options: {}, locale: "es",
  view: { n: seq }, status: { phase: "playing", activePlayers: ["p1"] }, seq,
});
const queue = (o?: AnimationOptions, first = snap(0)) =>
  new AnimationQueue<V, string>(first, (a, b) => (b.n === 99 ? null : `${a.n}>${b.n}`), o);

test("retiene el estado nuevo hasta done y pone en fila las jugadas seguidas", () => {
  const q = queue();
  q.push(snap(1));
  q.push(snap(2));
  assert.equal(q.state.shown.seq, 0);
  assert.equal(q.state.animation?.effect, "0>1");
  const first = q.state.animation!;
  first.done();
  assert.equal(q.state.shown.seq, 1);
  assert.equal(q.state.animation?.effect, "1>2");
  first.done(); // repetido: no corta la siguiente
  assert.equal(q.state.animation?.effect, "1>2");
  q.state.animation!.done();
  assert.equal(q.state.shown.seq, 2);
  assert.equal(q.state.animation, null);
});

test("no anima el primer estado, los saltos de seq ni el mismo seq", () => {
  const q = queue({}, { ...snap(-1), view: null });
  q.push(snap(0));
  assert.equal(q.state.shown.seq, 0);
  q.push(snap(5));
  assert.equal(q.state.shown.seq, 5);
  q.push(snap(5, "p2"));
  assert.equal(q.state.shown.me, "p2");
  assert.equal(q.state.animation, null);
});

test("un cambio de jugador espera a que termine la animación", () => {
  const q = queue();
  q.push(snap(1));
  q.push(snap(1, "p2"));
  assert.equal(q.state.shown.me, "p1");
  q.state.animation!.done();
  assert.equal(q.state.shown.me, "p2");
  assert.equal(q.state.animation, null);
});

test("skip, muchas jugadas en espera y errores del plan pasan directo", () => {
  const a = queue({ skip: () => true });
  a.push(snap(1));
  assert.equal(a.state.shown.seq, 1);

  const b = queue({ maxWaiting: 2 });
  for (let i = 1; i <= 5; i++) b.push(snap(i));
  b.state.animation!.done(); // esperan 2..5: se saltea hasta que quedan pocas
  assert.equal(b.state.shown.seq, 3);
  assert.equal(b.state.animation?.effect, "3>4");
  b.flush();
  assert.equal(b.state.shown.seq, 5);
  assert.equal(b.state.animation, null);

  const err = console.error;
  console.error = () => {};
  const c = new AnimationQueue<V, string>(snap(0), () => { throw new Error("roto"); });
  c.push(snap(1));
  console.error = err;
  assert.equal(c.state.shown.seq, 1);
});

test("si done no llega, sigue por timeout", async () => {
  const q = queue({ timeoutMs: 10 });
  q.push(snap(1));
  assert.equal(q.state.shown.seq, 0);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(q.state.shown.seq, 1);
});
