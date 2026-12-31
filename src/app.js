// the group's own pages: make one, join one, plan, ticket day and money
import "./base.js";
import * as v from "./parts.js";
import { bestNight, seats, tickets, owed, cash, about, MAX, CURRENCIES } from "./plan.js";
import { saleTime, countdown, toBox, guessCurrency, CURRENCY_NAMES } from "./when.js";
import { toNumber, readPrices } from "./poster.js";

const $ = (s) => document.querySelector(s), { esc, pill, act, bar } = v;
const app = $("#app"), id = location.pathname.match(/^\/g\/([a-z0-9-]+)\/?$/)?.[1];

// which groups this device is in. Private windows can refuse storage, the page still works then
const box = (() => { try { return JSON.parse(localStorage.samerow) ?? {}; } catch { return {}; } })();
box.groups ??= {};
const keep = () => { try { localStorage.samerow = JSON.stringify(box); } catch { /* not remembered */ } };

let g = null, rates = null, tab = null, count = null, busy = false, editing = false, draft = null, reading = null, alerts = false, missing = "";
let me = box.groups[id]?.who;
const inGroup = () => g?.people.some((p) => p.id === me);
const ctx = () => ({ g, me, rates, n: count });

let toastTimer;
function toast(s) { $("#toast").textContent = s; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("#toast").textContent = ""; }, 5000); }

async function call(path, data) {
  let r, x;
  try { r = await fetch(path, data && { method: "POST", body: JSON.stringify(data) }); x = await r.json(); } catch { throw new Error("No connection. Check your internet and try again"); }
  if (!r.ok) throw Object.assign(new Error(x.error ?? "That didn't work. Try again"), { status: r.status });
  return x;
}

// sends one change, then shows what the server says is true
async function send(a) {
  if (busy) return null;
  busy = true;
  try { const x = await call(`/api/g/${id}`, a); $("#toast").textContent = ""; if (x.deleted) gone(); else take(x.g); return x; } catch (e) { if (e.status === 404) gone(); else toast(e.message); return null; } finally { busy = false; }
}

// ---- staying in step with the group ----
function take(next) {
  if (missing || (g && next.v < g.v)) return; // an older answer that arrived late
  const old = g; g = next;
  if (old) news(old); else tab = startTab();
  if (!old || old.gone.length !== g.gone.length || old.buys.length !== g.buys.length) count = null;
  if (inGroup()) { box.groups[id] = { who: me, title: g.title }; keep(); }
  render();
}
const startTab = () => (g.buys.length && tickets(g)?.done ? "money" : g.sale && g.sale - Date.now() < 3600000 && Date.now() - g.sale < 86400000 ? "line" : "plan");

function news(old) {
  const fresh = g.buys.filter((b) => !old.buys.some((o) => o.id === b.id));
  if (!fresh.length) return;
  tab = "line";
  if (fresh.every((b) => b.by === me)) return;
  const done = tickets(g)?.done, who = v.nameOf(g, fresh[0].by), left = tickets(g)?.left.length;
  shout(done ? "Stop buying" : `${who} got ${fresh[0].n}`, done ? `${who} got ${fresh[0].n}. You're all going.` : `${left} more to get.`);
}

// a sound, a flashing tab title and, on computers, a notification
let sound, flash;
function shout(title, text) {
  navigator.vibrate?.([200, 100, 200]);
  if (alerts && sound) for (const [at, hz] of [[0, 660], [0.18, 880], [0.36, 1100]]) {
    const o = sound.createOscillator(), vol = sound.createGain(), t = sound.currentTime + at;
    o.frequency.value = hz; vol.gain.setValueAtTime(0.25, t); vol.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(vol).connect(sound.destination); o.start(t); o.stop(t + 0.3);
  }
  if (document.hidden) {
    clearInterval(flash); let on = false;
    flash = setInterval(() => { on = !on; document.title = on ? title.toUpperCase() : text; }, 1000);
    document.title = title.toUpperCase();
    try { if (alerts && Notification.permission === "granted") new Notification(title, { body: text, icon: "/icon.svg", requireInteraction: true }).onclick = () => window.focus(); } catch { /* phones don't allow this */ }
  }
}

