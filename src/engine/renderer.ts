import { common, props, snowMap } from './common.wgsl.ts';
import { flakeDraw, flakeSim, snowBlur, sparkDraw, SPARKS } from './flakes.wgsl.ts';
import { interior } from './interior.wgsl.ts';
import { NAME_H, NAME_W, nameAtlas } from './names.ts';
import { bloomDown, bloomUp, grade, smoothEdges } from './post.wgsl.ts';
import { resolve } from './resolve.wgsl.ts';
import { UNIFORM_FLOATS, type Sim } from './sim.ts';
import { glass, stage } from './stage.wgsl.ts';
import { worlds } from './worlds/index.ts';

const HDR: GPUTextureFormat = 'rgba16float';
const GRID = 64;
const BLOOM = 6;
export const MAX_FLAKES = 16384;

// Spelled out because GPUShaderStage and friends are not global on every platform.
const VERTEX = 1, FRAGMENT = 2, COMPUTE = 4;
const COPY_SRC = 1, COPY_DST_TEX = 2, SAMPLED = 4, STORAGE_TEX = 8, TARGET = 16;
const COPY_DST = 8, UNIFORM = 64, STORAGE = 128;

interface WorldPipelines { inside: GPURenderPipeline; flakes: GPURenderPipeline; sim: GPUComputePipeline }
interface Targets {
  size: string;
  scene: GPUTextureView; hdr: GPUTextureView; bloom: GPUTextureView[];
  /** Two smooth pictures of the world, this frame's and the last one's, taking turns. */
  smooth: GPUTextureView[]; resolve: GPUBindGroup[]; draw: GPUBindGroup[]; stage: GPUBindGroup[];
  ldr: GPUTextureView; edges: GPUBindGroup; down: GPUBindGroup[]; up: GPUBindGroup[]; grade: GPUBindGroup;
  all: GPUTexture[];
}

