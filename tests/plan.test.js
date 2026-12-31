import test from "node:test";
import assert from "node:assert/strict";
import { create, change, bestNight, seats, tickets, owed, cash, about, endsAt, Problem } from "../src/plan.js";

const NOW = Date.parse("2027-01-10T04:00:00Z");
const base = { title: "HALO:9", place: "Singapore", cur: "SGD", limit: 4, sale: NOW + 5e8, shows: [{ date: "2027-04-18" }, { date: "2027-04-17" }], cats: [{ name: "CAT 3", price: 258 }, { name: "VIP", price: 488 }, { name: "CAT 1", price: 348 }, { name: "CAT 2", price: 298 }], me: { name: "Mei", cur: "SGD" } };

// a group of four like the one on the front page
function four(extra = {}) {
  let g = create({ ...base, ...extra }, NOW);
  const ids = { Mei: g.people[0].id }, act = (a) => { const r = change(g, a, NOW + g.v); g = r.g; return r; };
  for (const name of ["Linh", "Bea", "Aisyah"]) ids[name] = act({ do: "join", name, cur: "MYR" }).who;
  const [sat, sun] = g.shows.map((s) => s.id);
  for (const name of ["Linh", "Bea", "Aisyah"]) act({ do: "free", who: ids[name], show: sat, yes: true });
  act({ do: "free", who: ids.Aisyah, show: sun, yes: true });
  for (const [name, budget] of [["Linh", 350], ["Bea", 400], ["Aisyah", 350], ["Mei", 600]]) act({ do: "me", who: ids[name], budget });
  return { get g() { return g; }, ids, sat, sun, act, cat: (n) => g.cats.find((c) => c.name === n).id };
}

test("dates are sorted and the dearest seats come first", () => {
  const { g } = four();
  assert.deepEqual(g.shows.map((s) => s.date), ["2027-04-17", "2027-04-18"]);
  assert.deepEqual(g.cats.map((c) => c.name), ["VIP", "CAT 1", "CAT 2", "CAT 3"]);
});

test("the night most people can make wins, and the group can overrule it", () => {
  const x = four();
  assert.equal(bestNight(x.g).show.id, x.sat);
  assert.equal(bestNight(x.g).going.length, 4);
  x.act({ do: "night", show: x.sun });
  assert.equal(bestNight(x.g).going.length, 2);
});

test("seats over anyone's budget drop out of the plan", () => {
  const x = four(), s = seats(x.g);
  assert.deepEqual(s.fits.map((c) => c.name), ["CAT 1", "CAT 2", "CAT 3"]);
  assert.equal(s.over[0].over, 3);
  assert.equal(s.now.name, "CAT 1"); assert.equal(s.next.name, "CAT 2");
});

test("when nothing fits everyone, the closest one is offered", () => {
  const x = four();
  x.act({ do: "me", who: x.ids.Linh, budget: 100 });
  const s = seats(x.g);
  assert.equal(s.tight, true); assert.equal(s.now.name, "CAT 1"); assert.equal(s.now.over, 1);
});

test("sold out seats move everyone to the backup", () => {
  const x = four();
  x.act({ do: "gone", cat: x.cat("CAT 1"), gone: true });
  assert.equal(seats(x.g).now.name, "CAT 2");
  x.act({ do: "gone", cat: x.cat("CAT 1"), gone: false });
  assert.equal(seats(x.g).now.name, "CAT 1");
});

test("only the first person in is told to buy", () => {
  const x = four();
  x.act({ do: "in", who: x.ids.Bea }); x.act({ do: "in", who: x.ids.Mei });
  assert.deepEqual(tickets(x.g).buyers.map((b) => [b.p.name, b.n]), [["Bea", 4], ["Mei", 0]]);
});

test("a low ticket limit is shared between two buyers", () => {
  const x = four({ limit: 3 });
  x.act({ do: "in", who: x.ids.Bea }); x.act({ do: "in", who: x.ids.Mei });
  assert.deepEqual(tickets(x.g).buyers.map((b) => b.n), [3, 1]);
  x.act({ do: "bought", who: x.ids.Bea, cat: x.cat("CAT 1"), n: 3 });
  assert.equal(tickets(x.g).left.length, 1);
  assert.throws(() => x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 2 }), Problem);
});

test("a second purchase after everyone has a ticket is refused", () => {
  const x = four();
  x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 4 });
  assert.equal(tickets(x.g).done, true);
  assert.throws(() => x.act({ do: "bought", who: x.ids.Bea, cat: x.cat("CAT 1"), n: 1 }), /already has a ticket/);
});

