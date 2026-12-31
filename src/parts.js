// every piece of the app's screens. The front page uses these too, so its pictures are the real thing
import { bestNight, seats, tickets, owed, cash, about } from "./plan.js";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (d, o) => new Date(d).toLocaleDateString("en-GB", { timeZone: "UTC", ...o }).replace(",", "");
export const shortDay = (d) => day(d, { weekday: "short", day: "numeric" });
export const longDay = (d) => day(d, { weekday: "short", day: "numeric", month: "short" });
export const andList = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const nameOf = (g, id) => g.people.find((p) => p.id === id)?.name ?? "Someone";
const called = (g, me, id) => (id === me ? "You" : esc(nameOf(g, id)));

// "17 and 18 April", or full dates when the shows are in different months
export function allDays(g) {
  const d = g.shows.map((s) => s.date), same = new Set(d.map((x) => x.slice(0, 7))).size === 1;
  return same ? `${andList(d.map((x) => day(x, { day: "numeric" })))} ${day(d[0], { month: "long" })}` : andList(d.map((x) => day(x, { day: "numeric", month: "short" })));
}
export const whereWhen = (g) => esc([g.place, allDays(g)].filter(Boolean).join(", "));

const act = (a) => `data-act="${esc(JSON.stringify(a))}"`;
const head = (t, v, tag = "h2") => `<div class="hd"><${tag} class="t">${t}</${tag}>${v ? `<p class="v">${v}</p>` : ""}</div>`;
export const bar = (t, v, button = "") => `<div class="bar"><div>${t}<small>${v}</small></div>${button}</div>`;
const pill = (label, attrs, cls = "hot") => `<button type="button" class="pill ${cls}" ${attrs}>${label}</button>`;

export function nights({ g, me }) {
  const best = bestNight(g);
  const cell = (p, s) => {
    const a = p.nights[s.id], word = a ? "Yes" : a === false ? "No" : "?";
    if (p.id !== me) return `<td>${a ? `<b class="y">Yes</b>` : `<span>${word === "?" ? "Not yet" : word}</span>`}</td>`;
    return `<td><button type="button" class="${a ? "y" : "n"}" aria-pressed="${!!a}" aria-label="You, ${longDay(s.date)}" ${act({ do: "free", show: s.id, yes: !a })}>${word === "?" ? "Tap" : word}</button></td>`;
  };
  const people = [...g.people].sort((a, b) => (b.id === me) - (a.id === me));
  return `<div class="slide"><table class="nights"><tr><td></td>${g.shows.map((s) => `<th scope="col"${best?.show.id === s.id ? ' class="top"' : ""}>${shortDay(s.date)}</th>`).join("")}</tr>
${people.map((p) => `<tr${p.id === me ? ' class="me"' : ""}><th scope="row">${called(g, me, p.id)}</th>${g.shows.map((s) => cell(p, s)).join("")}</tr>`).join("")}</table></div>`;
}

export function nightBar({ g }, button) {
  const b = bestNight(g);
  if (!b) return bar("No night yet", "Tap the nights you can make", button);
  const all = b.going.length === g.people.length, name = day(b.show.date, { weekday: "long" });
  const who = all ? (g.people.length === 1 ? "Share the link to add your friends" : `All ${g.people.length} of you can go`) : `${b.going.length} of ${g.people.length} can go`;
  return bar(b.fixed ? `Going with ${name}` : b.tie ? `${name}, for now` : `${name} wins`, b.tie ? `${who}. It's a tie` : who, button);
}

export function seatRows({ g, me, rates }, edit) {
  const s = seats(g), mine = g.people.find((p) => p.id === me)?.cur ?? g.cur, n = s.going.length;
  const fit = (c) => (c.gone ? "Sold out" : c.over ? `Over budget for ${c.over} of you` : s.unset === n ? "No budgets yet" : s.unset ? `Fits the budgets so far` : n === 1 ? "Fits your budget" : `Fits all ${n} budgets`);
  const row = (c, i, list, no) => {
    const own = about(c.price, g.cur, mine, rates), up = list[i - 1], down = list[i + 1];
    const move = (to, label, sign) => `<button type="button" class="mv" aria-label="Move ${esc(c.name)} ${label}" ${to ? act({ do: "swap", cat: c.id, with: to.id }) : "disabled"}>${sign}</button>`;
    return `<div class="cat${no || c.gone ? " no" : ""}"><i>${no ? "No" : i + 1}</i><div>${esc(c.name)}<small>${fit(c)}</small></div><b>${cash(c.price, g.cur)}${own ? `<small>${own}</small>` : ""}</b>${edit && !no ? `<span class="mvs">${move(up, "up", "▲")}${move(down, "down", "▼")}</span>` : ""}</div>`;
  };
  return s.fits.map((c, i, l) => row(c, i, l, false)).join("") + s.over.map((c, i, l) => row(c, i, l, true)).join("");
}
export const seatHead = () => head("Which seats?", "Put them in the order you'd buy them");
export function seatBar({ g }, button) {
  const s = seats(g);
  if (!s.now) return bar("All sold out", "Nothing left on your list", button);
  return bar(`${esc(s.now.name)} first`, s.tight ? `Over budget for ${s.now.over}, but it's the closest` : s.next ? `${esc(s.next.name)} if it's gone` : "No backup yet", button);
}