let ws, wait = 1000, asked = false, retry;
function connect() {
  if (missing || (ws && ws.readyState < 2)) return;
  clearTimeout(retry);
  const s = ws = new WebSocket(`${location.origin.replace("http", "ws")}/api/g/${id}/live`);
  s.onopen = () => { wait = 1000; asked = false; $("#net").textContent = ""; };
  s.onmessage = ({ data }) => {
    asked = false; // any message proves the line works
    if (data === "pong") return;
    const x = JSON.parse(data);
    if (x.deleted) gone(); else take(x.g);
  };
  s.onclose = () => {
    if (ws !== s || missing) return;
    if (g) $("#net").textContent = "Reconnecting";
    // the page still loads and checks for a deleted group when the live line can't open
    retry = setTimeout(async () => { try { take((await call(`/api/g/${id}`)).g); } catch (e) { if (e.status === 404) return gone(); if (!g) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } } connect(); }, wait);
    wait = Math.min(wait * 2, 15000);
  };
}
// a phone that slept can hold a dead line without noticing. A question still unanswered at the next check means it's dead.
// Counting seconds instead would go wrong in hidden tabs, where this only runs once a minute
const ask = () => { asked = true; ws.send("ping"); };
setInterval(() => {
  if (ws?.readyState !== 1) return;
  if (!asked) return ask();
  const s = ws; ws = null; s.close(); $("#net").textContent = "Reconnecting"; connect();
}, 20000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !id) return;
  clearInterval(flash); name();
  if (ws?.readyState === 1) { if (!asked) ask(); } else { wait = 1000; connect(); }
});
addEventListener("online", () => id && connect());

function gone() {
  missing = "gone"; delete box.groups[id]; keep(); ws?.close(); g = null; $("#share").hidden = true;
  app.innerHTML = `<div class="wait"><h2>This group isn't here</h2><p style="margin:10px 0 24px">The link may be wrong, or the group was deleted.</p><a class="pill hot" href="/new">Start a group</a></div>`;
}

// ---- screens ----
const choose = (list, now, name) => list.map(([k, t]) => `<option value="${k}"${k === now ? " selected" : ""}>${esc(t)}</option>`).join("");
const currencies = (now) => choose(CURRENCIES.map((c) => [c, CURRENCY_NAMES[c]]), now);
const myself = () => g.people.find((p) => p.id === me);
const opens = () => (g.sale ? `Sale opens ${saleTime(g.sale)}, your time` : "No sale time yet");

function joinPage() {
  const all = g.people.map((p) => p.name);
  return `<form class="make" data-form="join"><h1>${esc(all[0])} wants you there</h1><p>${esc(g.title)}, ${v.whereWhen(g)}</p>
<fieldset><label class="f">What should we call you?<input name="name" data-keep="join" maxlength="${MAX.name}" autocomplete="nickname" value="${esc(box.name ?? "")}" required></label>
<label class="f">Prices also shown in<select name="cur">${currencies(box.cur ?? guessCurrency())}</select></label>
<button class="pill hot send" style="margin-top:8px">Join</button><p class="note" style="margin-top:12px">No sign-up, no email and no phone number.</p></fieldset>
<fieldset><legend>Already in? Tap your name</legend><div class="names">${g.people.map((p) => pill(esc(p.name), `data-be="${p.id}"`, "")).join("")}</div></fieldset></form>`;
}

