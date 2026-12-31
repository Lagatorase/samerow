// my own label reader on top of the PaddleOCR models: finds text lines, follows their curve, reads them
import * as ort from "onnxruntime-web/wasm";

const H = 48; // the reading model expects lines 48 pixels tall

// models come in as bytes so the page can show how much has been downloaded
export async function createReader({ detBytes, recBytes, chars, allowed, threads, wasmPaths, wasmBinary }) {
  ort.env.wasm.wasmPaths = wasmPaths;
  ort.env.wasm.wasmBinary = wasmBinary;
  ort.env.wasm.numThreads = threads;
  const load = (bytes) => ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  const detNet = await load(detBytes), recNet = await load(recBytes);
  // only characters used in this language may be read, so 剤 can no longer come out as 剂
  const usable = [];
  chars.forEach((c, i) => { if (!allowed || allowed.has(c) || c === " ") usable.push(i + 1); });
  return { detNet, recNet, chars, usable: Int32Array.from(usable), close: () => Promise.all([detNet.release(), recNet.release()]) };
}

function scaled(src, side) {
  const k = side / Math.max(src.width, src.height);
  const w = Math.max(32, Math.round((src.width * k) / 32) * 32), h = Math.max(32, Math.round((src.height * k) / 32) * 32);
  const cv = new OffscreenCanvas(w, h), g = cv.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

async function heat(r, img) {
  const n = img.w * img.h, x = new Float32Array(n * 3), m = [0.485, 0.456, 0.406], s = [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (img.data[i * 4 + 2 - c] / 255 - m[c]) / s[c]; // blue first
  const out = await r.detNet.run({ [r.detNet.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, img.h, img.w]) });
  return out[r.detNet.outputNames[0]].data;
}

// joined-up bright areas in the heat map are the cores of text lines
function blobs(map, w, h, low, high) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || map[i] < low) continue;
    let top = 0, sum = 0;
    const px = [];
    stack[top++] = i; seen[i] = 1;
    while (top) {
      const p = stack[--top], x = p % w, y = (p / w) | 0;
      px.push(p); sum += map[p];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = x + dx, b = y + dy, q = b * w + a;
        if (a >= 0 && b >= 0 && a < w && b < h && !seen[q] && map[q] >= low) { seen[q] = 1; stack[top++] = q; }
      }
    }
    if (px.length >= 12 && sum / px.length >= high) out.push({ px, score: sum / px.length });
  }
  return out;
}

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];

// describe a blob by its middle line, a smooth curve y = f(x) along the text direction
function toLine(blob, w, grow) {
  const n = blob.px.length;
  let mx = 0, my = 0;
  for (const p of blob.px) { mx += p % w; my += (p / w) | 0; }
  mx /= n; my /= n;
  let xx = 0, yy = 0, xy = 0;
  for (const p of blob.px) { const x = (p % w) - mx, y = ((p / w) | 0) - my; xx += x * x; yy += y * y; xy += x * y; }
  let a = 0.5 * Math.atan2(2 * xy, xx - yy); // main direction
  if (Math.abs(a) > Math.PI / 3 && Math.max(xx, yy) < 3 * Math.min(xx, yy)) a = 0; // a square blob has no real direction
  const ca = Math.cos(a), sa = Math.sin(a), cols = new Map();
  for (const p of blob.px) {
    const x = (p % w) - mx, y = ((p / w) | 0) - my, u = Math.round(x * ca + y * sa), v = -x * sa + y * ca;
    const c = cols.get(u);
    if (c) { c[0] = Math.min(c[0], v); c[1] = Math.max(c[1], v); } else cols.set(u, [v, v]);
  }
  const us = [...cols.keys()].sort((p, q) => p - q), u0 = us[0], u1 = us[us.length - 1], len = u1 - u0 + 1;
  const core = median([...cols.values()].map((c) => c[1] - c[0] + 1));
  const tall = Math.max(6, core * grow);
  // running average of the middle, wide enough to ignore single letters
  const mids = new Float32Array(len).fill(NaN);
  for (const u of us) { const c = cols.get(u); mids[u - u0] = (c[0] + c[1]) / 2; }
  for (let i = 1; i < len; i++) if (Number.isNaN(mids[i])) mids[i] = mids[i - 1];
  const step = Math.max(2, Math.round(tall)), sum = new Float64Array(len + 1), curve = new Float32Array(len);
  for (let i = 0; i < len; i++) sum[i + 1] = sum[i] + mids[i];
  for (let i = 0; i < len; i++) { const r = Math.min(step, i, len - 1 - i); curve[i] = (sum[i + r + 1] - sum[i - r]) / (2 * r + 1); }
  const ends = (tall - core) / 2; // the core is also short of both ends
  const at = (u) => {
    const i = u - u0, e = Math.min(len - 1, step);
    let v;
    if (i <= 0) v = curve[0] + (i * (curve[e] - curve[0])) / Math.max(1, e);
    else if (i >= len - 1) v = curve[len - 1] + ((i - len + 1) * (curve[len - 1] - curve[len - 1 - e])) / Math.max(1, e);
    else { const j = Math.floor(i); v = curve[j] * (1 - i + j) + curve[j + 1] * (i - j); }
    return [mx + u * ca - v * sa, my + u * sa + v * ca];
  };
  return { at, from: u0 - ends, to: u1 + ends, tall, angle: a, score: blob.score };
}