export async function createRenderer(device: GPUDevice, format: GPUTextureFormat) {
  const uniform = device.createBuffer({ size: UNIFORM_FLOATS * 4, usage: UNIFORM | COPY_DST });
  const flakes = device.createBuffer({ size: MAX_FLAKES * 32, usage: STORAGE | COPY_DST });
  const grid = device.createBuffer({ size: GRID * GRID * 4, usage: STORAGE });
  const depth = device.createBuffer({ size: GRID * GRID * 4, usage: STORAGE });
  const snow = device.createTexture({ size: [GRID, GRID], format: HDR, usage: STORAGE_TEX | SAMPLED }).createView();
  const samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

  const names = device.createTexture({ size: [NAME_W, NAME_H], format: 'r8unorm', usage: SAMPLED | COPY_DST_TEX });
  device.queue.writeTexture({ texture: names }, nameAtlas(), { bytesPerRow: NAME_W }, [NAME_W, NAME_H]);

  const seed = new Float32Array(MAX_FLAKES * 8);
  for (let i = 0; i < MAX_FLAKES; i++) {
    const a = Math.random() * 6.2832, z = Math.random() * 1.35 - 0.42, r = Math.sqrt(Math.random() * Math.max(0.88 - z * z, 0));
    seed.set([Math.cos(a) * r, z, Math.sin(a) * r, 0, 0, 0, 0, (i + Math.random()) / MAX_FLAKES], i * 8);
  }
  device.queue.writeBuffer(flakes, 0, seed);

  const all = VERTEX | FRAGMENT | COMPUTE;
  const uni = { binding: 0, visibility: all, buffer: {} };
  const smp = (binding: number) => ({ binding, visibility: all, sampler: {} });
  const tex = (binding: number) => ({ binding, visibility: all, texture: {} });
  const rw = (binding: number) => ({ binding, visibility: COMPUTE, buffer: { type: 'storage' as const } });
  const group = (...entries: GPUBindGroupLayoutEntry[]) => device.createBindGroupLayout({ entries });
  const L = {
    inside: group(uni, smp(1), tex(2)),
    sim: group(uni, smp(1), tex(2), rw(3), rw(4)),
    blur: group(uni, rw(1), rw(2), { binding: 3, visibility: COMPUTE, storageTexture: { format: HDR } }),
    draw: group(uni, smp(1), tex(2), { binding: 3, visibility: VERTEX, buffer: { type: 'read-only-storage' } }, tex(4)),
    stage: group(uni, smp(1), tex(2), tex(3)),
    post: group(tex(0), smp(1)),
    grade: group(tex(0), smp(1), tex(2), { ...uni, binding: 3 }),
  };
  const bind = (layout: GPUBindGroupLayout, ...r: GPUBindingResource[]) =>
    device.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });
  const U = { buffer: uniform };

  const layoutOf = (l: GPUBindGroupLayout) => device.createPipelineLayout({ bindGroupLayouts: [l] });
  const draw = (code: string, layout: GPUBindGroupLayout, target: GPUTextureFormat, blend?: GPUBlendState, strip = false) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipelineAsync({
      layout: layoutOf(layout),
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: target, blend }] },
      primitive: { topology: strip ? 'triangle-strip' : 'triangle-list' },
    });
  };
  const compute = (code: string, layout: GPUBindGroupLayout, entryPoint = 'cs') =>
    device.createComputePipelineAsync({ layout: layoutOf(layout), compute: { module: device.createShaderModule({ code }), entryPoint } });

  const keepAlpha = { srcFactor: 'zero', dstFactor: 'one' } as const;
  const over: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: keepAlpha };
  const plus: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: keepAlpha };
  const plusMasked: GPUBlendState = { color: { srcFactor: 'dst-alpha', dstFactor: 'one' }, alpha: keepAlpha };

  const buildWorld = async (i: number): Promise<WorldPipelines> => {
    const model = common + snowMap + props + worlds[i].wgsl;
    const [inside, fl, sim] = await Promise.all([
      draw(model + interior, L.inside, HDR), draw(model + flakeDraw, L.draw, HDR, over, true), compute(model + flakeSim, L.sim),
    ]);
    return { inside, flakes: fl, sim };
  };

  const ready: (WorldPipelines | undefined)[] = [];
  const [first, stageP, glassP, sparkP, blurP, clearP, downP, upP, gradeP, resolveP, edgesP] = await Promise.all([
    buildWorld(0),
    draw(common + stage, L.stage, HDR), draw(common + glass, L.stage, HDR, plusMasked), draw(common + sparkDraw, L.draw, HDR, plus, true),
    compute(common + snowBlur, L.blur), compute(common + snowBlur, L.blur, 'clear'),
    draw(bloomDown, L.post, HDR), draw(bloomUp, L.post, HDR, plus), draw(common + grade, L.grade, format),
    draw(common + resolve, L.stage, HDR), draw(smoothEdges, L.post, format),
  ]);
  ready[0] = first;
  const rest = Promise.all(worlds.slice(1).map((_, i) => buildWorld(i + 1).then((p) => { ready[i + 1] = p; })));

  const gInside = bind(L.inside, U, samp, snow);
  const gSim = bind(L.sim, U, samp, snow, { buffer: flakes }, { buffer: grid });
  const gBlur = bind(L.blur, U, { buffer: grid }, { buffer: depth }, snow);

  let t: Targets | undefined;
  let turn = 0;
  const targets = (w: number, h: number, scale: number): Targets => {
    const size = `${w}x${h}x${scale}`;
    if (t?.size === size) return t;
    t?.all.forEach((x) => x.destroy());
    const made: GPUTexture[] = [];
    const make = (tw: number, th: number, fmt = HDR) => {
      const x = device.createTexture({ size: [Math.max(1, Math.round(tw)), Math.max(1, Math.round(th))], format: fmt, usage: TARGET | SAMPLED | COPY_SRC });
      made.push(x); return x.createView();
    };
    const scene = make(w * scale, h * scale), hdr = make(w, h), ldr = make(w, h, format), smooth = [make(w, h), make(w, h)];
    const bloom = Array.from({ length: BLOOM }, (_, i) => make(w / 2 ** (i + 1), h / 2 ** (i + 1)));
    t = {
      size, scene, hdr, bloom, all: made,
      ldr, smooth,
      resolve: smooth.map((_, i) => bind(L.stage, U, samp, scene, smooth[1 - i])),
      draw: smooth.map((v) => bind(L.draw, U, samp, snow, { buffer: flakes }, v)),
      stage: smooth.map((v) => bind(L.stage, U, samp, v, names.createView())),
      edges: bind(L.post, ldr, samp),
      down: bloom.map((_, i) => bind(L.post, i ? bloom[i - 1] : hdr, samp)),
      up: bloom.slice(0, -1).map((_, i) => bind(L.post, bloom[i + 1], samp)),
      grade: bind(L.grade, hdr, samp, bloom[0], U),
    };
    return t;
  };

  return {
    /** Resolves once the shaders of every world are compiled. */
    rest,
    has: (world: number) => !!ready[world],
    /** `scale` is the resolution of the ray-marched world relative to the screen. */
    frame(sim: Sim, target: GPUTextureView, w: number, h: number, scale: number, timing?: GPURenderPassTimestampWrites) {
      const kept = t;
      const r = targets(w, h, scale);
      turn = 1 - turn;
      const world = ready[sim.world] ?? first;
      const u = sim.uniforms;
      const enc = device.createCommandEncoder();
      const pass = (view: GPUTextureView, load: GPULoadOp = 'clear', tw?: GPURenderPassTimestampWrites) =>
        enc.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 0] }], timestampWrites: tw });
      const tri = (p: GPURenderPassEncoder, pipe: GPURenderPipeline, g: GPUBindGroup) => { p.setPipeline(pipe); p.setBindGroup(0, g); p.draw(3); };

      u[0] = w; u[1] = h; u[13 * 4 + 3] = scale;
      if (r !== kept) u[18 * 4 + 3] = 1;
      device.queue.writeBuffer(uniform, 0, u);

      const c = enc.beginComputePass();
      c.setBindGroup(0, gBlur); c.setPipeline(clearP); c.dispatchWorkgroups((GRID * GRID) / 64);
      c.setBindGroup(0, gSim); c.setPipeline(world.sim); c.dispatchWorkgroups(Math.ceil(sim.flakes / 64));
      c.setBindGroup(0, gBlur); c.setPipeline(blurP); c.dispatchWorkgroups(GRID / 8, GRID / 8);
      c.end();

      const inside = pass(r.scene, 'clear', timing);
      tri(inside, world.inside, gInside);
      inside.end();

      const box = sim.bounds(w, h);
      const steady = pass(r.smooth[turn]);
      steady.setScissorRect(...box);
      tri(steady, resolveP, r.resolve[turn]);
      steady.end();

      const main = pass(r.hdr);
      tri(main, stageP, r.stage[turn]);
      main.setBindGroup(0, r.draw[turn]); main.setPipeline(world.flakes); main.draw(4, Math.round(sim.flakes * worlds[sim.world].density));
      if (sim.world === 4) { main.setPipeline(sparkP); main.draw(4, SPARKS * 4 * 6); }
      main.setScissorRect(...box);
      tri(main, glassP, r.stage[turn]);
      main.end();

      r.bloom.forEach((v, i) => { const p = pass(v); tri(p, downP, r.down[i]); p.end(); });
      for (let i = BLOOM - 2; i >= 0; i--) { const p = pass(r.bloom[i], 'load'); tri(p, upP, r.up[i]); p.end(); }
      const graded = pass(r.ldr); tri(graded, gradeP, r.grade); graded.end();
      const out = pass(target); tri(out, edgesP, r.edges); out.end();
      device.queue.submit([enc.finish()]);
    },
    destroy() { t?.all.forEach((x) => x.destroy()); device.destroy(); },
  };
}