function planPage() {
  const p = myself(), own = p.budget && about(p.budget, g.cur, p.cur, rates), night = bestNight(g);
  const last = seats(g);
  return `${g.people.length === 1 ? `<div class="share"><div><b>Now send the link to your friends</b>They open it, type a nickname and they're in.</div>${pill("Share link", 'data-go="share"', "dark")}</div>` : ""}
<div class="cols"><section class="card">${v.head("Which nights?", "Tap the ones you can make")}${v.nights(ctx())}
<div class="r"><label for="budget">Your budget per ticket<small>${own || (p.budget ? "" : "Everyone sees this")}</small></label><input id="budget" data-keep="budget" data-set="budget" inputmode="decimal" maxlength="14" placeholder="${v.esc(cash(last.fits[0]?.price ?? g.cats[0].price, g.cur))}" value="${p.budget ? esc(cash(p.budget, g.cur)) : ""}"></div>
${g.shows.length > 1 ? `<div class="r"><label for="night">Go with</label><select id="night" data-keep="night" data-set="night">${choose([["", "Most votes"], ...g.shows.map((s) => [s.id, v.longDay(s.date)])], g.night ?? "")}</select></div>` : ""}
<div class="r">Sale opens<span>${g.sale ? `${saleTime(g.sale)}, your time` : `<button type="button" class="link" data-go="edit">Add the time</button>`}</span></div>${v.nightBar(ctx())}</section>
<section class="card">${v.seatHead()}${v.seatRows(ctx(), true)}${v.seatBar(ctx(), night ? pill("Ticket day", 'data-tab="line"') : "")}</section></div>
<details class="set" data-keep="set"><summary>Group settings</summary>
<div class="r"><label for="cur">Also show prices in</label><select id="cur" data-keep="cur" data-set="cur">${currencies(p.cur)}</select></div>
${g.people.map((o) => `<div class="r">${esc(o.name)}${o.id === me ? " (you)" : ""}<button type="button" class="link" data-sure="${o.id === me ? "Leave this group?" : `Remove ${esc(o.name)}?`}" ${act({ do: "leave", who: o.id })}>${o.id === me ? "Leave" : "Remove"}</button></div>`).join("")}
<div class="r">Delete everything for everyone<button type="button" class="link" data-sure="Delete it for good?" ${act({ do: "delete" })}>Delete group</button></div></details>`;
}

function linePage() {
  const t = tickets(g), x = ctx();
  if (!t) return `<div class="wait"><h2>Pick a night first</h2><p style="margin:10px 0 24px">Someone needs to say yes to at least one night.</p>${pill("Back to the plan", 'data-tab="plan"')}</div>`;
  const latest = g.buys.at(-1), undo = latest ? `<button type="button" class="link" data-sure="Undo this purchase?" ${act({ do: "unbuy", buy: latest.id })}>Undo ${esc(v.nameOf(g, latest.by))}'s tickets</button>` : "";
  if (t.done && latest) return `<section class="go flood">${v.goScreen(x, pill("Who owes what", 'data-tab="money"', "dark"))}${undo}</section>`;
  const s = seats(g), first = t.buyers.find((b) => b.n), mine = t.buyers.find((b) => b.p.id === me), p = myself(), left = g.sale ? g.sale - Date.now() : 0;
  const top = first ? v.isIn(x) : left > 0 ? `<span id="tick">${countdown(left)}</span>` : "Nobody's in yet";
  const under = first ? (mine && !mine.n ? `You're in too. Hold on, ${esc(first.p.name)} is buying for everyone.` : first.p.id === me ? `Buy these on the ticket site, then tap the button.` : "") : left > 0 ? `until the sale opens, ${saleTime(g.sale)} your time` : "The first one through sees what to buy here.";
  const sold = s.fits.concat(s.over).filter((c) => c.gone);
  return `<div class="live"><section><p class="small">${esc(g.title)}, ${v.longDay(t.show.date)}. ${t.left.length} ${t.left.length === 1 ? "ticket" : "tickets"} to get</p><div class="shout">${top}</div>
${under ? `<p class="note">${under}</p>` : ""}${v.buyCard(x).replace("I got them", first?.p.id === me ? "I got them" : `${esc(first?.p.name ?? "")} got them`)}
<div class="card">${v.backupBar(x, s.now && (first || left <= 0) ? pill(`${esc(s.now.name)} is gone`, act({ do: "gone", cat: s.now.id, gone: true }), "") : "")}</div>
${sold.map((c) => `<div class="r dim">${esc(c.name)} is sold out<button type="button" class="link" ${act({ do: "gone", cat: c.id, gone: false })}>Undo</button></div>`).join("")}</section>
<section>${mine ? `<button type="button" class="pill wide" ${act({ do: "out" })}>I lost my spot</button>` : `<form data-form="line"><label for="ahead">People ahead of you in the queue</label><div class="mine"><input id="ahead" name="line" data-keep="line" inputmode="numeric" maxlength="10" placeholder="8,214" value="${p.line?.toLocaleString("en-US") ?? ""}"><button class="pill">Save</button></div></form>${pill("I'm in", act({ do: "in" }), "hot wide")}`}
<p class="small" style="margin-top:28px">${first ? "Still in line" : "Your group"}</p>${v.lineRows(x)}${undo ? `<div class="r dim">${g.buys.map((b) => `${esc(v.nameOf(g, b.by))} got ${b.n} × ${esc(b.cat)}`).join("<br>")}${undo}</div>` : ""}
<div class="r"><div>${alerts ? "Alerts are on" : "Get a sound when someone buys"}<small class="small" style="display:block;font-size:14px">Phones pause hidden tabs, so look here before you pay.</small></div>${alerts ? "" : pill("Turn on", 'data-go="alerts"', "")}</div></section></div>`;
}

