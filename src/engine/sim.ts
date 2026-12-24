import { worlds } from './worlds/index.ts';

type V3 = [number, number, number];
export type GlobeEvent =
  | { type: 'tap'; strength: number }
  | { type: 'storm' }
  | { type: 'world'; world: number; first: boolean }
  | { type: 'thunder'; delay: number }
  | { type: 'firework' };

export const UNIFORM_FLOATS = 35 * 4;
const PIVOT = -1.36;
const FIREWORKS = 6;
const SPARK_COLORS: V3[] = [[1, 0.55, 0.16], [1, 0.16, 0.2], [0.2, 0.75, 1], [0.35, 1, 0.45], [0.8, 0.35, 1], [1, 0.85, 0.5]];

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Evenly spread points between 0 and 1. */
const halton = (i: number, base: number) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/** The globe as a toy on a table: how it turns, rocks and sloshes, and which world it holds. */
export class Sim {
  readonly uniforms = new Float32Array(UNIFORM_FLOATS);
  onEvent: (e: GlobeEvent) => void = () => {};
  world = 0;
  found = 1;
  time = 0;
  flakes = 12000;

  private frame = 0;
  private yaw = 0;
  private yawVel = 0;
  private dragging = false;
  private idle = 0;
  private tilt = { x: 0, z: 0, vx: 0, vz: 0 };
  private shift: V3 = [0, 0, 0];
  private shiftVel: V3 = [0, 0, 0];
  private liquid = 0;
  private slosh: V3 = [0, 0, 0];
  private energy = 0.32;
  private storm = -1;
  private calm = 0;
  private fog = 0;
  private pulse = 0;
  private lastTap: V3 = [0, 1, 0];
  private tapAge = 99;
  private gravity: V3 = [0, -1, 0];
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private diving = false;
  private dive = 0;
  private flash: V3 = [0, 0, 0];
  private bolt = { age: 99, seed: 1, next: 2.5 };
  private rockets = Array.from({ length: FIREWORKS }, () => ({ p: [0, 0, 0] as V3, c: [0, 0, 0] as V3, t: -99, seed: 0 }));
  private nextRocket = 0.6;
  private slot = 0;
  private mood: number[] = worlds.map((_, i) => (i === 0 ? 1 : 0));
  private axes: [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  private centre: V3 = [0, 0, 0];
  private oldEye?: { p: V3; r: V3; u: V3; f: V3; focal: number };
  private cam = { p: [0, 0, 6] as V3, r: [1, 0, 0] as V3, u: [0, 1, 0] as V3, f: [0, 0, -1] as V3, focal: 5 };

  /** Finger down on the globe. x, y in 0..1 of the canvas. Returns false when the glass was missed. */
  tap(x: number, y: number, aspect: number): boolean {
    const hit = this.pick(x, y, aspect);
    if (!hit) return false;
    this.idle = 0;
    this.lastTap = hit;
    this.tapAge = 0;
    this.pulse = 1;
    const w = this.toWorld(hit);
    this.tilt.vx += -0.55 * (0.4 + Math.abs(w[1])) * Math.sign(w[2] || 1);
    this.tilt.vz += 0.95 * w[0] + (Math.random() - 0.5) * 0.35;
    this.yawVel += w[0] * 0.5;
    this.energy = Math.min(this.energy + 0.19, 1.4);
    this.slosh = add(this.slosh, hit, -0.5);
    this.onEvent({ type: 'tap', strength: clamp(this.energy, 0.3, 1) });
    if (this.world === 2) this.strike();
    if (this.world === 4) this.launch([hit[0] * 0.55, clamp(hit[1] * 0.5 + 0.42, 0.25, 0.62), hit[2] * 0.25 - 0.1]);
    return true;
  }

  dragStart() { this.dragging = true; this.yawVel = 0; }
  dragBy(dx: number, dy: number) {
    this.idle = 0;
    this.yaw += dx;
    this.yawVel = this.yawVel * 0.6 + dx * 60 * 0.4;
    this.look.ty = clamp(this.look.ty + dy * 0.25, -0.12, 0.28);
  }
  dragEnd() { this.dragging = false; }

  /** Press and hold: lean in close, time slows down. */
  hold(on: boolean) { this.diving = on; }

  /** Phone moved. `a`: push without gravity, `g`: direction of gravity; both in g, screen axes. */
  motion(a: V3, g: V3, dt: number) {
    const force = len(a);
    const local = this.toLocal(a);
    if (force > 0.12) this.slosh = add(this.slosh, local, -dt * 9);
    this.shiftVel = add(this.shiftVel, a, -dt * 5);
    this.tilt.vz += a[0] * dt * 7;
    this.tilt.vx += -a[2] * dt * 4;
    if (force > 0.8) { this.energy = Math.min(this.energy + (force - 0.8) * dt * 2.1, 1.5); this.idle = 0; }
    // Phones are held leaning back, so part of "down" is kept even when the phone lies flat.
    this.gravity = unit([g[0] * 1.1, g[1] - 0.45, clamp(g[2], -0.4, 0.4) * 0.4]);
    this.look.tx = clamp(-g[0] * 0.30, -0.35, 0.35);
  }

  /** Point the camera with a mouse, where there is no motion sensor. */
  lookAt(x: number) { this.look.tx = x * 0.16; }

  shake() { this.energy = 1.5; this.slosh = [Math.random() * 3 - 1.5, 1.6, Math.random() - 0.5]; this.tilt.vz += 2.2; }
  show(world: number) { this.setWorld(world); this.mood = worlds.map((_, i) => (i === world ? 1 : 0)); }

  step(dtReal: number, aspect: number) {
    const real = Math.min(dtReal, 1 / 20);
    this.dive += (Number(this.diving) - this.dive) * (1 - Math.exp(-real * 3.2));
    const dt = real * (1 - 0.78 * this.dive);
    this.time += dt;
    this.frame++;
    this.tapAge += dt;
    this.idle += real;
    this.pulse *= Math.exp(-dt * 1.7);

    this.turn(real);
    this.liquid += (this.yawVel - this.liquid) * (1 - Math.exp(-dt * 0.55));
    this.slosh = this.slosh.map((v) => clamp(v, -3.2, 3.2) * Math.exp(-dt * 1.5)) as V3;
    this.energy *= Math.exp(-dt * 0.55);
    this.weather(dt);
    if (this.world === 2) this.lightning(dt);
    if (this.world === 4) this.fireworks(dt);
    this.flash = this.flash.map((v) => v * Math.exp(-dt * 7)) as V3;
    this.mood = this.mood.map((m, i) => m + (Number(i === this.world) - m) * (1 - Math.exp(-dt * 2.2)));
    this.aim(real, aspect);
    this.write(dt);
  }

  private turn(dt: number) {
    if (!this.dragging) {
      this.yaw += this.yawVel * dt;
      this.yawVel *= Math.exp(-dt * 0.9);
      this.look.ty *= Math.exp(-dt * 0.5);
      // Left alone, the globe drifts back until its name plate faces you.
      if (this.idle > 3.5) {
        const home = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
        this.yawVel += (-home * 1.1 - this.yawVel * 1.4) * dt * smooth((this.idle - 3.5) / 3);
        this.yawVel += Math.sin(this.time * 0.35) * 0.05 * dt;
      }
    } else { this.yawVel *= Math.exp(-dt * 8); }
    const steps = 4; const h = dt / steps; const t = this.tilt;
    for (let i = 0; i < steps; i++) {
      t.vx += (-190 * t.x - 5.5 * t.vx) * h; t.x += t.vx * h;
      t.vz += (-190 * t.z - 5.5 * t.vz) * h; t.z += t.vz * h;
      for (let k = 0; k < 3; k++) {
        this.shiftVel[k] += (-160 * this.shift[k] - 11 * this.shiftVel[k]) * h;
        this.shift[k] = clamp(this.shift[k] + this.shiftVel[k] * h, -0.12, 0.12);
      }
    }
    t.x = clamp(t.x, -0.16, 0.16); t.z = clamp(t.z, -0.16, 0.16);
  }

  /** A hard enough shake becomes a white-out, and the world changes behind it. */
  private weather(dt: number) {
    this.calm -= dt;
    if (this.storm < 0 && this.energy > 0.95 && this.calm <= 0) {
      this.storm = 0;
      this.onEvent({ type: 'storm' });
    }
    let fog = 0.10 * smooth((this.energy - 0.3) * 1.4);
    if (this.storm >= 0) {
      const before = this.storm;
      this.storm += dt;
      this.energy = Math.max(this.energy, 1.15 * (1 - smooth((this.storm - 1.3) / 0.8)));
      if (before < 1.25 && this.storm >= 1.25) this.setWorld(this.pickWorld());
      fog = Math.max(fog, smooth(this.storm / 1.05) * (1 - smooth((this.storm - 1.45) / 2.6)));
      if (this.storm > 4.2) { this.storm = -1; this.calm = 1.2; }
    }
    this.fog = fog;
  }

  private pickWorld() {
    const last = worlds.length - 1;
    for (let i = 1; i < last; i++) if (!((this.found >> i) & 1)) return i;
    if (!((this.found >> last) & 1)) return last;
    let next = this.world;
    while (next === this.world) next = Math.floor(Math.random() * worlds.length);
    return next;
  }

  private setWorld(world: number) {
    const first = !((this.found >> world) & 1);
    this.world = world;
    this.found |= 1 << world;
    this.flash = [0, 0, 0];
    this.bolt.next = 1.8;
    this.nextRocket = 1.6;
    for (const r of this.rockets) r.t = -99;
    this.onEvent({ type: 'world', world, first });
  }

  private strike() {
    if (this.bolt.age < 0.35) return;
    this.bolt = { age: 0, seed: 1 + Math.random() * 97, next: 3.5 + Math.random() * 6 };
    this.onEvent({ type: 'thunder', delay: 0.25 + Math.random() * 0.6 });
  }
  private lightning(dt: number) {
    const b = this.bolt;
    b.age += dt; b.next -= dt;
    if (b.next < 0) this.strike();
    const hit = b.age < 0.07 || (b.age > 0.14 && b.age < 0.22) || (b.age > 0.31 && b.age < 0.34);
    if (hit) this.flash = [0.85, 1.0, 1.5];
  }

  private launch(p: V3) {
    const c = SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)];
    this.rockets[this.slot] = { p, c, t: this.time, seed: Math.random() };
    this.slot = (this.slot + 1) % FIREWORKS;
    this.flash = add(this.flash, c, 0.55);
    this.onEvent({ type: 'firework' });
  }
  private fireworks(dt: number) {
    this.nextRocket -= dt;
    if (this.nextRocket > 0) return;
    this.nextRocket = Math.random() < 0.35 ? 0.22 : 0.9 + Math.random() * 1.5;
    const a = Math.random() * 6.28; const r = 0.34 * Math.sqrt(Math.random());
    this.launch([Math.cos(a) * r, 0.22 + Math.random() * 0.26, Math.sin(a) * r * 0.6 - 0.2]);
  }

  private aim(dt: number, aspect: number) {
    const l = this.look; const k = 1 - Math.exp(-dt * 5);
    l.x += (l.tx - l.x) * k; l.y += (l.ty - l.y) * k;
    const d = 6.1 - 2.75 * smooth(this.dive);
    const el = 0.155 + l.y; const az = l.x + Math.sin(this.time * 0.17) * 0.018;
    const target: V3 = [0, -0.17 + 0.05 * this.dive, 0];
    const p: V3 = [target[0] + Math.sin(az) * Math.cos(el) * d, target[1] + Math.sin(el) * d, target[2] + Math.cos(az) * Math.cos(el) * d];
    const f = unit(add(target, p, -1)); const r = unit(cross(f, [0, 1, 0]));
    this.cam = { p, r, u: cross(r, f), f, focal: 5.1 * Math.min(1, 1 / aspect / 1.62) };

    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cx = Math.cos(this.tilt.x), sx = Math.sin(this.tilt.x), cz = Math.cos(this.tilt.z), sz = Math.sin(this.tilt.z);
    const apply = (v: V3): V3 => {
      const a: V3 = [cy * v[0] + sy * v[2], v[1], -sy * v[0] + cy * v[2]];
      const b: V3 = [a[0], cx * a[1] - sx * a[2], sx * a[1] + cx * a[2]];
      return [cz * b[0] - sz * b[1], sz * b[0] + cz * b[1], b[2]];
    };
    this.axes = [apply([1, 0, 0]), apply([0, 1, 0]), apply([0, 0, 1])];
    const lift = 0.95 * (Math.abs(Math.sin(this.tilt.x)) + Math.abs(Math.sin(this.tilt.z)));
    this.centre = add(add([0, PIVOT + lift, 0], this.axes[1], -PIVOT), [this.shift[0], Math.max(this.shift[1], 0), this.shift[2]]);
  }

  /** The part of the canvas the glass covers: x, y, width, height in pixels. */
  bounds(w: number, h: number): [number, number, number, number] {
    const c = this.cam; const v = add(this.centre, c.p, -1); const z = dot(v, c.f);
    const k = (c.focal / z) * w * 0.5; const r = k * 1.06 + 2;
    const x = w / 2 + dot(v, c.r) * k, y = h / 2 - dot(v, c.u) * k;
    const x0 = clamp(Math.floor(x - r), 0, w - 1), y0 = clamp(Math.floor(y - r), 0, h - 1);
    return [x0, y0, clamp(Math.ceil(x + r), x0 + 1, w) - x0, clamp(Math.ceil(y + r), y0 + 1, h) - y0];
  }

  private toLocal(v: V3): V3 { return [dot(v, this.axes[0]), dot(v, this.axes[1]), dot(v, this.axes[2])]; }
  private toWorld(v: V3): V3 { return add(add(add([0, 0, 0], this.axes[0], v[0]), this.axes[1], v[1]), this.axes[2], v[2]); }

  private pick(x: number, y: number, aspect: number): V3 | null {
    const c = this.cam; const px = x * 2 - 1; const py = (1 - y * 2) / aspect;
    const rd = unit(add(add(add([0, 0, 0], c.r, px), c.u, py), c.f, c.focal));
    const ro = add(c.p, this.centre, -1);
    const b = dot(ro, rd); const h = b * b - dot(ro, ro) + 1.08;
    if (h < 0) return null;
    return this.toLocal(unit(add(ro, rd, -b - Math.sqrt(h))));
  }

  private write(dt: number) {
    const o = this.uniforms; const c = this.cam;
    const eye = { p: this.toLocal(add(c.p, this.centre, -1)), r: this.toLocal(c.r), u: this.toLocal(c.u), f: this.toLocal(c.f), focal: c.focal };
    const old = this.oldEye ?? eye;
    const mix = (f: (w: (typeof worlds)[number]) => V3): V3 => {
      let s: V3 = [0, 0, 0]; let w = 0;
      worlds.forEach((x, i) => { s = add(s, f(x), this.mood[i]); w += this.mood[i]; });
      return [s[0] / w, s[1] / w, s[2] / w];
    };
    const put = (i: number, v: V3, w = 0) => { o[i * 4] = v[0]; o[i * 4 + 1] = v[1]; o[i * 4 + 2] = v[2]; o[i * 4 + 3] = w; };
    o[2] = this.time; o[3] = dt;
    put(1, c.p, c.focal); put(2, c.r, this.dive); put(3, c.u, this.fog); put(4, c.f, this.pulse);
    put(5, this.axes[0], this.world); put(6, this.axes[1], this.found); put(7, this.axes[2], this.frame % 4096);
    put(8, this.centre, this.flakes);
    put(9, unit(this.toLocal(this.gravity)), this.energy);
    put(10, this.slosh, this.liquid - this.yawVel);
    put(11, this.lastTap, this.tapAge);
    put(12, this.flash, this.bolt.seed);
    put(13, mix((w) => w.glow)); put(14, mix((w) => w.bokeh[0])); put(15, mix((w) => w.bokeh[1])); put(16, mix((w) => w.room)); put(17, mix((w) => w.fog));
    put(18, [halton(this.frame % 16 + 1, 2) - 0.5, halton(this.frame % 16 + 1, 3) - 0.5, 0], this.oldEye ? 0 : 1);
    put(19, old.p, old.focal); put(20, old.r); put(21, old.u); put(22, old.f);
    this.oldEye = eye;
    this.rockets.forEach((r, i) => { put(23 + i, r.p, r.t); put(23 + FIREWORKS + i, r.c, r.seed); });
  }
}