test("buying tickets settles the night", () => {
  const x = four();
  x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 4 });
  for (const n of ["Linh", "Bea"]) { x.act({ do: "free", who: x.ids[n], show: x.sat, yes: false }); x.act({ do: "free", who: x.ids[n], show: x.sun, yes: true }); }
  assert.equal(bestNight(x.g).show.id, x.sat);
});

test("shares add up to exactly what was paid", () => {
  const x = four();
  x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 4 });
  x.act({ do: "total", buy: x.g.buys[0].id, total: 1432.03 });
  const [b] = owed(x.g);
  assert.equal(Math.round(b.parts.reduce((s, p) => s + p.sum, 0) * 100), 143203);
  assert.equal(b.parts.filter((p) => p.own).length, 1);
  x.act({ do: "paid", buy: b.id, from: x.ids.Linh, paid: true });
  assert.equal(owed(x.g)[0].parts.find((p) => p.who === x.ids.Linh).paid, true);
  assert.throws(() => x.act({ do: "paid", buy: b.id, from: x.ids.Mei, paid: true }), Problem);
});

test("rupiah is never split into cents", () => {
  const x = four({ cur: "IDR" });
  x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 3 });
  x.act({ do: "total", buy: x.g.buys[0].id, total: 1000 });
  assert.deepEqual(owed(x.g)[0].parts.map((p) => p.sum), [334, 333, 333]);
});

test("someone on a ticket can't be removed by accident", () => {
  const x = four();
  x.act({ do: "bought", who: x.ids.Mei, cat: x.cat("CAT 1"), n: 4 });
  assert.throws(() => x.act({ do: "leave", who: x.ids.Bea }), /Undo that purchase/);
  x.act({ do: "unbuy", buy: x.g.buys[0].id }); x.act({ do: "leave", who: x.ids.Bea });
  assert.equal(x.g.people.length, 3);
});

test("changing the sale time clears the queue but keeps the answers", () => {
  const x = four();
  x.act({ do: "line", who: x.ids.Bea, line: 8214 }); x.act({ do: "gone", cat: x.cat("CAT 1"), gone: true });
  x.act({ ...base, shows: x.g.shows, cats: x.g.cats, sale: NOW + 9e8, do: "details" });
  assert.equal(x.g.people.find((p) => p.id === x.ids.Bea).line, null);
  assert.deepEqual(x.g.gone, []); assert.equal(bestNight(x.g).going.length, 4);
});

test("removing a night clears the answers for it", () => {
  const x = four();
  x.act({ do: "night", show: x.sun });
  x.act({ ...base, sale: x.g.sale, shows: [x.g.shows[0]], cats: x.g.cats, do: "details" });
  assert.equal(x.g.night, null); assert.equal(x.sun in x.g.people[0].nights, false);
});

test("bad input is refused", () => {
  const x = four();
  for (const a of [{ do: "join", name: " ", cur: "SGD" }, { do: "join", name: "mei", cur: "SGD" }, { do: "join", name: "Zed", cur: "XXX" }, { do: "line", who: x.ids.Bea, line: -1 }, { do: "line", who: x.ids.Bea, line: "12x" }, { do: "me", who: "nope", budget: 3 }, { do: "me", who: x.ids.Bea, budget: -5 }, { do: "constructor" }, { do: "bought", who: x.ids.Bea, cat: x.cat("CAT 1"), n: 0 }, {}, { do: "total", buy: "x", total: 3 }]) assert.throws(() => change(x.g, a, NOW), Problem, JSON.stringify(a));
  for (const d of [{ shows: [] }, { cats: [] }, { shows: [{ date: "2020-01-01" }] }, { shows: [{ date: "2027-04-17" }, { date: "2027-04-17" }] }, { cats: [{ name: "A", price: "free" }] }, { limit: 0 }, { cur: "BTC" }, { title: "" }, { sale: "soon" }]) assert.throws(() => create({ ...base, ...d }, NOW), Problem, JSON.stringify(d));
});

test("money is written the way people write it", () => {
  assert.equal(cash(1392, "SGD"), "S$1,392"); assert.equal(cash(358.5, "SGD"), "S$358.50"); assert.equal(cash(688, "MYR"), "RM 688");
  assert.equal(about(348, "SGD", "PHP", { SGD: 1.3, PHP: 64.12 }), "About ₱17,200");
  assert.equal(about(348, "SGD", "SGD", { SGD: 1 }), ""); assert.equal(about(348, "SGD", "PHP", null), "");
});

test("a group is deleted 30 days after its last show", () => {
  assert.equal(new Date(endsAt(four().g)).toISOString().slice(0, 10), "2027-05-19");
});
