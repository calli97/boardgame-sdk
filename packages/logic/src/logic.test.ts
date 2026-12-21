import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeCount, card, cardName, insertAt, isJoker, nextPlayer, nextRank, parseCard, removeAt, replaceAt,
  seatOrder, sortCards, spanishDeck, sum, without, withoutAll,
} from "./index.js";

test("mazo español", () => {
  assert.equal(spanishDeck().length, 48);
  assert.equal(spanishDeck({ size: 40 }).length, 40);
  assert.ok(!spanishDeck({ size: 40 }).some((id) => /^[oceb][89]$/.test(id)));
  const d = spanishDeck({ jokers: 2 });
  assert.equal(d.length, 50);
  assert.deepEqual(d.filter(isJoker), ["J1", "J2"]);
  const two = spanishDeck({ jokers: 2, copies: 2 });
  assert.equal(two.length, 100);
  assert.equal(new Set(two).size, 100);
  assert.ok(two.includes("o1.2") && two.includes("J2.2"));
  assert.throws(() => spanishDeck({ size: 50 as 48 }));
});

test("parseCard y nombres", () => {
  assert.deepEqual(parseCard("e12"), { id: "e12", joker: false, suit: "e", rank: 12, copy: 1 });
  assert.deepEqual(parseCard("b7.2"), { id: "b7.2", joker: false, suit: "b", rank: 7, copy: 2 });
  assert.deepEqual(parseCard("J1"), { id: "J1", joker: true, n: 1, copy: 1 });
  for (const bad of ["", "x1", "o0", "o13", "J3", "o1.9", "oo1"]) assert.equal(parseCard(bad), null, bad);
  assert.throws(() => card("zz"));
  assert.equal(cardName("o1"), "as de oros");
  assert.equal(cardName("c10"), "sota de copas");
  assert.equal(cardName("J2"), "comodín");
  assert.equal(nextRank(7, 40), 10);
  assert.equal(nextRank(7), 8);
  assert.equal(nextRank(12), null);
  assert.deepEqual(sortCards(["J1", "b2", "o12", "o3", "c1"]), ["o3", "o12", "c1", "b2", "J1"]);
});

test("turnos", () => {
  const order = ["p1", "p2", "p3", "p4"];
  const out = new Set(["p2", "p3"]);
  const alive = (id: string) => !out.has(id);
  assert.equal(nextPlayer(order, "p1"), "p2");
  assert.equal(nextPlayer(order, "p1", alive), "p4");
  assert.equal(nextPlayer(order, "p4", alive), "p1");
  assert.equal(nextPlayer(order, "p1", alive, -1), "p4");
  assert.equal(nextPlayer(order, "p1", () => false), null);
  assert.equal(activeCount(order, alive), 2);
  assert.throws(() => nextPlayer(order, "p9"));
  assert.deepEqual(seatOrder([{ id: "b", seat: 1 }, { id: "a", seat: 0 }]), ["a", "b"]);
});

test("ayudas inmutables", () => {
  const a = Object.freeze([1, 2, 3]);
  assert.deepEqual(replaceAt(a, 1, 9), [1, 9, 3]);
  assert.deepEqual(removeAt(a, 0), [2, 3]);
  assert.deepEqual(insertAt(a, 1, 7), [1, 7, 2, 3]);
  assert.deepEqual(without(a, 2), [1, 3]);
  assert.equal(without(a, 5), null);
  assert.deepEqual(withoutAll([1, 2, 2, 3], [2, 3]), [1, 2]);
  assert.equal(withoutAll([1, 2], [2, 2]), null);
  assert.equal(sum(a), 6);
  assert.deepEqual(a, [1, 2, 3]);
});