function moneyPage() {
  const x = ctx(), all = owed(g);
  if (!all.length) return `<div class="wait"><h2>Nothing to split yet</h2><p style="margin-top:10px">When someone buys, this shows who owes them what.</p></div>`;
  return `<div class="cols">${all.map((b) => {
    const mine = b.parts.find((o) => o.who === me && !o.own);
    return `<section class="card">${v.oweHead(x, b)}${v.oweRows(x, b, true)}<div class="r"><label for="t${b.id}">Total paid<small>Add the booking fees</small></label><input id="t${b.id}" data-keep="t${b.id}" data-set="total" data-buy="${b.id}" inputmode="decimal" maxlength="16" value="${esc(cash(b.total, g.cur))}"></div>${v.oweBar(x, b, mine && !mine.paid ? `<b>You owe ${cash(mine.sum, g.cur)}</b>` : "")}</section>`;
  }).join("")}</div>`;
}

const PAGES = { plan: ["Plan", planPage], line: ["Ticket day", linePage], money: ["Money", moneyPage] };
function groupPage() {
  return `<div class="title"><div><h1>${esc(g.title)}</h1><p>${v.whereWhen(g)}</p></div><button type="button" class="link" data-go="edit">Change dates or prices</button></div>
<nav class="tabs" aria-label="Group pages">${Object.entries(PAGES).map(([k, [t]]) => `<button type="button" data-tab="${k}" aria-current="${k === tab}">${t}</button>`).join("")}</nav>${PAGES[tab][1]()}`;
}

// ---- the form for a new group, and for changing one ----
const blank = () => ({ title: "", place: "", cur: box.cur ?? guessCurrency(), limit: 4, sale: "", shows: [{ date: "" }], cats: [{ name: "CAT 1", price: "" }, { name: "CAT 2", price: "" }], name: box.name ?? "", mycur: box.cur ?? guessCurrency() });
function makePage() {
  const d = draft, f = (k, label, more = "") => `<label class="f">${label}<input data-f="${k}" data-keep="${k}" value="${esc(d[k])}" ${more}></label>`;
  const today = toBox(Date.now()).slice(0, 10), others = Object.entries(box.groups);
  return `<form class="make" data-form="make"><h1>${id ? "Change the details" : "Start a group"}</h1><p>${id ? "Your friends see the changes straight away." : "It takes about a minute. You can change everything later."}</p>
<fieldset><legend>The show</legend>${f("title", "Artist or concert", `maxlength="${MAX.title}" required`)}${f("place", "City or venue", `maxlength="${MAX.title}"`)}
<span class="f" style="margin:0 0 6px">Show dates</span>${d.shows.map((s, i) => `<div class="line"><input type="date" aria-label="Show date ${i + 1}" data-list="shows" data-i="${i}" data-f="date" data-keep="d${i}" value="${s.date}" ${id ? "" : `min="${today}"`} required><button type="button" class="x" data-drop="shows" data-i="${i}" aria-label="Remove date ${i + 1}"${d.shows.length < 2 ? " disabled" : ""}>×</button></div>`).join("")}${d.shows.length < MAX.shows ? `<button type="button" class="link" data-add="shows">Add another date</button>` : ""}</fieldset>
<fieldset><legend>The ticket sale</legend>${f("sale", "Sale opens, in your own time", 'type="datetime-local"')}${f("limit", "Most tickets one person can buy", 'type="number" min="1" max="20" inputmode="numeric" required')}</fieldset>
<fieldset><legend>Seats and prices</legend>${reading ? `<div class="poster" role="status">${esc(reading.text)}<progress max="1"${reading.part == null ? "" : ` value="${reading.part}"`}></progress></div>` : `<div class="poster">Got the price poster? Its photo is read on this device and never uploaded. The first time needs a 46 MB download, so use Wi-Fi if you can.<br><label class="pill" for="photo" tabindex="0">Read a poster</label><input type="file" id="photo" accept="image/*" hidden></div>`}
<label class="f">Prices are in<select data-f="cur" data-keep="cur">${currencies(d.cur)}</select></label>
${d.cats.map((c, i) => `<div class="line cats"><input aria-label="Category ${i + 1}" placeholder="CAT ${i + 1}" data-list="cats" data-i="${i}" data-f="name" data-keep="n${i}" maxlength="${MAX.name}" value="${esc(c.name)}" required><input aria-label="Price of category ${i + 1}" placeholder="Price" inputmode="decimal" data-list="cats" data-i="${i}" data-f="price" data-keep="p${i}" maxlength="14" value="${esc(c.price)}" required><button type="button" class="x" data-drop="cats" data-i="${i}" aria-label="Remove category ${i + 1}"${d.cats.length < 2 ? " disabled" : ""}>×</button></div>`).join("")}${d.cats.length < MAX.cats ? `<button type="button" class="link" data-add="cats">Add another category</button>` : ""}</fieldset>
${id ? "" : `<fieldset><legend>You</legend>${f("name", "Your nickname", `maxlength="${MAX.name}" autocomplete="nickname" required`)}<label class="f">Prices also shown in<select data-f="mycur" data-keep="mycur">${currencies(d.mycur)}</select></label></fieldset>`}
<button class="pill hot send">${id ? "Save changes" : "Make the group"}</button>${id ? `<button type="button" class="link" data-go="cancel">Cancel</button>` : ""}
${!id && others.length ? `<fieldset><legend>Your groups</legend>${others.map(([k, o]) => `<a class="link" style="display:block" href="/g/${esc(k)}">${esc(o.title)}</a>`).join("")}</fieldset>` : ""}</form>`;
}