// unroll one line from the photo into a flat strip
function strip(photo, line, kx, ky) {
  const long = line.to - line.from, k = (kx + ky) / 2;
  const W = Math.max(16, Math.min(3200, Math.round((long / line.tall) * H)));
  const out = new Float32Array(3 * H * W), { w, h, data } = photo;
  const srcPerPx = (line.tall * k) / H, n = Math.max(1, Math.min(4, Math.round(srcPerPx))); // average a few points when shrinking
  for (let x = 0; x < W; x++) {
    const u = line.from + ((x + 0.5) / W) * long, p = line.at(u - line.tall * 0.5), q = line.at(u + line.tall * 0.5), m = line.at(u);
    const dx = (q[0] - p[0]) * kx, dy = (q[1] - p[1]) * ky, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, tx = dx / d, ty = dy / d;
    for (let y = 0; y < H; y++) {
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const v = ((y + (i + 0.5) / n) / H - 0.5) * line.tall * k, t = ((j + 0.5) / n - 0.5) * srcPerPx;
        const sx = Math.min(w - 1.001, Math.max(0, m[0] * kx + nx * v + tx * t)), sy = Math.min(h - 1.001, Math.max(0, m[1] * ky + ny * v + ty * t));
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, o = (y0 * w + x0) * 4, o2 = o + w * 4;
        const A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, D = fx * fy;
        r += data[o] * A + data[o + 4] * B + data[o2] * C + data[o2 + 4] * D;
        g += data[o + 1] * A + data[o + 5] * B + data[o2 + 1] * C + data[o2 + 5] * D;
        b += data[o + 2] * A + data[o + 6] * B + data[o2 + 2] * C + data[o2 + 6] * D;
      }
      const z = 1 / (n * n * 127.5), i = y * W + x;
      out[i] = b * z - 1; out[H * W + i] = g * z - 1; out[2 * H * W + i] = r * z - 1;
    }
  }
  return { W, data: out };
}

