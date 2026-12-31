// checks that "stop buying" reaches a tab hidden behind another one, in a throwaway Edge window placed off the screen
// node tests/hidden.mjs https://samerow.pages.dev 60
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const site = process.argv[2], hide = Number(process.argv[3] ?? 60), nap = (ms) => new Promise((r) => setTimeout(r, ms));
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => fs.existsSync(p));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "samerow-"));
const browser = spawn(edge, ["--remote-debugging-port=9377", `--user-data-dir=${home}`, "--no-first-run", "--window-position=-3000,0", "--window-size=900,700", "about:blank"], { stdio: "ignore" });
const post = (p, x) => fetch(site + p, { method: "POST", body: JSON.stringify(x) }).then((r) => r.json());
const date = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
const made = await post("/api/groups", { title: "Hidden", place: "", cur: "SGD", limit: 4, sale: null, shows: [{ date }], cats: [{ name: "A", price: 10 }], me: { name: "Mei", cur: "SGD" } });
try {
  const joined = await post(`/api/g/${made.id}`, { do: "join", name: "Bea", cur: "PHP" });
  const api = "http://127.0.0.1:9377/json";
  let tab; for (let i = 0; i < 40 && !tab; i++) { await nap(250); tab = await fetch(`${api}/new?${encodeURIComponent(`${site}/g/${made.id}`)}`, { method: "PUT" }).then((r) => r.json()).catch(() => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const wait = {}; ws.onmessage = ({ data }) => { const m = JSON.parse(data); wait[m.id]?.(m.result?.result?.value); };
  const run = (expression) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true } })); });
  await nap(2500);
  // counts new live lines, there should be none while the tab waits
  await run(`document.querySelector('[data-be="${made.who}"]').click(); window.lines=0; const W=WebSocket; window.WebSocket=class extends W{constructor(...a){super(...a);window.lines++}}; window.seen=0; new MutationObserver(()=>{if(!seen&&document.title==='STOP BUYING')seen=Date.now()}).observe(document.querySelector('title'),{childList:true}); 1`);
  await fetch(`${api}/new?about:blank`, { method: "PUT" });
  await nap(hide * 1000);
  console.log(`hidden for ${hide} s: ${await run("document.hidden")}, lines reopened: ${await run("lines")}`);
  const show = joined.g.shows[0].id, cat = joined.g.cats[0].id;
  await post(`/api/g/${made.id}`, { do: "free", who: joined.who, show, yes: true });
  const sent = Date.now(); await post(`/api/g/${made.id}`, { do: "bought", who: joined.who, cat, n: 2 });
  await nap(5000);
  const seen = await run("seen");
  console.log(seen ? `the hidden tab said STOP BUYING after ${seen - sent} ms` : `FAILED, title was ${await run("document.title")}`);
} finally { await post(`/api/g/${made.id}`, { do: "delete" }); browser.kill(); await nap(800); try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* Edge is still closing */ } process.exit(); }