// price boxes accept what people type, like "S$1,088" or "3.500.000"
const typed = (s) => toNumber(String(s).replace(/^[^\d]+|[^\d]+$/g, ""));
async function saveDraft() {
  const d = draft, info = { title: d.title, place: d.place, cur: d.cur, limit: Number(d.limit), sale: d.sale ? new Date(d.sale).getTime() : null, shows: d.shows, cats: d.cats.map((c) => ({ ...c, price: typed(c.price) })) };
  if (id) { if (await send({ do: "details", ...info })) { editing = false; draft = null; render(); scrollTo(0, 0); } return; }
  if (busy) return;
  busy = true;
  try {
    const x = await call("/api/groups", { ...info, me: { name: d.name, cur: d.mycur } });
    box.name = d.name; box.cur = d.mycur; box.groups[x.id] = { who: x.who, title: d.title }; keep();
    location.href = `/g/${x.id}`;
  } catch (e) { toast(e.message); busy = false; }
}

async function readPoster(file) {
  const { openPhoto, readPhoto, ReadError } = await import("./reader/client.js");
  const say = (text, part) => { reading = { text, part }; render(); };
  say("Opening the photo");
  try {
    const { items } = await readPhoto(await openPhoto(file), "en", (s) => (s.step === "download" ? say("Getting the reader, only needed once", s.got / s.total) : say(s.step === "start" ? "Starting the reader" : "Reading the poster")));
    const found = readPrices(items);
    reading = null;
    if (found.cats.length) {
      draft.cats = found.cats.map((c) => ({ name: c.name, price: c.price.toLocaleString("en-US") }));
      if (found.cur) draft.cur = found.cur;
      toast(`Found ${found.cats.length} ${found.cats.length === 1 ? "price" : "prices"}. Check them against the poster`);
    } else toast("No prices found. Try a straight, close-up photo, or type them in");
  } catch (e) {
    reading = null;
    const why = e instanceof ReadError ? e.message : "";
    if (why === "replaced") return;
    toast(why === "open" ? "That photo couldn't be opened. Try a JPG or PNG" : why === "download" ? "The reader didn't finish downloading. Try again on Wi-Fi" : "The poster couldn't be read here. Type the prices in instead");
  }
  render();
}

// ---- drawing the page without losing what someone is typing ----
let held = false, later = false;
function render() {
  // a tap that is halfway through must land on the button it started on
  if (held) { later = true; return; }
  const a = document.activeElement, inside = app.contains(a), key = inside && a.dataset.keep, spots = "button,input,select,a,summary,label[tabindex]";
  const old = key && { value: a.value, from: a.selectionStart, to: a.selectionEnd, typed: a.matches("input:not([type=file])") && a.value !== a.defaultValue };
  const place = inside && !key ? [...app.querySelectorAll(spots)].indexOf(a) : -1, open = app.querySelector("details")?.open;
  const page = !id || editing ? makePage : inGroup() ? groupPage : joinPage;
  app.innerHTML = page();
  $("#share").hidden = !g || !inGroup();
  if (open && app.querySelector("details")) app.querySelector("details").open = true;
  const el = key ? app.querySelector(`[data-keep="${key}"]`) : app.querySelectorAll(spots)[place];
  if (el) {
    if (old?.typed) el.value = old.value;
    el.focus({ preventScroll: true });
    try { if (old && el.matches("input")) el.setSelectionRange(old.from, old.to); } catch { /* date boxes have no text cursor */ }
  }
  name();
}
const name = () => { document.title = g ? `${g.title} on samerow` : "Start a group on samerow"; };
addEventListener("pointerdown", () => { held = true; });
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => setTimeout(() => { held = false; if (later) { later = false; render(); } }, 0));

