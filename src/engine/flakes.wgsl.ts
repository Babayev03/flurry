/** The snow: a compute pass moves every flake, a render pass draws them through the glass. */
export const flakeSim = /* wgsl */ `
struct Flake { pos: vec3f, rest: f32, vel: vec3f, seed: f32 };
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var snowTex: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> flakes: array<Flake>;
@group(0) @binding(4) var<storage, read_write> grid: array<atomic<u32>>;

/** Swirling flow with no sources or sinks (ABC flow), so flakes never bunch up. */
fn abc(p: vec3f) -> vec3f { return vec3f(sin(p.z) + 0.8 * cos(p.y), 0.9 * sin(p.x) + cos(p.z), 0.8 * sin(p.y) + 0.9 * cos(p.x)); }
fn swirl(p: vec3f, t: f32) -> vec3f {
  return 0.55 * abc(p * 3.3 + vec3f(t * 0.7, -t * 0.4, t * 0.5)) + 0.35 * abc(p.yzx * 7.7 + vec3f(-t, t * 1.3, t * 0.9)) + 0.18 * abc(p.zxy * 15.0 + vec3f(t * 1.9, t, -t * 1.6));
}

@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(u.objT.w)) { return; }
  var f = flakes[i];
  let dt = u.res.w; let time = u.res.z;
  let energy = u.grav.w;
  let g = u.grav.xyz;
  let frame = u.objZ.w;
  let rnd = hash13(f.seed * 317.0 + fract(frame * 0.0137) * 991.0);
  let size = fract(f.seed * 57.31);
  let petal = f32(u.objX.w == 3.0);

  // The liquid: spin around the axis, plus a vortex that always follows the glass wall.
  let r2 = dot(f.pos, f.pos);
  var flow = u.slosh.w * vec3f(f.pos.z, 0.0, -f.pos.x) * smoothstep(1.02, 0.80, r2);
  flow += u.slosh.xyz * (1.0 - 2.0 * r2) + dot(u.slosh.xyz, f.pos) * f.pos;
  // A storm turns the whole globe: round the axis, up through the middle, down along the glass.
  let gale = min(energy * energy, 1.6);
  flow += gale * vec3f(f.pos.z, 0.0, -f.pos.x) * (1.2 + 0.9 * size);
  flow += gale * 0.75 * (vec3f(0, 1.0 - 2.0 * r2, 0) + f.pos.y * f.pos);
  flow += swirl(f.pos, time) * (0.035 + 0.02 * petal + 0.75 * energy);

  // No flow through the glass.
  let wall = f.pos / sqrt(r2 + 1e-5);
  flow -= wall * max(dot(flow, wall), 0.0) * smoothstep(0.50, 0.86, r2);

  let near = f.pos - u.tap.xyz;
  let hitWave = exp(-dot(near, near) * 7.0) * exp(-u.tap.w * 9.0) * step(u.tap.w, 0.5);

  if (f.rest > 0.0) {
    f.rest += dt;
    let kick = length(u.slosh.xyz) * 0.9 + energy * 1.6 + hitWave * 7.0 + max(abs(u.slosh.w) - 0.7, 0.0);
    let loose = kick * kick * 5.0 * dt;
    if (rnd.x < loose) {
      f.rest = 0.0;
      f.vel = normalize(f.pos * vec3f(1, 0, 1) + (rnd - 0.5) * 1.2 + vec3f(0, 0.9, 0)) * (0.3 + 0.9 * rnd.y) * min(kick, 1.6);
      f.pos += vec3f(0, 0.012, 0);
    } else if (f.rest > (3.0 + 46.0 * fract(f.seed * 91.7)) * select(1.0, 0.45, u.objX.w == 4.0)) {
      // Snow that has lain long enough is quietly returned to the sky.
      let a = rnd.x * 6.2832; let q = sqrt(rnd.y) * 0.88;
      f.pos = vec3f(cos(a) * q, 0.0, sin(a) * q);
      f.pos.y = sqrt(max(0.90 - q * q, 0.0)) * (0.75 + 0.25 * rnd.z);
      f.vel = vec3f(0); f.rest = 0.0;
    }
  } else {
    let fall = g * mix(0.075, 0.150, size) * (1.0 - 0.35 * petal);
    let flutter = vec3f(sin(time * (1.3 + size * 2.0) + f.seed * 90.0), 0.0, cos(time * (1.1 + size * 1.7) + f.seed * 70.0)) * (0.022 + 0.05 * petal);
    let drag = 1.0 - exp(-dt * mix(5.5, 3.0, size));
    f.vel += (flow + fall + flutter - f.vel) * drag;
    f.vel += (rnd - 0.5) * gale * dt * 26.0;
    f.vel += normalize(near + vec3f(1e-4) - u.tap.xyz * 0.35) * hitWave * dt * 30.0;
    f.pos += f.vel * dt;

    let r = length(f.pos);
    if (r > 0.945) {
      let n = f.pos / r;
      f.pos = n * 0.945;
      f.vel -= n * max(dot(f.vel, n), 0.0) * 1.15;
    }
    let h = map(f.pos);
    if (h.x < 0.007) {
      let e = vec2f(0.004, 0.0);
      let n = normalize(vec3f(map(f.pos + e.xyy).x - map(f.pos - e.xyy).x, map(f.pos + e.yxy).x - map(f.pos - e.yxy).x, map(f.pos + e.yyx).x - map(f.pos - e.yyx).x) + vec3f(0, 1e-5, 0));
      f.pos += n * (0.008 - h.x);
      let vn = dot(f.vel, n);
      f.vel -= n * min(vn, 0.0) * 1.2;
      f.vel *= 0.86;
      if (dot(n, -g) > 0.35 && energy < 0.45 && length(f.vel) < 0.35) { f.rest = select(0.001, 99.0, h.y == M_WATER); f.vel = vec3f(0); }
    }
  }
  if (any(f.pos != f.pos)) { f.pos = vec3f(0, 0.5, 0); f.vel = vec3f(0); f.rest = 0.0; }
  if (f.rest > 0.0 && f.rest < 90.0) {
    let c = vec2i(clamp((f.pos.xz * 0.5 + 0.5) * 64.0, vec2f(0), vec2f(63)));
    atomicAdd(&grid[u32(c.y * 64 + c.x)], 1u);
  }
  flakes[i] = f;
}
`;

