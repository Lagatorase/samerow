// does the heavy reading away from the page so buttons and scrolling keep working
import { createReader, readLabel } from "./reader.js";
import { FILES, recFor, getFile } from "./files.js";

let ready = null, readyFor = null;

async function prepare(lang, id, tell) {
  const rec = recFor(lang), key = rec + lang;
  if (readyFor === key) { tell("start"); return ready; }
  if (ready) await ready.close();
  ready = readyFor = null;
  const wanted = [FILES.wasm, FILES.det, FILES[rec]], total = wanted.reduce((s, f) => s + f.bytes, 0);
  let got = 0, told = 0;
  const count = (n) => {
    got += n;
    if (got - told > 300000 || got === total) { told = got; postMessage({ id: latest, step: "download", got, total }); }
  };
  const [charsets, chars, wasmBinary, detBytes, recBytes] = await Promise.all([
    fetch("/models/charsets.json").then((r) => r.json()), fetch(FILES[rec].url.replace(".onnx", ".json")).then((r) => r.json()), ...wanted.map((f) => getFile(f, count)),
  ]);
  tell("start");
  postMessage({ id: latest, step: "start" });
  // without the two isolation headers the browser allows one thread only
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  ready = await createReader({ detBytes, recBytes, chars, wasmBinary: wasmBinary.buffer, allowed: new Set(charsets[lang]), threads, wasmPaths: self.location.origin + "/ort/" });
  readyFor = key;
  return ready;
}

let queue = Promise.resolve(), latest = 0;
self.onmessage = ({ data }) => { latest = data.id; queue = queue.then(() => handle(data)); };

async function handle({ id, lang, photo }) {
  let stage = "download";
  const tell = (step) => { if (step !== "download") stage = "read"; };
  try {
    if (id !== latest) return;
    const reader = await prepare(lang, id, tell);
    if (id !== latest) return; // a newer photo came in during the download
    postMessage({ id, step: "read" });
    const started = performance.now();
    const { items } = await readLabel(reader, photo, { side: 1600, low: 0.3, grow: 2.5 });
    postMessage({ id, items, seconds: (performance.now() - started) / 1000 });
  } catch (error) {
    console.error(error);
    postMessage({ id, error: stage }); // the page replaces this worker after an error
  } finally {
    photo.close();
  }
}
