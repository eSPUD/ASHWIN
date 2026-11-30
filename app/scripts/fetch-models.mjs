// One-time setup: vendor the MediaPipe WASM runtime and pose models into public/
// so the app runs fully offline from localhost afterwards (no CDN at runtime).
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = join(root, 'public/wasm');
mkdirSync(wasmDst, { recursive: true });
cpSync(wasmSrc, wasmDst, { recursive: true });
console.log('copied MediaPipe wasm ->', wasmDst);

const modelsDst = join(root, 'public/models');
mkdirSync(modelsDst, { recursive: true });
const variants = (process.argv[2] ?? 'lite,full,heavy').split(',');
for (const v of variants) {
  const file = join(modelsDst, `pose_landmarker_${v}.task`);
  if (existsSync(file)) { console.log('exists', file); continue; }
  const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`;
  process.stdout.write(`downloading ${v} ... `);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log('ok');
}
