// turns the text found on a price poster into seat categories and prices
const MONEY = [["SGD", /S\s?\$|SGD/], ["MYR", /\bRM|MYR/], ["IDR", /\bRP\.?|IDR/], ["PHP", /₱|PHP|\bP(?=\s?\d)/], ["THB", /฿|THB|BAHT|บาท/], ["VND", /₫|VND|VNĐ/], ["HKD", /HK\s?\$|HKD/], ["TWD", /NT\s?\$|TWD/], ["KRW", /₩|KRW/], ["USD", /US\s?\$|USD/], ["", /\$/]];
const SIGNS = String.raw`(?:S\s?\$|HK\s?\$|NT\s?\$|US\s?\$|\$|₱|฿|₫|₩|(?:SGD|MYR|IDR|PHP|THB|VND|HKD|TWD|KRW|USD|RM|RP\.?)(?![A-Z])|P(?=\s?\d))`;
const NUMBER = String.raw`\d{1,3}(?:[., ]\d{3})+(?:\.\d{2})?|\d{2,8}(?:\.\d{2})?`;
const PRICED = new RegExp(String.raw`${SIGNS}\s*\$?\s*(${NUMBER})|(${NUMBER})\s*(?:SGD|MYR|IDR|PHP|THB|VND|VNĐ|HKD|TWD|KRW|USD|BAHT|บาท|฿|₫)`, "i");
const BARE = new RegExp(String.raw`(?:^|\s)(${NUMBER})\s*$`);
const SEAT = /\b(?:V{1,3}IP|CAT(?:EGORY)?\b|GA\b|PEN\b|ZONE\b|STANDING|SEATED|FLOOR|ROCK|PLATINUM|DIAMOND|GOLD|SILVER|BRONZE|FESTIVAL|TRIBUNE|LOWER BOX|UPPER BOX|LBA|LBB|UBA|UBB|PATRON|GENERAL ADMISSION|SOUNDCHECK|PREMIUM|PINK|BLUE|GREEN|PURPLE|YELLOW|RED|ORANGE)|^(?:CAT|P|A|B|C)?\s?\d{1,2}[A-Z]?$/i;
const NOISE = /\bFEES?\b|BOOKING|HANDLING|SERVICE|PER TRANSACTION|GATES?|DOORS?|WWW\.|\.COM|HOTLINE|TICKETS? PRICES?|PRICING/i;

// "6,500" and "3.500.000" are thousands, "348.00" is cents
export function toNumber(s) {
  const t = s.replace(/\s/g, "");
  return Number(/[.,]\d{3}(?!\d)/.test(t) ? t.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(/,/g, "") : t.replace(/,/g, ""));
}
const tidy = (s) => s.replace(/[\s:：|=•·*–—_.-]+$/u, "").replace(/^[\s:：|=•·*–—_.-]+/u, "").replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
const mid = (x) => ({ x: (x.left[0] + x.right[0]) / 2, y: (x.left[1] + x.right[1]) / 2, h: x.h });

export function readPrices(items) {
  const texts = [], prices = [], votes = {};
  for (const it of items) {
    const s = it.text.trim();
    if (!s || NOISE.test(s)) continue;
    let m = s.match(PRICED), rest = m && s.replace(m[0], " ");
    // a bare number only counts beside a seat name, otherwise dates and phone numbers get in
    if (!m && (m = s.match(BARE))) { rest = s.slice(0, m.index); if (/^20[2-3]\d$/.test(m[1]) || (tidy(rest) && !SEAT.test(tidy(rest)))) m = null; }
    if (!m || /\d\s?[:]\s?\d\d|\b(?:AM|PM)\b/i.test(rest)) { texts.push({ ...mid(it), s, w: it.right[0] - it.left[0] }); continue; }
    const n = toNumber(m[1] ?? m[2]);
    if (!(n >= 10)) continue;
    const cur = MONEY.find(([, r]) => r.test(m[0].toUpperCase()))?.[0];
    if (cur) votes[cur] = (votes[cur] ?? 0) + 1;
    prices.push({ ...mid(it), n, name: tidy(rest), sure: cur !== undefined, w: it.right[0] - it.left[0], left: it.left[0] });
  }
  const used = new Set(), out = [];
  for (const p of prices) {
    if (!p.name) {
      // the name sits to the left on the same line, or just above in the same column
      const beside = texts.filter((t) => !used.has(t) && t.x < p.x && Math.abs(t.y - p.y) < 0.6 * Math.max(t.h, p.h)).sort((a, b) => b.x - a.x);
      const above = texts.filter((t) => !used.has(t) && t.y < p.y && p.y - t.y < 3.5 * Math.max(t.h, p.h) && Math.abs(t.x - p.x) < 0.6 * Math.max(t.w, p.w)).sort((a, b) => b.y - a.y);
      const pick = beside.find((t) => SEAT.test(t.s)) ?? above.find((t) => SEAT.test(t.s)) ?? (p.sure ? beside[0] ?? above[0] : null);
      if (!pick) continue;
      used.add(pick); p.name = tidy(pick.s);
    }
    if (!p.name || out.some((o) => o.name.toLowerCase() === p.name.toLowerCase())) continue;
    out.push({ name: p.name, price: p.n });
  }
  const cur = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return { cats: out.slice(0, 15), cur };
}
