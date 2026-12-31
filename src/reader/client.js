// the page's side of the reader
const MAX = 4000; // very large photos are shrunk so phones do not run out of memory
const PATIENCE = 120000; // a phone that needs longer than this has most likely run out of memory
let worker = null, count = 0, busy = null;

export class ReadError extends Error {}

export async function openPhoto(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { throw new ReadError("open"); }
  const k = MAX / Math.max(bitmap.width, bitmap.height);
  if (k >= 1) return bitmap;
  const small = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * k), resizeHeight: Math.round(bitmap.height * k), resizeQuality: "high" });
  bitmap.close();
  return small;
}

function restart() { worker?.terminate(); worker = null; }

export function readPhoto(photo, lang, onStep) {
  // a newer photo stops the old reading. A download is left running, the new photo needs it too
  busy?.replace();
  worker ||= new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const id = ++count, w = worker;
  return new Promise((resolve, reject) => {
    let timer = null, reading = false;
    const stop = () => { clearTimeout(timer); w.removeEventListener("message", hear); w.removeEventListener("error", crash); if (busy?.id === id) busy = null; };
    // after any failure the reader starts fresh, because it cannot recover by itself
    const fail = (kind) => { stop(); if (worker === w) restart(); reject(new ReadError(kind)); };
    const crash = () => fail("read");
    const hear = ({ data }) => {
      if (data.id !== id) return;
      if (data.step) {
        if (data.step !== "download" && !reading) { reading = true; timer = setTimeout(crash, PATIENCE); }
        return onStep(data);
      }
      if (data.error) return fail(data.error);
      stop(); resolve(data);
    };
    busy = { id, replace: () => { stop(); if (reading) restart(); reject(new ReadError("replaced")); } };
    w.addEventListener("message", hear); w.addEventListener("error", crash);
    w.postMessage({ id, lang, photo }, [photo]);
  });
}
