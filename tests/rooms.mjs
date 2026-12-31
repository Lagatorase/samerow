// plays a whole ticket day with four people against a running site: node tests/rooms.mjs http://localhost:5220
import assert from "node:assert/strict";

const site = process.argv[2] ?? "http://localhost:5220", ok = (s) => console.log("ok", s);
const call = async (path, data) => { const r = await fetch(site + path, data && { method: "POST", body: typeof data === "string" ? data : JSON.stringify(data) }); return { status: r.status, ...(await r.json()) }; };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const made = await call("/api/groups", { title: "Test Løve 9!", place: "Singapore", cur: "SGD", limit: 4, sale: Date.now() + 60000, shows: [{ date: day(40) }, { date: day(41) }], cats: [{ name: "CAT 1", price: 348 }, { name: "CAT 2", price: 298 }], me: { name: "Mei", cur: "SGD" } });
assert.equal(made.status, 201); assert.match(made.id, /^[a-z0-9]+-[a-z0-9]{12}$/); ok(`group made: ${made.id}`);
const act = (a) => call(`/api/g/${made.id}`, a);

// everyone keeps a live line open
const lines = await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) => {
  const ws = new WebSocket(`${site.replace("http", "ws")}/api/g/${made.id}/live`), x = { ws, g: null, deleted: false, pong: false };
  ws.onmessage = ({ data }) => { if (data === "pong") { x.pong = true; return; } const m = JSON.parse(data); if (m.deleted) x.deleted = true; else x.g = m.g; if (x.g) done(x); };
  ws.onerror = () => fail(new Error("live line failed")); setTimeout(() => fail(new Error("live line too slow")), 10000);
})));
ok("four live lines open");
const all = async (check, what) => { const t = performance.now(); while (!lines.every((x) => check(x))) { if (performance.now() - t > 5000) throw new Error(`not everyone heard: ${what}`); await new Promise((r) => setTimeout(r, 5)); } ok(`${what}, everyone knew within ${Math.round(performance.now() - t)} ms`); };

const joined = await Promise.all(["Linh", "Bea", "Aisyah"].map((name) => act({ do: "join", name, cur: "MYR" })));
assert.equal(new Set(joined.map((x) => x.who)).size, 3);
await all((x) => x.g.people.length === 4, "three friends joined at the same moment");
const show = lines[0].g.shows[0].id, cat = lines[0].g.cats[0].id;
await Promise.all(joined.map((x) => act({ do: "free", who: x.who, show, yes: true })));
await act({ do: "in", who: joined[1].who });
// both press the button together, only one may win
const race = await Promise.all([act({ do: "bought", who: joined[1].who, cat, n: 4 }), act({ do: "bought", who: made.who, cat, n: 4 })]);
assert.deepEqual(race.map((x) => x.status).sort(), [200, 400]); ok(`two people bought at once, second one was told: ${race.find((x) => x.status === 400).error}`);
await all((x) => x.g.buys.length === 1, "stop buying");
lines[0].ws.send("ping"); await new Promise((r) => setTimeout(r, 500)); assert.ok(lines[0].pong); ok("ping answered");

assert.equal((await call("/api/g/nothere-abcdefghjkmn")).status, 404);
assert.equal((await call("/api/groups", "not json")).status, 400);
assert.equal((await act({ do: "join", name: "x".repeat(9000), cur: "SGD" })).status, 400);
ok("bad requests refused");
const rates = await call("/api/rates"); assert.ok(rates.SGD > 1 && rates.SGD < 2 && rates.PHP > 30); ok("exchange rates work");
await act({ do: "delete" }); await all((x) => x.deleted, "group deleted");
assert.equal((await call(`/api/g/${made.id}`)).status, 404); ok("nothing left after deleting");
process.exit(0);
