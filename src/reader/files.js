// the files the reader needs, with sizes so progress can be shown even when the server leaves the length out
export const FILES = {
  wasm: { url: "/ort/ort-wasm-simd-threaded.wasm", bytes: 14848852 },
  det: { url: "/models/PP-OCRv6_small_det.onnx", bytes: 9880512 },
  rec: { url: "/models/PP-OCRv6_small_rec.onnx", bytes: 21159378 },
};
export const recFor = () => "rec";
const QUIET = 30000;
const STORE = "samerow-models-1";

// gets a file from this device if it was saved before, otherwise downloads and saves it
export async function getFile({ url, bytes }, onBytes) {
  const store = await caches.open(STORE).catch(() => null);
  const saved = await store?.match(url);
  if (saved) {
    const data = new Uint8Array(await saved.arrayBuffer());
    if (data.length === bytes) { onBytes(bytes); return data; }
    await store.delete(url); // a cut-off download from last time
  }
  // give up when nothing has arrived for a while, so a lost connection is reported instead of waiting for ever
  const stopper = new AbortController();
  let timer = setTimeout(() => stopper.abort(), QUIET);
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stopper.abort(), QUIET); };
  const res = await fetch(url, { signal: stopper.signal });
  if (!res.ok) throw new Error("download");
  const data = new Uint8Array(bytes), reader = res.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    alive();
    if (at + value.length > bytes) throw new Error("download");
    data.set(value, at); at += value.length; onBytes(value.length);
  }
  clearTimeout(timer);
  if (at !== bytes) throw new Error("download");
  // a full disk or private window can refuse this, reading still works
  await store?.put(url, new Response(data)).catch(() => {});
  return data;
}
