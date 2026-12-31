// the group's rules, used by both the server and the pages so they always agree
export const MAX = { people: 20, shows: 8, cats: 15, name: 24, title: 50 };
const DAY = 86400000;

// a problem the person can fix, its message is shown as it is
export class Problem extends Error {}

const clone = (x) => JSON.parse(JSON.stringify(x));
const id = () => crypto.randomUUID().slice(0, 8);

const text = (v, max, what) => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, max) : "";
  if (!s && what) throw new Problem(`Add ${what}`);
  return s;
};
const amount = (v, what) => {
  const n = Math.round(Number(v) * 100) / 100;
  if (!(n > 0 && n < 1e10)) throw new Problem(`Check ${what}`);
  return n;
};
const whole = (v, low, high, what) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < low || n > high) throw new Problem(`Check ${what}`);
  return n;
};
export const CURRENCIES = ["SGD", "MYR", "IDR", "THB", "PHP", "VND", "BND", "KHR", "LAK", "MMK", "KRW", "JPY", "TWD", "HKD", "CNY", "AUD", "NZD", "INR", "USD", "GBP", "EUR"];
const money = (v) => { if (!CURRENCIES.includes(v)) throw new Problem("Pick a currency"); return v; };

// show details arrive from the form for a new group and for later changes
function details(d, now, old) {
  if (!Array.isArray(d.shows) || !d.shows.length) throw new Problem("Add at least one show date");
  if (!Array.isArray(d.cats) || !d.cats.length) throw new Problem("Add at least one seat category");
  if (d.shows.length > MAX.shows || d.cats.length > MAX.cats) throw new Problem("That's too many dates or categories");
  const keep = (list, x) => (list?.some((o) => o.id === x.id) ? x.id : id());
  const shows = d.shows.map((s) => {
    const at = /^\d{4}-\d\d-\d\d$/.test(s?.date) ? Date.parse(s.date) : NaN;
    if (!(at > now - 2 * DAY && at < now + 1100 * DAY)) throw new Problem("Check the show dates");
    return { id: keep(old?.shows, s), date: s.date };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(shows.map((s) => s.date)).size < shows.length) throw new Problem("Two show dates are the same");
  const cats = d.cats.map((c) => ({ id: keep(old?.cats, c), name: text(c?.name, MAX.name, "a name for every category"), price: amount(c.price, `the price of ${text(c.name, MAX.name)}`) }));
  for (const list of [shows, cats]) if (new Set(list.map((x) => x.id)).size < list.length) throw new Problem("Something is listed twice");
  let sale = null;
  if (d.sale != null) {
    sale = Number(d.sale);
    if (!(sale > now - 60 * DAY && sale < now + 1100 * DAY)) throw new Problem("Check when the sale opens");
  }
  return { title: text(d.title, MAX.title, "the artist or concert name"), place: text(d.place, MAX.title), cur: money(d.cur), limit: whole(d.limit, 1, 20, "the ticket limit"), sale, shows, cats };
}

// everything is deleted 30 days after the last show
export const endsAt = (g) => Date.parse(g.shows.at(-1).date) + 31 * DAY;

const person = (p) => ({ id: id(), name: text(p?.name, MAX.name, "your name"), cur: money(p.cur), nights: {}, budget: null, line: null, inAt: null });

export function create(d, now) {
  const g = { v: 1, made: now, ...details(d, now), night: null, gone: [], people: [person(d.me)], buys: [] };
  // dearest first is a fair starting order, the group can move them
  g.cats.sort((a, b) => b.price - a.price);
  // whoever makes the group is most likely free on every night
  for (const s of g.shows) g.people[0].nights[s.id] = true;
  return g;
}

// makes one change and returns the new group, the old one is left alone
export function change(old, a, now) {
  const g = clone(old);
  const find = (list, key, what) => list.find((x) => x.id === key) ?? (() => { throw new Problem(`${what} isn't in this group any more`); })();
  const who = () => find(g.people, a.who, "That person");
  const out = {};
  const acts = {
    join() {
      if (g.people.length >= MAX.people) throw new Problem("This group is full");
      const p = person(a);
      if (g.people.some((o) => o.name.toLowerCase() === p.name.toLowerCase())) throw new Problem(`There's already a ${p.name}. Tap that name if it's you`);
      g.people.push(p); out.who = p.id;
    },
    me() {
      const p = who();
      if ("cur" in a) p.cur = money(a.cur);
      if ("budget" in a) p.budget = a.budget == null ? null : amount(a.budget, "your budget");
    },
    free() { const p = who(); find(g.shows, a.show, "That night"); p.nights[a.show] = !!a.yes; },
    night() { if (a.show != null) find(g.shows, a.show, "That night"); g.night = a.show ?? null; },
    // moves one category up or down among its neighbours on the screen
    swap() {
      const i = g.cats.indexOf(find(g.cats, a.cat, "That category")), j = g.cats.indexOf(find(g.cats, a.with, "That category"));
      [g.cats[i], g.cats[j]] = [g.cats[j], g.cats[i]];
    },
    line() { const p = who(); p.line = a.line == null ? null : whole(a.line, 0, 9999999, "your place in line"); p.inAt = null; },
    in() { who().inAt ??= now; },
    out() { who().inAt = null; },
    gone() { find(g.cats, a.cat, "That category"); g.gone = g.gone.filter((c) => c !== a.cat); if (a.gone) g.gone.push(a.cat); },
    bought() {
      const p = who(), c = find(g.cats, a.cat, "That category"), t = tickets(g);
      if (!t) throw new Problem("Pick a night first");
      // two people can press this at the same moment, the second one hears about it
      if (!t.left.length) throw new Problem("Everyone already has a ticket");
      const n = whole(a.n, 1, t.left.length, "how many tickets");
      const names = t.left.map((x) => x.id), mine = names.includes(p.id) ? [p.id, ...names.filter((x) => x !== p.id)] : names;
      g.buys.push({ id: id(), by: p.id, cat: c.name, show: t.show.id, n, total: Math.round(c.price * n * 100) / 100, has: mine.slice(0, n), paid: [] });
      p.inAt = null; p.line = null;
      g.night = t.show.id; // tickets are bought, so a late change of mind can't move the night
    },
    unbuy() { const b = find(g.buys, a.buy, "That purchase"); g.buys.splice(g.buys.indexOf(b), 1); },
    total() { find(g.buys, a.buy, "That purchase").total = amount(a.total, "the total"); },
    paid() {
      const b = find(g.buys, a.buy, "That purchase");
      if (!b.has.includes(a.from) || a.from === b.by) throw new Problem("That person doesn't owe anything");
      b.paid = b.paid.filter((x) => x !== a.from); if (a.paid) b.paid.push(a.from);
    },
    details() {
      const d = details(a, now, g);
      if (g.buys.some((b) => !d.shows.some((s) => s.id === b.show))) throw new Problem("You already have tickets for that night, so keep the date");
      // a new sale time means a new queue
      if (d.sale !== g.sale) { g.gone = []; for (const p of g.people) p.line = p.inAt = null; }
      Object.assign(g, d);
      const nights = new Set(g.shows.map((s) => s.id));
      if (!nights.has(g.night)) g.night = null;
      g.gone = g.gone.filter((c) => g.cats.some((x) => x.id === c));
      for (const p of g.people) for (const s of Object.keys(p.nights)) if (!nights.has(s)) delete p.nights[s];
    },
    leave() {
      const p = who();
      if (g.buys.some((b) => b.by === p.id || b.has.includes(p.id))) throw new Problem(`${p.name} is on a ticket. Undo that purchase first`);
      if (g.people.length === 1) throw new Problem("You're the only one here. Delete the group instead");
      g.people.splice(g.people.indexOf(p), 1);
    },
  };
  if (!Object.hasOwn(acts, a?.do)) throw new Problem("That didn't work. Reload the page");
  acts[a.do]();
  g.v++;
  return { g, ...out };
}

// the night most people can make, or the one the group fixed. The earlier night wins a tie
export function bestNight(g) {
  const list = g.shows.map((show) => ({ show, going: g.people.filter((p) => p.nights[show.id]) }));
  const top = g.night ? list.find((x) => x.show.id === g.night) : list.reduce((a, b) => (b.going.length > a.going.length ? b : a));
  return top.going.length ? { ...top, fixed: !!g.night, tie: !g.night && list.filter((x) => x.going.length === top.going.length).length > 1 } : null;
}

// categories in the group's order, with the ones that break a budget at the end
export function seats(g) {
  const going = bestNight(g)?.going ?? g.people;
  const all = g.cats.map((c) => ({ ...c, over: going.filter((p) => p.budget != null && p.budget < c.price).length, gone: g.gone.includes(c.id) }));
  const fits = all.filter((c) => !c.over), over = all.filter((c) => c.over);
  // when nothing suits everyone, the closest one is still better than no plan
  const plan = fits.length ? fits : [...over].sort((a, b) => a.over - b.over);
  const open = plan.filter((c) => !c.gone);
  return { fits, over, going, unset: going.filter((p) => p.budget == null).length, now: open[0] ?? null, next: open[1] ?? null, open, tight: !fits.length };
}

// who still needs a ticket, and who should be buying right now
export function tickets(g) {
  const night = bestNight(g);
  if (!night) return null;
  const has = new Set(g.buys.filter((b) => b.show === night.show.id).flatMap((b) => b.has));
  const left = night.going.filter((p) => !has.has(p.id));
  let need = left.length;
  // first in buys as many as the site allows, the next one in only helps if that isn't enough
  const buyers = g.people.filter((p) => p.inAt).sort((a, b) => a.inAt - b.inAt).map((p) => {
    const n = Math.min(need, g.limit); need -= n;
    return { p, n };
  });
  return { ...night, left, buyers, done: !left.length };
}

const PLAIN = new Set(["IDR", "VND", "KRW", "JPY", "KHR", "LAK", "MMK"]); // no cents in these

// splits each purchase so the parts always add up to exactly what was paid
export function owed(g) {
  const k = PLAIN.has(g.cur) ? 1 : 100;
  return g.buys.map((b) => {
    const total = Math.round(b.total * k), each = Math.floor(total / b.has.length), extra = total - each * b.has.length;
    const parts = b.has.map((p, i) => ({ who: p, sum: (each + (i < extra ? 1 : 0)) / k, own: p === b.by, paid: b.paid.includes(p) }));
    return { ...b, parts, open: Math.round(parts.filter((x) => !x.own && !x.paid).reduce((s, x) => s + x.sum, 0) * k) / k };
  });
}

const SIGN = { SGD: "S$", MYR: "RM ", IDR: "Rp ", THB: "฿", PHP: "₱", VND: "₫", BND: "B$", KHR: "KHR ", LAK: "LAK ", MMK: "MMK ", KRW: "₩", JPY: "¥", TWD: "NT$", HKD: "HK$", CNY: "CN¥", AUD: "A$", NZD: "NZ$", INR: "₹", USD: "US$", GBP: "£", EUR: "€" };
export const cash = (n, cur) => SIGN[cur] + n.toLocaleString("en-US", Number.isInteger(n) || PLAIN.has(cur) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// a rounded amount in someone's own money, or nothing when it's the same money or there is no rate
export function about(n, from, to, rates) {
  if (from === to || !rates?.[from] || !rates?.[to]) return "";
  return `About ${cash(Number(((n / rates[from]) * rates[to]).toPrecision(3)), to)}`;
}
