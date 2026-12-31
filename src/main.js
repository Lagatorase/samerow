// the front page. Its pictures are the app's own screens, filled with a made-up group
import "./base.js";
import * as v from "./parts.js";

const people = [["you", "You", "MYR", 350], ["mei", "Mei", "SGD", 600], ["linh", "Linh", "VND", 350], ["bea", "Bea", "PHP", 350]];
const demo = (extra = {}) => ({
  title: "HALO:9", place: "Singapore", cur: "SGD", limit: 4, night: null, gone: [], buys: [],
  shows: [{ id: "a", date: "2027-04-17" }, { id: "b", date: "2027-04-18" }],
  cats: [["CAT 1", 348], ["CAT 2", 298], ["CAT 3", 258], ["VIP", 488]].map(([name, price]) => ({ id: name, name, price })),
  people: people.map(([id, name, cur, budget], i) => ({ id, name, cur, budget, nights: { a: true, b: i < 2 }, line: [8214, null, 41090, 112667][i], inAt: null })), ...extra,
});
const rates = { SGD: 1, MYR: 3.1994, PHP: 49.3232 };
const plan = { g: demo(), me: "you" }, line = { g: demo(), me: "you" };
line.g.people[1].inAt = 1;
const done = { g: demo({ buys: [{ id: "x", by: "mei", cat: "CAT 1", show: "a", n: 4, total: 1392, has: ["mei", "you", "linh", "bea"], paid: ["linh"] }] }), me: "you", rates };
const [buy] = v.owed(done.g), label = (t) => `<span class="pill hot">${t}</span>`;

const screens = {
  nights: v.head("HALO:9", v.whereWhen(plan.g)) + v.nights(plan) + `<div class="r">Your budget<span>Up to S$350</span></div><div class="r">Sale opens<span>Fri 12:00</span></div>` + v.nightBar(plan, label("Pick seats")),
  line: `<div class="in"><div class="shout">${v.isIn(line)}</div></div>` + v.buyCard(line) + v.lineRows(line) + v.backupBar(line),
  go: v.goScreen(done, `<span class="pill dark">Who owes what</span>`),
  seats: v.seatHead() + v.seatRows(plan),
  buy: v.buyCard(line) + v.lineRows(line),
  owe: v.oweHead(done, buy) + v.oweRows(done, buy) + v.oweBar(done, buy, label("I've paid")),
  order: v.seatHead() + v.seatRows(plan) + v.seatBar(plan, label("Ticket day")),
  join: v.head("Mei wants you there", "HALO:9, Singapore, 17 and 18 April") + `<div class="fld">What should we call you?<div>Aisyah<u></u></div></div><div class="fld">Prices also shown in<div>Malaysian ringgit</div></div><div class="r">Already in<span>Mei, Linh, Bea</span></div>` + v.bar("No sign-up", "No email or phone number", label("Join")),
  desk: `<div class="desk"><div><p class="small">HALO:9, Singapore</p><div class="shout">${v.isIn(line)}</div>${v.buyCard(line)}</div><div><p class="small">Still in line</p>${v.lineRows(line)}<div class="r dim">If CAT 1 is gone<span>CAT 2, S$298</span></div><div class="r dim">If that's gone too<span>CAT 3, S$258</span></div></div></div>`,
};
for (const el of document.querySelectorAll("[data-demo]")) { el.innerHTML = screens[el.dataset.demo]; el.inert = true; }

// plays the three phone screens in order until someone picks one
const loop = document.querySelector("#loop"), shots = [...loop.querySelectorAll(".scr")], steps = [...document.querySelectorAll(".steps button")];
let at = 0, timer;
const show = (k) => { at = k; shots.forEach((s, i) => s.classList.toggle("on", i === k)); steps.forEach((b, i) => b.setAttribute("aria-pressed", i === k)); };
const pick = (k) => { clearInterval(timer); show(k); };
loop.onclick = () => pick((at + 1) % 3);
steps.forEach((b, k) => { b.onclick = () => pick(k); });
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(() => show((at + 1) % 3), 4200);

// each line in the list brings up its own screen
const lines = [...document.querySelectorAll(".split li button")], sheets = [...document.querySelectorAll(".sheet .scr")];
lines.forEach((b, k) => { b.onclick = () => {
  lines.forEach((o, i) => { o.setAttribute("aria-expanded", i === k); o.nextElementSibling.hidden = i !== k; });
  sheets.forEach((s, i) => s.classList.toggle("on", i === k));
}; });
