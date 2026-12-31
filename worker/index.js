// the live part: every group is one small room that keeps its own data and tells everyone about changes
import { DurableObject } from "cloudflare:workers";
import { create, change, endsAt, Problem, CURRENCIES } from "../src/plan.js";

const json = (x, status = 200) => Response.json(x, { status, headers: { "Cache-Control": "no-store" } });
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes, people do type these

// 12 random letters, so nobody can guess their way into a group
function newId(title) {
  const start = title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 14) || "group";
  let end = "";
  while (end.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && end.length < 12) end += LETTERS[b % 31];
  return `${start}-${end}`;
}

async function body(request) {
  const s = await request.text();
  if (s.length > 8000) throw new Problem("That's too much at once");
  try { const x = JSON.parse(s); if (x && typeof x === "object") return x; } catch { /* handled below */ }
  throw new Problem("That didn't work. Reload the page");
}

// only a rough guide for friends abroad, so twice a day is often enough
async function rates(ctx) {
  const key = new Request("https://samerow.internal/rates"), hit = await caches.default.match(key);
  if (hit) return new Response(hit.body, hit);
  const r = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(6000) });
  const all = r.ok ? await r.json() : null;
  if (all?.result !== "success") return json({ error: "No rates right now" }, 502);
  const res = Response.json(Object.fromEntries(CURRENCIES.filter((c) => all.rates[c] > 0).map((c) => [c, all.rates[c]])), { headers: { "Cache-Control": "public, max-age=43200" } });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url), ip = request.headers.get("CF-Connecting-IP") ?? "local";
    try {
      if (pathname === "/api/rates" && request.method === "GET") return await rates(ctx);
      if (pathname === "/api/groups" && request.method === "POST") {
        if (!(await env.NEW_LIMIT.limit({ key: ip })).success) return json({ error: "That's a lot of groups. Wait a minute and try again" }, 429);
        const d = await body(request), g = create(d, Date.now()), id = newId(g.title);
        await env.ROOM.getByName(id).start(g);
        return json({ id, who: g.people[0].id }, 201);
      }
      const m = pathname.match(/^\/api\/g\/([a-z0-9]{1,14}-[a-z0-9]{12})(\/live)?$/);
      if (m && (request.method === "GET" || (request.method === "POST" && !m[2]))) {
        if (!(await env.ACT_LIMIT.limit({ key: ip })).success) return json({ error: "Slow down a little, then try again" }, 429);
        const room = env.ROOM.getByName(m[1]);
        if (m[2]) return await room.fetch(request);
        const r = request.method === "GET" ? await room.read() : await room.act(await body(request));
        return r.error ? json({ error: r.error }, r.status) : json(r);
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, 400);
      console.error(e);
      return json({ error: "Something broke on our side. Try again" }, 500);
    }
  },
};

const MISSING = { error: "This group doesn't exist, or it has been deleted", status: 404 };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // phones send a ping to check the line, this answers without waking the room up
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async start(g) {
    if (await this.ctx.storage.get("g")) throw new Error("this room is taken");
    await this.save(g);
  }

  async save(g) {
    await this.ctx.storage.put("g", g);
    await this.ctx.storage.setAlarm(endsAt(g));
  }

  async read() { const g = await this.ctx.storage.get("g"); return g ? { g } : MISSING; }

  async act(a) {
    const old = await this.ctx.storage.get("g");
    if (!old) return MISSING;
    if (a.do === "delete") { await this.wipe(); return { deleted: true }; }
    try {
      const { g, who } = change(old, a, Date.now());
      await this.save(g);
      this.tell({ g });
      return { g, who };
    } catch (e) {
      if (e instanceof Problem) return { error: e.message, status: 400 };
      throw e;
    }
  }

  tell(x) {
    const s = JSON.stringify(x);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(s); } catch { /* this one has already left */ } }
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") return json({ error: "Not found" }, 404);
    const g = await this.ctx.storage.get("g");
    if (!g) return json({ error: MISSING.error }, 404);
    if (this.ctx.getWebSockets().length >= 80) return json({ error: "Too many people are looking at this group" }, 429);
    const [mine, theirs] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(theirs);
    theirs.send(JSON.stringify({ g }));
    return new Response(null, { status: 101, webSocket: mine });
  }

  webSocketMessage() { /* changes come in as normal requests, so there is nothing to do here */ }
  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }

  async wipe() {
    this.tell({ deleted: true });
    for (const ws of this.ctx.getWebSockets()) { try { ws.close(1000, "deleted"); } catch { /* already closed */ } }
    await this.ctx.storage.deleteAll();
  }

  // set for 30 days after the last show
  async alarm() { await this.wipe(); }
}