async function readStrips(r, strips) {
  const out = new Array(strips.length), order = strips.map((s, i) => i).sort((a, b) => strips[a].W - strips[b].W);
  for (let at = 0; at < order.length;) {
    // lines of similar length go through together
    let end = at + 1;
    while (end < order.length && end - at < 8 && strips[order[end]].W < strips[order[at]].W * 1.25 + 32) end++;
    const group = order.slice(at, end), W = Math.max(...group.map((i) => strips[i].W), 64), x = new Float32Array(group.length * 3 * H * W);
    group.forEach((g, b) => { const s = strips[g]; for (let c = 0; c < 3; c++) for (let y = 0; y < H; y++) x.set(s.data.subarray((c * H + y) * s.W, (c * H + y + 1) * s.W), ((b * 3 + c) * H + y) * W); });
    const res = await r.recNet.run({ [r.recNet.inputNames[0]]: new ort.Tensor("float32", x, [group.length, 3, H, W]) });
    const t = res[r.recNet.outputNames[0]], [, T, C] = t.dims;
    group.forEach((g, b) => {
      let prev = 0, text = "", sum = 0, n = 0;
      for (let i = 0; i < T; i++) {
        const o = (b * T + i) * C;
        let best = 0, val = t.data[o];
        for (const c of r.usable) if (t.data[o + c] > val) { val = t.data[o + c]; best = c; }
        if (best && best !== prev) { text += r.chars[best - 1]; sum += val; n++; }
        prev = best;
      }
      out[g] = { text, score: n ? sum / n : 0 };
    });
    at = end;
  }
  return out;
}

function turned(src, quarter) {
  const w = src.width, h = src.height, flip = quarter % 2;
  const cv = new OffscreenCanvas(flip ? h : w, flip ? w : h), g = cv.getContext("2d");
  g.translate(cv.width / 2, cv.height / 2);
  g.rotate((quarter * Math.PI) / 2);
  g.drawImage(src, -w / 2, -h / 2);
  return cv;
}

async function find(r, source, { side, low, high, grow }) {
  const small = scaled(source, side), map = await heat(r, small);
  const lines = blobs(map, small.w, small.h, low, high).map((b) => toLine(b, small.w, grow));
  return { small, lines };
}

function cut(source, small, lines, maxSide) {
  const photo = scaled(source, Math.min(maxSide, Math.max(source.width, source.height, small.w, small.h)));
  return lines.map((l) => strip(photo, l, photo.w / small.w, photo.h / small.h));
}

const length = (l) => l.to - l.from;
const steep = (l) => Math.abs(l.angle) > Math.PI / 3;

export async function readLabel(r, source, { side = 1600, low = 0.3, high = 0.5, grow = 2.4, maxSide = 3200 } = {}) {
  const t0 = performance.now(), opts = { side, low, high, grow };
  let quarter = 0, found = await find(r, source, opts);
  const total = found.lines.reduce((s, l) => s + length(l), 0), upright = found.lines.reduce((s, l) => s + (steep(l) ? 0 : length(l)), 0);
  // most text running up the photo means it was taken sideways
  if (total && upright < total / 2) { quarter = 1; source = turned(source, 1); found = await find(r, source, opts); }
  let lines = found.lines.filter((l) => !steep(l));
  // read the four longest lines both ways up, text that is upside down gives low confidence
  const probe = [...lines].sort((a, b) => length(b) - length(a)).slice(0, 4);
  if (probe.length) {
    const how = async (src, set) => (await readStrips(r, cut(src, found.small, set, 1600))).reduce((s, x) => s + x.score * Math.min(x.text.length, 20), 0);
    const now = await how(source, probe);
    const over = turned(source, 2);
    const flipped = probe.map((l) => ({ ...l, at: (u) => { const [x, y] = l.at(l.from + l.to - u); return [found.small.w - x, found.small.h - y]; } }));
    if ((await how(over, flipped)) > now * 1.15) { quarter += 2; source = over; found = await find(r, source, opts); lines = found.lines.filter((l) => !steep(l)); }
  }
  const t1 = performance.now();
  const strips = cut(source, found.small, lines, maxSide);
  const t2 = performance.now();
  const texts = await readStrips(r, strips);
  const items = lines.map((l, i) => ({
    ...texts[i], left: l.at(l.from).map((v) => v / side), right: l.at(l.to).map((v) => v / side), h: l.tall / side, sure: l.score,
  }));
  return { items, quarter, times: { find: t1 - t0, cut: t2 - t1, read: performance.now() - t2 } };
}
