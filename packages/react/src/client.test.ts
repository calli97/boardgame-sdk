import { test } from "node:test";
import assert from "node:assert/strict";
import { GameClient, type FrameEnv } from "./client.js";

function env() {
  const sent: any[] = [];
  let handler: ((ev: { source: unknown; data: unknown }) => void) | null = null;
  const parent = { postMessage: (m: unknown) => sent.push(m) };
  const e: FrameEnv = {
    parent,
    addEventListener: (_t, fn) => (handler = fn),
    removeEventListener: () => (handler = null),
  };
  return { e, sent, parent, fromHost: (data: unknown, source: unknown = parent) => handler?.({ source, data }) };
}

const P = "bg/1";

test("manda ready y guarda init y state; descarta estados viejos", () => {
  const t = env();
  const c = new GameClient(t.e);
  assert.deepEqual(t.sent[0], { protocol: P, type: "ready", hostApi: "1" });
  let changes = 0;
  c.subscribe(() => changes++);
  t.fromHost({ protocol: P, type: "init", gameId: "g", gameVersion: "1.0.0", me: "p1", players: [{ id: "p1", name: "A", seat: 0 }], options: { x: 1 }, locale: "es" });
  assert.equal(c.snapshot.ready, true);
  assert.equal(c.snapshot.me, "p1");
  t.fromHost({ protocol: P, type: "state", view: { n: 2 }, status: { phase: "playing", activePlayers: ["p1"] }, seq: 2 });
  t.fromHost({ protocol: P, type: "state", view: { n: 1 }, status: { phase: "playing", activePlayers: ["p1"] }, seq: 1 });
  assert.deepEqual(c.snapshot.view, { n: 2 });
  assert.equal(changes, 2);
});

test("ignora mensajes que no vienen del padre o no son del protocolo", () => {
  const t = env();
  const c = new GameClient(t.e);
  t.fromHost({ protocol: P, type: "init", gameId: "g", players: [] }, { otro: true });
  t.fromHost({ type: "init", gameId: "g", players: [] });
  t.fromHost("hola");
  assert.equal(c.snapshot.ready, false);
});

test("sendMove se resuelve con su moveResult", async () => {
  const t = env();
  const c = new GameClient(t.e, 50);
  const a = c.sendMove({ x: 1 });
  const b = c.sendMove({ x: 2 });
  const [ma, mb] = [t.sent[1], t.sent[2]];
  assert.equal(ma.type, "move");
  assert.notEqual(ma.moveId, mb.moveId);
  assert.match(ma.moveId, /^[A-Za-z0-9_-]{1,64}$/);
  t.fromHost({ protocol: P, type: "moveResult", moveId: mb.moveId, ok: false, error: { code: "no", message: "no podés" } });
  t.fromHost({ protocol: P, type: "moveResult", moveId: ma.moveId, ok: true });
  assert.deepEqual(await a, { ok: true });
  assert.deepEqual(await b, { ok: false, error: { code: "no", message: "no podés" } });
  const slow = await c.sendMove({ x: 3 });
  assert.equal(slow.ok ? "" : slow.error.code, "timeout");
  c.close();
});

test("shown avisa qué estado ya se ve", () => {
  const t = env();
  const c = new GameClient(t.e);
  c.shown(4);
  assert.deepEqual(t.sent[1], { protocol: P, type: "shown", seq: 4 });
});