// keeps the countdown moving, and changes the page when the sale opens
setInterval(() => {
  const el = $("#tick");
  if (!el) return;
  const s = countdown(g.sale - Date.now());
  if (!s) { shout("Sale is open", g.title); render(); } else if (el.textContent !== s) el.textContent = s;
}, 500);

async function share() {
  const url = `${location.origin}/g/${id}`;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: `${g.title} on samerow`, url }); } catch { /* closed without sharing */ } return; }
  try { await navigator.clipboard.writeText(url); toast("Link copied. Paste it in your group chat"); } catch { prompt("Copy this link", url); }
}

const GO = {
  share,
  edit() { draft = { title: g.title, place: g.place, cur: g.cur, limit: g.limit, sale: g.sale ? toBox(g.sale) : "", shows: g.shows.map((s) => ({ ...s })), cats: g.cats.map((c) => ({ id: c.id, name: c.name, price: c.price.toLocaleString("en-US") })) }; editing = true; render(); scrollTo(0, 0); },
  cancel() { editing = false; draft = null; render(); },
  async alerts() {
    alerts = true;
    sound ??= new AudioContext(); sound.resume();
    render();
    if ("Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch { /* sound still works */ } }
  },
};

addEventListener("click", (e) => {
  const b = e.target.closest("button,[data-be]");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (b.id === "share") return share();
  if (d.go) return GO[d.go]();
  if (d.tab) { tab = d.tab; render(); return; }
  if (d.step) { count = Number(d.step); render(); return; }
  if (d.be) { me = d.be; box.groups[id] = { who: me, title: g.title }; box.name = v.nameOf(g, me); keep(); render(); return; }
  if (d.add) { draft[d.add].push(d.add === "shows" ? { date: "" } : { name: `CAT ${draft.cats.length + 1}`, price: "" }); render(); return; }
  if (d.drop) { draft[d.drop].splice(Number(d.i), 1); render(); return; }
  if (d.act) {
    // anything that removes something asks once more on the same button
    if (d.sure && !d.asked) { d.asked = "1"; b.textContent = d.sure; return; }
    send({ who: me, ...JSON.parse(d.act) });
  }
});
addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("label[for=photo]")) { e.preventDefault(); $("#photo").click(); } });
addEventListener("input", (e) => {
  const d = e.target.dataset;
  if (draft && d.f) (d.list ? draft[d.list][Number(d.i)] : draft)[d.f] = e.target.value;
});
addEventListener("change", async (e) => {
  const el = e.target, d = el.dataset;
  if (el.id === "photo") { if (el.files[0]) readPoster(el.files[0]); return; }
  if (!d.set) return;
  const a = { budget: () => ({ do: "me", budget: el.value.trim() ? typed(el.value) : null }), cur: () => ({ do: "me", cur: el.value }), night: () => ({ do: "night", show: el.value || null }), total: () => ({ do: "total", buy: d.buy, total: typed(el.value) }) }[d.set]();
  if (d.set === "cur") { box.cur = el.value; keep(); }
  el.defaultValue = el.value; // saved now, so the next drawing may tidy it up
  if (!(await send({ who: me, ...a }))) render();
});
addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target), kind = e.target.dataset.form;
  document.activeElement?.blur?.();
  if (kind === "make") return saveDraft();
  if (kind === "line") { const s = f.get("line").replace(/\D/g, ""); return send({ do: "line", who: me, line: s ? Number(s) : null }); }
  const who = f.get("name").trim(), cur = f.get("cur"), x = await send({ do: "join", name: who, cur });
  if (x?.who) { me = x.who; box.name = who; box.cur = cur; box.groups[id] = { who: me, title: g.title }; keep(); render(); scrollTo(0, 0); }
});

if (id) {
  connect();
  fetch("/api/rates").then((r) => (r.ok ? r.json() : null)).then((r) => { rates = r; if (g) render(); }).catch(() => {});
} else { draft = blank(); render(); }
