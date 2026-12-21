import { test } from "node:test";
import assert from "node:assert/strict";
import { TestMatch, playRandom } from "@boardgames/testing";
import game, { type Move } from "./game.ts";

test("por turnos y con ganador", () => {
  const m = new TestMatch(game, { players: 3, options: { meta: 10 }, seed: "a" });
  assert.deepEqual(m.active(), ["p1"]);
  m.reject("p2", { type: "tirar" }, "turno");
  m.play("p1", { type: "tirar" });
  assert.deepEqual(m.active(), ["p2"]);
  const r = m.view("p1").last!.roll;
  assert.ok(r >= 1 && r <= 6);
  m.checkDeterministic(game);
});

test("partidas al azar terminan bien", () => {
  for (let seed = 0; seed < 20; seed++) {
    const m = playRandom(game, { players: 2 + (seed % 3), seed, choose: (): Move => ({ type: "tirar" }) });
    const st = m.status();
    assert.equal(st.phase, "over");
  }
});
