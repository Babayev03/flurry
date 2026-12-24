/**
 * Renders the globe without a phone and saves a picture.
 *   node tools/shoot.ts out.png --world 2 --t 12 --tap 0.5,0.4@11.7 --shake 5 --spin 0.6 --hold 3 --size 590x1278
 * --every 2 --out dir   saves every 2nd frame, for a video.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { create, globals } from 'webgpu';
import { createRenderer } from '../src/engine/renderer.ts';
import { Sim } from '../src/engine/sim.ts';

Object.assign(globalThis, globals);
const argv = process.argv.slice(2);
const opt = (k: string, d = '') => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const [w, h] = opt('size', '590x1278').split('x').map(Number);
const end = Number(opt('t', '8')), scale = Number(opt('scale', '0.8'));
const every = Number(opt('every', '0')), dir = opt('out', 'frames'), from = Number(opt('from', '0'));

const gpu = create([]);
const adapter = (await gpu.requestAdapter())!;
const device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] });
let failed = false;
device.addEventListener('uncapturederror', (e: any) => { failed = true; console.error(e.error.message.slice(0, 2500)); });
const renderer = await createRenderer(device, 'rgba8unorm');
await renderer.rest;

const sim = new Sim();
sim.flakes = Number(opt('flakes', '12000'));
if (opt('world')) sim.show(Number(opt('world')));
if (opt('found')) sim.found = Number(opt('found'));
sim.onEvent = (e) => { if (argv.includes('--log')) console.log(sim.time.toFixed(2), JSON.stringify(e)); };
const taps = opt('tap') ? opt('tap').split(';').map((s) => { const [p, t] = s.split('@'); return { p: p.split(',').map(Number), t: Number(t) }; }) : [];
const shakes = opt('shake') ? opt('shake').split(',').map(Number) : [];
const grav = opt('grav') ? (opt('grav').split(',').map(Number) as [number, number, number]) : undefined;

const target = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: 16 | 1 });
const row = Math.ceil((w * 4) / 256) * 256;
const buf = device.createBuffer({ size: row * h, usage: 1 | 8 });
const save = async (path: string) => {
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: target }, { buffer: buf, bytesPerRow: row }, [w, h]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(1);
  const src = new Uint8Array(buf.getMappedRange()); const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) png.data.set(src.subarray(y * row, y * row + w * 4), y * w * 4);
  buf.unmap();
  writeFileSync(path, PNG.sync.write(png, { deflateLevel: 3 }));
};

const dt = 1 / 60; const view = target.createView();
if (every) mkdirSync(dir, { recursive: true });
let n = 0; let spent = 0; const frames = Math.round(end / dt);
for (let f = 0; f <= frames; f++) {
  const t = f * dt;
  for (const x of taps) if (Math.abs(x.t - t) < dt / 2) sim.tap(x.p[0], x.p[1], w / h);
  for (const x of shakes) if (Math.abs(x - t) < dt / 2) sim.shake();
  if (opt('spin')) sim.dragBy(f === 0 ? Number(opt('spin')) : 0, 0);
  if (opt('turn')) sim.dragBy(Number(opt('turn')) * dt, 0); // radians per second
  if (grav) sim.motion([0, 0, 0], grav, dt);
  sim.hold(!!opt('hold') && t > Number(opt('hold')));
  sim.step(dt, w / h);
  const drawn = f === frames || (every > 0 && t >= from && f % every === 0);
  const t0 = performance.now();
  // Early frames are drawn tiny: only the snow has to move. The last ones build up the smooth picture.
  const big = every > 0 ? t >= from - 0.3 : f > frames - 24;
  renderer.frame(sim, big ? view : small(), big ? w : 32, big ? h : 64, big ? scale : 0.5);
  await device.queue.onSubmittedWorkDone();
  if (drawn) spent = performance.now() - t0;
  if (every && drawn) await save(`${dir}/${String(n++).padStart(4, '0')}.png`);
}
if (!every) await save(argv[0]);
console.log(failed ? 'FAILED' : 'ok', `last frame ${spent.toFixed(1)} ms`);
process.exit(failed ? 1 : 0);

function small() {
  const g = globalThis as any;
  return (g.__small ??= device.createTexture({ size: [32, 64], format: 'rgba8unorm', usage: 16 }).createView()) as GPUTextureView;
}