// the card for whoever is through the queue
export function buyCard({ g, n }) {
  const t = tickets(g), c = seats(g).now, first = t.buyers.find((b) => b.n);
  if (!c || !first) return "";
  const k = Math.min(Math.max(n || first.n, 1), t.left.length);
  const step = (d, label, sign) => `<button type="button" class="st" data-step="${k + d}" aria-label="${label}"${k + d < 1 || k + d > t.left.length ? " disabled" : ""}>${sign}</button>`;
  return `<div class="buy"><b>${esc(c.name)}, ${longDay(t.show.date)}</b>${cash(Math.round(c.price * k * 100) / 100, g.cur)} for ${k === 1 ? "one" : ["two", "three", "four", "five", "six"][k - 2] ?? k}
<div class="qty">${step(-1, "One ticket fewer", "−")}<i aria-live="polite">${k}</i>${step(1, "One ticket more", "+")}</div>${pill("I got them", act({ do: "bought", who: first.p.id, cat: c.id, n: k }), "solid")}</div>`;
}

export const isIn = ({ g, me }) => {
  const b = tickets(g)?.buyers ?? [], first = b.find((x) => x.n) ?? b[0];
  return first ? (first.p.id === me ? "You're in" : `${esc(first.p.name)} is in`) : "";
};

export function lineRows({ g, me }) {
  const t = tickets(g), first = t?.buyers.find((b) => b.n)?.p.id;
  const rest = g.people.filter((p) => p.id !== first).sort((a, b) => !!b.inAt - !!a.inAt || (a.line ?? Infinity) - (b.line ?? Infinity));
  const says = (p) => {
    const b = t?.buyers.find((x) => x.p.id === p.id);
    return b ? (b.n ? `In, buy ${b.n}` : "In, hold on") : p.line != null ? `${p.line.toLocaleString("en-US")} in line` : t && t.going.includes(p) && !t.left.includes(p) ? "Has a ticket" : "Not in line yet";
  };
  return rest.map((p) => `<div class="r">${called(g, me, p.id)}<span>${says(p)}</span></div>`).join("");
}

export function backupBar({ g }, button) {
  const s = seats(g);
  if (!s.now) return bar("All your seats are gone", "Add more categories, or try the other night");
  return s.next ? bar(`If it's gone, get ${esc(s.next.name)}`, `${cash(s.next.price, g.cur)} each${s.next.over ? "" : ", still in budget"}`, button) : bar(`${esc(s.now.name)} is your last option`, "Add a backup under Plan", button);
}

const caught = (g) => { const b = g.buys.filter((x) => x.show === tickets(g)?.show.id); return andList(b.map((x) => `${esc(nameOf(g, x.by))} got ${x.n} × ${esc(x.cat)}`)); };
export const goScreen = ({ g }, button) => `<div class="shout">${tickets(g).going.length > 1 ? "You're<br>all going" : "You're<br>going"}</div><p>${caught(g)}.<br>Close your tabs and stop buying.</p>${button}`;

export function oweRows({ g, me, rates }, b, edit) {
  return b.parts.filter((x) => !x.own).map((x) => {
    const p = g.people.find((o) => o.id === x.who), own = p ? about(x.sum, g.cur, p.cur, rates) : "";
    const can = edit && (b.by === me || x.who === me);
    return `<div class="cat"><div>${called(g, me, x.who)}<small>${x.paid ? "Marked as paid" : own || "Hasn't paid yet"}</small></div><b class="${x.paid ? "ok" : ""}">${x.paid ? "Paid" : cash(x.sum, g.cur)}</b>${can ? `<button type="button" class="mk" ${act({ do: "paid", buy: b.id, from: x.who, paid: !x.paid })}>${x.paid ? "Undo" : x.who === me ? "I've paid" : "Got it"}</button>` : ""}</div>`;
  }).join("");
}
export const oweHead = ({ g, me }, b) => head("Who owes what", `${b.by === me ? "You" : esc(nameOf(g, b.by))} paid ${cash(b.total, g.cur)} for ${b.n} × ${esc(b.cat)}`);
export const oweBar = ({ g, me }, b, button) => (b.open ? bar(`${cash(b.open, g.cur)} to go`, b.by === me ? "They can pay you however you like" : `Pay ${esc(nameOf(g, b.by))} however you like`, button) : bar("All settled", "Nothing left to pay", button));
export { head, pill, act, nameOf, owed };