export const snowBlur = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read_write> grid: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> depth: array<f32>;
@group(0) @binding(3) var snowOut: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8) fn cs(@builtin(global_invocation_id) gid: vec3u) {
  let c = vec2i(gid.xy);
  var s = 0.0; var w = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = c + vec2i(x, y);
    if (any(q < vec2i(0)) || any(q > vec2i(63))) { continue; }
    let k = exp(-f32(x * x + y * y) * 0.32);
    s += k * f32(atomicLoad(&grid[u32(q.y * 64 + q.x)])); w += k;
  } }
  // 1.0 = the depth reached when every flake has settled evenly.
  let level = 1.0 - exp(-(s / w) * 3200.0 / u.objT.w * 1.35);
  let i = gid.y * 64u + gid.x;
  let d = mix(depth[i], level * 1.25, 1.0 - exp(-u.res.w * select(1.1, 4.5, level < depth[i])));
  depth[i] = d;
  textureStore(snowOut, c, vec4f(d, 0, 0, 1));
}
@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) gid: vec3u) { atomicStore(&grid[gid.x], 0u); }
`;

/** Where a point inside the liquid appears on screen, found by bisecting the refracted ray. */
const throughGlass = /* wgsl */ `
struct Seen { clip: vec2f, dist: f32, zoom: f32, rim: f32 };
fn seen(p: vec3f) -> Seen {
  let cam = toLocal(u.cam.xyz - u.objT.xyz);
  let cd = length(cam); let ex = cam / cd;
  let px = dot(p, ex);
  var side = p - ex * px; let py = length(side);
  side = select(side / max(py, 1e-5), vec3f(0), py < 1e-5);
  let c = vec2f(cd, 0.0); let q = vec2f(px, py);
  var lo = 0.0; var hi = acos(1.0 / cd);
  var s = vec2f(1, 0);
  for (var i = 0; i < 11; i++) {
    let a = 0.5 * (lo + hi);
    s = vec2f(cos(a), sin(a));
    let d = refract(normalize(s - c), s, ETA);
    let v = q - s * INNER;
    if (d.x * v.y - d.y * v.x < 0.0) { lo = a; } else { hi = a; }
  }
  let hit = ex * s.x + side * s.y;
  let w = toWorld(hit - cam);
  let z = dot(w, u.camF.xyz);
  let ndc = vec2f(dot(w, u.camR.xyz), dot(w, u.camU.xyz)) * u.cam.w / z;
  return Seen(vec2f(ndc.x, ndc.y * u.res.x / u.res.y), length(p - hit * INNER), u.cam.w / z * 1.18, smoothstep(0.05, 0.22, s.x - 1.0 / cd));
}
fn corner(i: u32) -> vec2f { return vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; }
`;

export const flakeDraw = /* wgsl */ `
struct Flake { pos: vec3f, rest: f32, vel: vec3f, seed: f32 };
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var snowTex: texture_2d<f32>;
@group(0) @binding(4) var sceneTex: texture_2d<f32>;
@group(0) @binding(3) var<storage, read> flakes: array<Flake>;
${throughGlass}
struct V {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) light: vec4f,
  @location(2) @interpolate(flat) info: vec4f, // distance, shape, turn, softness
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let f = flakes[ii];
  var o: V;
  let show = 1.0 - smoothstep(0.0, 0.9, f.rest);
  if (show <= 0.0) { o.pos = vec4f(2, 2, 0, 1); return o; }
  let s = seen(f.pos);
  let world = u.objX.w;
  let k = fract(f.seed * 57.31); let hero = step(0.965, fract(f.seed * 13.77));
  let petal = f32(world == 3.0); let gold = f32(world == 4.0);
  var r = mix(0.0034, 0.0070, k * k) + hero * 0.0065 + petal * 0.0052 + gold * 0.0010;
  r *= 1.75 / (0.75 + s.dist);
  let time = u.res.z;
  let spin = time * (0.6 + 2.0 * k) * (0.6 + petal + 1.5 * gold) + f.seed * 60.0;

  // Fast flakes stretch along their motion.
  let vw = toWorld(f.vel);
  let sv = vec2f(dot(vw, u.camR.xyz), dot(vw, u.camU.xyz));
  let speed = length(sv);
  let ax = select(vec2f(1, 0), sv / max(speed, 1e-5), speed > 0.05);
  let long = 1.0 + min(speed * 1.7, 3.2) * (1.0 - 0.6 * petal);
  let c = corner(vi);
  let shaped = max(hero, petal) * step(long, 1.9);
  let off = select((ax * c.x * long + vec2f(-ax.y, ax.x) * c.y / sqrt(long)), c, shaped > 0.5) * r;

  o.pos = vec4f(s.clip + off * vec2f(1.0, u.res.x / u.res.y) * s.zoom, 0, 1);
  o.q = c;

  let n = normalize(f.pos + vec3f(0, 1e-4, 0));
  var l = AMB_TOP * 0.9 + MOON_COL * (0.26 + 0.26 * max(dot(n, normalize(MOON_DIR)), 0.0)) + u.flash.xyz * 0.8;
  for (var i = 0; i < LIGHTS; i++) {
    let v = L_POS[i].xyz - f.pos; let a = L_POS[i].w;
    l += L_COL[i] * a * a / (dot(v, v) + a * a * 0.20) * 0.7;
  }
  let flip = abs(sin(spin * 1.3));
  let spark = pow(abs(sin(spin * 0.9 + f.seed * 9.0)), mix(24.0, 12.0, gold));
  var tint = SNOW_TINT;
  tint = mix(tint, mix(vec3f(1.0, 0.36, 0.52), vec3f(1.0, 0.78, 0.84), k), petal);
  l = l * tint * (1.0 + 3.0 * spark * (1.0 - petal)) + gold * vec3f(1.0, 0.55, 0.14) * (0.06 + 3.6 * spark);
  let soft = smoothstep(0.55, 0.0, s.dist);
  o.light = vec4f(l, show * s.rim * mix(0.95, 0.60, soft) * mix(1.0, 0.7, clamp(long - 1.0, 0.0, 1.0)));
  o.info = vec4f(s.dist, select(0.0, select(2.0, 1.0, petal > 0.5), shaped > 0.5 && gold < 0.5), spin, max(flip, 0.25));
  return o;
}

