// Minimal .npy reader (v1/v2/v3, little-endian float32/float64, C order).
import { readFileSync } from 'node:fs';

export interface NpyArray { shape: number[]; data: Float64Array | Float32Array }

export function readNpy(path: string): NpyArray {
  const buf = readFileSync(path);
  if (buf.toString('latin1', 1, 6) !== 'NUMPY') throw new Error(`${path}: not an npy file`);
  const major = buf[6];
  const hlen = major === 1 ? buf.readUInt16LE(8) : buf.readUInt32LE(8);
  const hstart = major === 1 ? 10 : 12;
  const header = buf.toString('latin1', hstart, hstart + hlen);
  const descr = /'descr':\s*'([^']+)'/.exec(header)![1];
  if (/'fortran_order':\s*True/.test(header)) throw new Error('fortran order unsupported');
  const shape = /'shape':\s*\(([^)]*)\)/.exec(header)![1].split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const off = hstart + hlen;
  const bytes = buf.buffer.slice(buf.byteOffset + off, buf.byteOffset + buf.length);
  if (descr === '<f8') return { shape, data: new Float64Array(bytes) };
  if (descr === '<f4') return { shape, data: new Float32Array(bytes) };
  throw new Error(`unsupported dtype ${descr}`);
}

/** Frame f of a (frames, joints, dims) array as joints × dims. */
export function frame(a: NpyArray, f: number): number[][] {
  const [, J, D] = a.shape;
  const out: number[][] = [];
  for (let j = 0; j < J; j++) {
    const o = (f * J + j) * D;
    out.push(Array.from(a.data.subarray(o, o + D)));
  }
  return out;
}
