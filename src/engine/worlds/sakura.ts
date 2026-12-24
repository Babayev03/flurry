/** Sakura Snow: the flakes become petals. */
export const sakura = /* wgsl */ `
const SNOW_TINT = vec3f(1.0, 0.52, 0.64);
const MOON_DIR = vec3f(-0.62, 0.55, 0.50);
const MOON_COL = vec3f(1.05, 0.58, 0.42);
const AMB_TOP = vec3f(0.20, 0.13, 0.27);
const AMB_LOW = vec3f(0.09, 0.05, 0.06);
const POND = -0.505;

const CLUMPS = array<vec4f, 9>(
  vec4f(0.30, 0.20, -0.16, 0.185), vec4f(0.50, 0.12, -0.05, 0.150), vec4f(0.12, 0.15, -0.10, 0.140),
  vec4f(0.36, 0.34, -0.24, 0.150), vec4f(0.52, 0.16, -0.30, 0.150), vec4f(0.20, 0.27, -0.32, 0.140),
  vec4f(0.64, 0.02, -0.16, 0.100), vec4f(0.02, 0.05, -0.02, 0.090), vec4f(0.42, 0.08, 0.10, 0.095));
const GATE = vec3f(-0.30, -0.47, -0.08);
const LANTERN = vec3f(0.44, -0.46, 0.30);

fn pond(q: vec2f) -> f32 { return length((q - vec2f(-0.10, 0.42)) * vec2f(0.85, 1.35)) - 0.36 + 0.03 * sin(q.x * 10.0 + 1.0); }
fn ground(q: vec2f) -> f32 {
  var h = -0.465 + 0.05 * smoothstep(0.2, 0.7, q.x) + 0.018 * sin(q.x * 7.0) * cos(q.y * 6.0) - 0.22 * smoothstep(0.62, 1.0, length(q));
  h += 0.10 * smoothstep(-0.35, -0.75, q.y);
  return h - 0.09 * smoothstep(0.04, -0.07, pond(q));
}

fn map(p: vec3f) -> vec2f {
  if (p.y > 0.57) { return vec2f(p.y - 0.52, 0.0); }
  let s = snowAt(p.xz);
  var r = vec2f((p.y - ground(p.xz) - s * 0.012) * 0.8, M_SNOW);
  r = near(r, vec2f(max(p.y - POND, pond(p.xz) - 0.03), M_WATER));

  let t0 = vec3f(0.33, -0.46, -0.16);
  let far = length((p - vec3f(0.33, 0.06, -0.14)) * vec3f(0.9, 0.85, 1.0)) - 0.52;
  if (far > 0.05) { r = near(r, vec2f(far, M_LEAF)); }
  else {
    var tr = sdCapsule(p, t0, vec3f(0.26, -0.22, -0.13), 0.052, 0.034);
    tr = smin(tr, sdCapsule(p, vec3f(0.26, -0.22, -0.13), vec3f(0.34, 0.06, -0.18), 0.034, 0.020), 0.03);
    tr = smin(tr, sdCapsule(p, vec3f(0.26, -0.22, -0.13), vec3f(0.10, 0.08, -0.08), 0.026, 0.012), 0.03);
    tr = smin(tr, sdCapsule(p, vec3f(0.31, -0.05, -0.16), vec3f(0.54, 0.08, -0.10), 0.020, 0.010), 0.03);
    tr = smin(tr, sdCapsule(p, vec3f(0.33, -0.46, -0.16), vec3f(0.42, -0.50, -0.08), 0.030, 0.010), 0.04);
    tr = smin(tr, sdCapsule(p, vec3f(0.33, -0.46, -0.16), vec3f(0.24, -0.50, -0.06), 0.028, 0.010), 0.04);
    r = near(r, vec2f((tr + 0.006 * sin(p.y * 60.0 + p.x * 40.0)) * 0.8, M_WOOD));
    var lf = 1e5;
    for (var i = 0; i < 9; i++) { let c = CLUMPS[i]; lf = smin(lf, length((p - c.xyz) * vec3f(1.0, 1.25, 1.0)) - c.w * 0.92, 0.035); }
    if (lf < 0.08) { lf += 0.075 * (noise3(p * 19.0) - 0.5) + 0.045 * (noise3(p * 44.0) - 0.5); }
    r = near(r, vec2f(lf * 0.55, M_LEAF));
  }

  var g = p - GATE;
  let far2 = length(g - vec3f(0, 0.22, 0)) - 0.36;
  if (far2 > 0.05) { r = near(r, vec2f(far2, M_RED)); }
  else {
    let t = rot(g.xz, 0.30); g = vec3f(t.x, g.y, t.y);
    let ax = abs(g.x); let bend = 0.42 * ax * ax;
    let lean = ax - 0.165 + g.y * 0.045;
    r = near(r, vec2f(sdCapsule(vec3f(lean, g.y, g.z), vec3f(0, -0.05, 0), vec3f(0, 0.375, 0), 0.0185, 0.0165), M_RED));
    r = near(r, vec2f(sdCyl(vec3f(ax - 0.165, g.y, g.z), 0.026, 0.026), M_COAL));
    r = near(r, vec2f(sdBox(g - vec3f(0, 0.305, 0), vec3f(0.205, 0.0125, 0.010)), M_RED));
    r = near(r, vec2f(sdBox(g - vec3f(0, 0.345, 0), vec3f(0.014, 0.030, 0.008)), M_RED));
    r = near(r, vec2f(sdBox(vec3f(g.x, g.y - 0.388 - bend, g.z), vec3f(0.240, 0.0125, 0.017)) * 0.85, M_RED));
    r = near(r, vec2f(sdBox(vec3f(g.x, g.y - 0.411 - bend, g.z), vec3f(0.262, 0.0105, 0.025)) * 0.85, M_COAL));
  }

  let l = p - LANTERN;
  let far3 = length(l - vec3f(0, 0.09, 0)) - 0.15;
  if (far3 > 0.05) { r = near(r, vec2f(far3, M_ROCK)); }
  else {
    var st = sdCyl(l - vec3f(0, 0.005, 0), 0.040, 0.012);
    st = min(st, sdCyl(l - vec3f(0, 0.055, 0), 0.015, 0.045));
    st = min(st, sdCyl(l - vec3f(0, 0.103, 0), 0.038, 0.007));
    st = min(st, max(max(abs(l.x), abs(l.z)) - 0.056 * clamp((0.195 - l.y) / 0.045, 0.0, 1.0), max(0.152 - l.y, l.y - 0.2)) * 0.8);
    st = min(st, length(l - vec3f(0, 0.196, 0)) - 0.009);
    st = min(st, sdBox(vec3f(abs(l.x) - 0.024, l.y - 0.13, abs(l.z) - 0.024), vec3f(0.005, 0.024, 0.005)));
    r = near(r, vec2f(st, M_ROCK));
    r = near(r, vec2f(sdBox(l - vec3f(0, 0.13, 0), vec3f(0.021)), M_LAMP));
  }

  var b = p - vec3f(-0.13, -0.50, 0.42);
  let far4 = length(b) - 0.26;
  if (far4 > 0.05) { return near(r, vec2f(far4, M_RED)); }
  let tb = rot(b.xz, -0.20); b = vec3f(tb.x, b.y, tb.y);
  let arch = 0.085 - 2.1 * b.x * b.x;
  let deck = max(abs(b.y - arch) - 0.007, max(abs(b.z) - 0.052, abs(b.x) - 0.20)) * 0.7;
  r = near(r, vec2f(deck, M_WOOD));
  let rail = max(length(vec2f(b.y - arch - 0.058, abs(b.z) - 0.048)) - 0.0055, abs(b.x) - 0.205) * 0.7;
  let px = (fract(b.x / 0.066) - 0.5) * 0.066;
  let post = max(sdBox2(vec2f(px, abs(b.z) - 0.048), vec2f(0.0042)), max(abs(b.y - arch - 0.03) - 0.034, abs(b.x) - 0.20)) * 0.8;
  return near(r, vec2f(min(rail, post), M_RED));
}

fn surface(p: vec3f, n: vec3f, m: f32) -> Surface {
  var s = Surface(vec3f(1), vec3f(0), 0.05);
  if (m == M_SNOW) {
    let moss = mix(vec3f(0.07, 0.13, 0.045), vec3f(0.16, 0.20, 0.06), noise3(p * 26.0));
    let path = smoothstep(0.075, 0.055, abs(p.x + 0.28 + 0.22 * (p.z + 0.1) - 0.02 * sin(p.z * 20.0))) * step(p.z, 0.16);
    let base = mix(moss, vec3f(0.33, 0.29, 0.27) * (0.7 + 0.5 * noise3(p * 50.0)), path);
    let c = snowAt(p.xz);
    s.albedo = mix(base, SNOW_TINT * (0.75 + 0.4 * noise3(p * 95.0)), smoothstep(0.18, 0.78, c * 0.75 + 0.55 * noise3(p * 36.0) - 0.06));
  } else if (m == M_LEAF) {
    let k = noise3(p * 40.0);
    s.albedo = mix(vec3f(0.85, 0.20, 0.36), vec3f(1.0, 0.66, 0.74), k * 0.6 + 0.4 * smoothstep(-0.05, 0.35, p.y));
    s.emit = vec3f(0.16, 0.035, 0.06) * (0.6 + k + u.camF.w);
  } else if (m == M_WOOD) { s.albedo = vec3f(0.10, 0.055, 0.045); }
  else if (m == M_RED) { s.albedo = vec3f(0.78, 0.085, 0.035); s.gloss = 0.35; }
  else if (m == M_COAL) { s.albedo = vec3f(0.03, 0.028, 0.035); s.gloss = 0.35; }
  else if (m == M_ROCK) { s.albedo = vec3f(0.27, 0.26, 0.27) * (0.7 + 0.5 * noise3(p * 70.0)); }
  else if (m == M_LAMP) { s.albedo = vec3f(1); s.emit = vec3f(1.0, 0.60, 0.22) * 7.0; }
  else if (m == M_WATER) {
    let f = smoothstep(0.68, 0.74, noise2(p.xz * 42.0 + 0.15 * sin(u.res.z * 0.4))) * clamp(snowAt(p.xz) * 2.0 + 0.3, 0.0, 1.0);
    s.albedo = mix(vec3f(0.03, 0.05, 0.07), SNOW_TINT, f); s.gloss = 1.0 - f;
  }
  return s;
}

const LIGHTS = 2;
const L_POS = array<vec4f, 2>(vec4f(0.44, -0.33, 0.30, 0.10), vec4f(0.33, -0.10, 0.10, 0.25));
const L_COL = array<vec3f, 2>(vec3f(1.0, 0.55, 0.20), vec3f(1.0, 0.40, 0.45) * 0.3);

fn sky(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  let e = ro + rd * te;
  var c = mix(vec3f(1.05, 0.42, 0.26), vec3f(0.62, 0.20, 0.36), smoothstep(-0.40, 0.12, e.y));
  c = mix(c, vec3f(0.13, 0.08, 0.28), smoothstep(-0.02, 0.75, e.y)) * 0.42;
  let q = vec2f(atan2(e.x, -e.z) * 2.0, e.y * 9.0);
  let cloud = smoothstep(0.50, 0.85, fbm2(q + vec2f(u.res.z * 0.02, 0.0)));
  c += vec3f(0.34, 0.12, 0.12) * cloud * smoothstep(0.8, 0.0, e.y);
  let d = length(e - normalize(vec3f(-0.36, 0.08, -0.90)) * INNER);
  c = mix(c, vec3f(1.5, 0.80, 0.42), smoothstep(0.262, 0.252, d)) + vec3f(0.9, 0.33, 0.18) * 0.012 / (d * d + 0.06);
  return c;
}
fn air(ro: vec3f, rd: vec3f, t: f32, px: vec2f) -> vec3f { return vec3f(0); }
fn wet() -> f32 { return 0.0; }
`;
