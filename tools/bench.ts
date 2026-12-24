/** Prints the GPU time of a frame, split by part: node tools/bench.ts [1022x2215] [0.58] */
import { create, globals } from 'webgpu';
import { createRenderer } from '../src/engine/renderer.ts';
import { Sim } from '../src/engine/sim.ts';
import { worlds } from '../src/engine/worlds/index.ts';

Object.assign(globalThis, globals);
const [w, h] = (process.argv[2] ?? '1022x2215').split('x').map(Number);
const scale = Number(process.argv[3] ?? 0.58);
const gpu = create([]);
const device = await (await gpu.requestAdapter())!.requestDevice();
const renderer = await createRenderer(device, 'rgba8unorm');
await renderer.rest;
const view = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: 16 }).createView();
const time = async (sim: Sim, s: number, n = 40) => {
  for (let i = 0; i < 5; i++) { sim.step(1 / 60, w / h); renderer.frame(sim, view, w, h, s); }
  await device.queue.onSubmittedWorkDone();
  const t = performance.now();
  for (let i = 0; i < n; i++) { sim.step(1 / 60, w / h); renderer.frame(sim, view, w, h, s); }
  await device.queue.onSubmittedWorkDone();
  return (performance.now() - t) / n;
};
for (let i = 0; i < worlds.length; i++) {
  const sim = new Sim(); sim.show(i);
  for (let k = 0; k < 600; k++) { sim.step(1 / 60, w / h); renderer.frame(sim, view, w, h, 0.05); if (k % 60 === 0) await device.queue.onSubmittedWorkDone(); }
  const all = await time(sim, scale); const rest = await time(sim, 0.05);
  sim.flakes = 64; const noSnow = await time(sim, 0.05);
  console.log(worlds[i].name.padEnd(16), `all ${all.toFixed(2)} ms   world ${(all - rest).toFixed(2)}   snow ${(rest - noSnow).toFixed(2)}   room, glass, bloom ${noSnow.toFixed(2)}`);
}
process.exit(0);