@fragment fn fs(v: V) -> @location(0) vec4f {
  let d = textureSampleLevel(sceneTex, samp, v.pos.xy / u.res.xy, 0.0).a;
  let vis = smoothstep(-0.012, 0.004, d - v.info.x);
  var a = 0.0; var c = v.light.xyz;
  if (v.info.y == 1.0) {
    var q = rot(v.q, v.info.z); q.y /= v.info.w;
    q.x += 0.12;
    let body = length(vec2f(q.x, q.y * (1.55 + 0.5 * q.x))) - 0.82;
    let notch = 0.16 - length(vec2f(q.x - 0.80, q.y) * vec2f(0.8, 1.0));
    a = smoothstep(0.08, -0.08, max(body, notch));
    c *= 0.75 + 0.35 * q.x + 0.25 * v.info.w;
  } else if (v.info.y == 2.0) {
    var q = rot(v.q, v.info.z * 0.35);
    let k = PI / 3.0; let ang = atan2(q.y, q.x);
    let s = abs((fract(ang / k) - 0.5) * k); let r = length(q);
    let p = vec2f(cos(s), sin(s)) * r;
    var arm = max(p.y - 0.050, r - 0.95);
    arm = min(arm, max(abs(p.y - (p.x - 0.42) * 0.9) - 0.045, max(0.42 - p.x, p.x - 0.68)));
    arm = min(arm, max(abs(p.y - (p.x - 0.20) * 0.9) - 0.040, max(0.20 - p.x, p.x - 0.36)));
    a = smoothstep(0.07, -0.03, arm) + 0.22 * smoothstep(0.9, 0.0, r);
    c *= 1.25;
  } else { a = smoothstep(1.0, 0.25, length(v.q)); }
  a = clamp(a, 0.0, 1.0) * v.light.w * vis;
  return vec4f(c * a, a * 0.85);
}
`;

export const SPARKS = 300;
/** Fireworks. Each spark's path is worked out from its age, so nothing is stored. */
export const sparkDraw = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var sceneTex: texture_2d<f32>;
${throughGlass}
const N = ${SPARKS}u;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) light: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; o.pos = vec4f(2, 2, 0, 1);
  // Four quads per spark: the head and a short tail.
  let slot = ii / (N * 4u); let j = (ii / 4u) % N; let tail = f32(ii % 4u);
  let fw = u.fwPos[slot]; let col = u.fwCol[slot];
  let age = u.res.z - fw.w - tail * 0.028;
  if (fw.w <= 0.0 || age < 0.0 || age > 2.4) { return o; }
  let k = f32(j) + 0.5;
  let y = 1.0 - 2.0 * k / f32(N); let a = k * 2.39996;
  var dir = vec3f(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y));
  let h = hash13(k + col.w * 71.0);
  // Some bursts are a shell within a shell.
  let inner = step(col.w, 0.45) * step(h.y, 0.4);
  let speed = (1.05 + 0.22 * h.x) * mix(1.0, 0.48, inner);
  let reach = (1.0 - exp(-2.6 * age)) / 2.6;
  var p = fw.xyz + dir * speed * reach + u.grav.xyz * age * age * 0.040;
  if (length(p) > 0.94) { return o; }
  let s = seen(p);
  let fade = exp(-age * 1.55) * smoothstep(2.4, 1.5, age);
  let crackle = mix(1.0, step(0.45, hash11(k + floor(u.res.z * 24.0))) * 1.7, smoothstep(0.8, 1.6, age));
  let r = 0.0125 * (1.0 - 0.16 * tail) * (0.6 + 0.4 * fade);
  let c = corner(vi);
  o.pos = vec4f(s.clip + c * r * vec2f(1.0, u.res.x / u.res.y) * s.zoom, 0, 1);
  o.q = c;
  let hot = mix(mix(col.xyz, col.zxy, inner * 0.7), vec3f(1.0, 0.9, 0.75), exp(-age * 9.0) * 0.8);
  o.light = vec4f(hot * fade * crackle * 9.5 * (1.0 - 0.24 * tail), s.dist);
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let d = textureSampleLevel(sceneTex, samp, v.pos.xy / u.res.xy, 0.0).a;
  let g = smoothstep(1.0, 0.0, length(v.q));
  return vec4f(v.light.xyz * g * g * step(v.light.w, d + 0.01), 0.0);
}
`;
