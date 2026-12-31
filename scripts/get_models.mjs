// downloads the text reading models from Labelkaki's release and checks them, then copies the runtime files
import { createHash } from "node:crypto";
import fs from "node:fs";

const FROM = "https://github.com/Lagatorase/labelkaki/releases/download/v1.0.0/"; // the same models as my other project
const FILES = {
  "PP-OCRv6_small_det.onnx": "d73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e",
  "PP-OCRv6_small_rec.onnx": "5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634",
};
const sum = (data) => createHash("sha256").update(data).digest("hex");

for (const [name, expected] of Object.entries(FILES)) {
  const path = `public/models/${name}`;
  if (fs.existsSync(path) && sum(fs.readFileSync(path)) === expected) { console.log("have", name); continue; }
  const res = await fetch(FROM + name);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sum(data) !== expected) throw new Error(`${name} does not match its checksum`);
  fs.writeFileSync(path, data);
  console.log("saved", name);
}
fs.mkdirSync("public/ort", { recursive: true });
for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) fs.copyFileSync(`node_modules/onnxruntime-web/dist/${f}`, `public/ort/${f}`);
