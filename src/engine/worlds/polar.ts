/** Polar Lights: a frozen lake under the aurora. */
export const polar = /* wgsl */ `
const SNOW_TINT = vec3f(0.80, 0.92, 1.0);
const MOON_DIR = vec3f(0.30, 0.80, 0.30);
const MOON_COL = vec3f(0.17, 0.46, 0.44);
const AMB_TOP = vec3f(0.07, 0.14, 0.27);
const AMB_LOW = vec3f(0.05, 0.05, 0.14);

const PEAKS = array<vec4f, 5>( // x, z, height, slope
  vec4f(-0.40, -0.50, 0.24, 1.65), vec4f(0.10, -0.66, 0.36, 1.75), vec4f(0.52, -0.42, 0.10, 1.5),
  vec4f(-0.74, -0.18, -0.08, 1.5), vec4f(0.78, -0.10, -0.16, 1.4));
const PINES = array<vec4f, 9>(
  vec4f(-0.60, 0.16, 0.42, 0.125), vec4f(-0.46, 0.02, 0.33, 0.10), vec4f(-0.72, -0.02, 0.36, 0.11),
  vec4f(0.66, 0.10, 0.38, 0.115), vec4f(0.56, -0.06, 0.28, 0.09), vec4f(0.76, 0.22, 0.27, 0.09),
  vec4f(-0.28, -0.14, 0.24, 0.08), vec4f(0.70, 0.36, 0.17, 0.065), vec4f(-0.64, 0.38, 0.20, 0.075));
const CABIN = vec3f(0.24, -0.47, -0.02);
const ICE = -0.500;

fn shore(q: vec2f) -> f32 { return length((q - vec2f(-0.02, 0.40)) * vec2f(1.0, 1.35)) - 0.46 + 0.05 * sin(q.x * 9.0) * cos(q.y * 7.0); }
/** Height of the land under q. Well above it (y) the rock detail is skipped: a smooth, slightly taller peak is enough. */
fn land(q: vec2f, y: f32) -> f32 {
  var h = -0.47 + 0.012 * sin(q.x * 9.0 + q.y * 6.0) - 0.21 * smoothstep(0.62, 1.0, length(q));
  h -= 0.07 * smoothstep(0.03, -0.06, shore(q));
  if (q.y > 0.12) { return h; }
  var top = h;
  for (var i = 0; i < 5; i++) { let k = PEAKS[i]; top = max(top, k.z - length(q - k.xy) * k.w * 0.80); }
  if (y > top + 0.05 || top == h) { return top; }
  let crag = noise2(q * 9.0) * 0.55 + noise2(q * 21.0) * 0.28;
  for (var i = 0; i < 5; i++) {
    let k = PEAKS[i];
    h = max(h, k.z - length(q - k.xy) * k.w * (0.80 + 0.45 * crag) - 0.05 * crag);
  }
  return h;
}

fn map(p: vec3f) -> vec2f {
  if (p.y > 0.46) { return vec2f(p.y - 0.41, 0.0); }
  let s = snowAt(p.xz);
  var r = vec2f((p.y - land(p.xz, p.y) - s * 0.035) * select(0.75, 0.45, p.z < 0.2), M_SNOW);
  r = near(r, vec2f(max(p.y - ICE, shore(p.xz) - 0.03), M_WATER));
  for (var i = 0; i < 9; i++) {
    let t = PINES[i];
    if (length(p.xz - t.xy) - t.w * 1.15 > r.x) { continue; }
    r = near(r, vec2f(pine(p - vec3f(t.x, -0.49, t.y), t.z, t.w), M_PINE));
  }
  var q = p - CABIN;
  let far = length(q - vec3f(0, 0.10, 0)) - 0.26;
  if (far > 0.05) { return near(r, vec2f(far, M_WALL)); }
  let t = rot(q.xz, 0.30); q = vec3f(t.x, q.y, t.y);
  r = near(r, house(q, vec3f(0.135, 0.015, 0.15), 0.215, 0.004 + 0.026 * min(s, 1.2)));
  r = near(r, vec2f(sdBox(q - vec3f(0.06, 0.20, -0.06), vec3f(0.017, 0.055, 0.017)), M_ROCK));
  r = near(r, vec2f(sdBox(q - vec3f(0, -0.005, 0.20), vec3f(0.13, 0.010, 0.055)), M_WOOD));
  return r;
}

/** 0 at the tips of a tier of branches, 1 where the next tier hides it. */
fn tierOf(p: vec3f) -> f32 {
  var best = 1e5; var k = 0.0;
  for (var i = 0; i < 9; i++) { let t = PINES[i]; let d = length(p.xz - t.xy) / t.w; if (d < best) { best = d; k = fract((p.y + 0.49) / t.z * 5.5); } }
  return k;
}

fn surface(p: vec3f, n: vec3f, m: f32) -> Surface {
  var s = Surface(SNOW_TINT, vec3f(0), 0.12);
  if (m == M_SNOW) {
    let bare = smoothstep(0.70, 0.45, n.y + 0.25 * noise3(p * 22.0) - 0.1) * step(p.z, 0.15);
    s.albedo = mix(SNOW_TINT, vec3f(0.05, 0.075, 0.12), bare);
  } else if (m == M_WALL) {
    let c = p - CABIN; let t = rot(c.xz, 0.30); let q = vec3f(t.x, c.y, t.y);
    s.albedo = vec3f(0.20, 0.10, 0.05) * (0.7 + 0.4 * step(0.15, fract(q.x * 45.0)));
    if (q.z > 0.1) {
      let edge = 0.215 - abs(q.x) * 1.59 - q.y;
      let up = smoothstep(0.030, 0.034, edge) * step(0.095, q.y) * smoothstep(0.0025, 0.004, abs(q.x)) * smoothstep(0.0025, 0.004, abs(q.y - 0.135));
      let low = step(max(abs(abs(q.x) - 0.062) - 0.026, abs(q.y - 0.052) - 0.027), 0.0) * smoothstep(0.001, 0.0025, abs(abs(q.x) - 0.062));
      let door = step(max(abs(q.x) - 0.022, q.y - 0.078), 0.0);
      s.albedo = mix(s.albedo, vec3f(0.07, 0.02, 0.01), door);
      s.emit = vec3f(1.0, 0.50, 0.15) * (up + low) * 6.0;
    }
  } else if (m == M_ROOF) { s.albedo = vec3f(0.07, 0.05, 0.05); }
  else if (m == M_PINE) {
    let cover = smoothstep(0.85, 0.15, tierOf(p) + 0.35 * noise3(p * 60.0)) * smoothstep(-0.10, 0.55, n.y + 0.7 * noise3(p * 38.0) - 0.35) * clamp(snowAt(p.xz) * 1.6 + 0.3, 0.0, 1.0);
    s.albedo = mix(vec3f(0.015, 0.055, 0.055), SNOW_TINT, cover);
  }
  else if (m == M_WOOD) { s.albedo = mix(vec3f(0.18, 0.09, 0.05), SNOW_TINT, 0.5 * step(0.8, n.y)); }
  else if (m == M_ROCK) { s.albedo = vec3f(0.14, 0.12, 0.13); }
  else if (m == M_WATER) {
    let crack = smoothstep(0.03, 0.0, abs(noise2(p.xz * 7.0) - 0.5)) + 0.6 * smoothstep(0.03, 0.0, abs(noise2(p.xz * 15.0 + 9.0) - 0.5));
    s.albedo = vec3f(0.02, 0.09, 0.12) + 0.16 * crack;
    s.gloss = 1.0;
  }
  return s;
}

const LIGHTS = 2;
const L_POS = array<vec4f, 2>(vec4f(0.30, -0.37, 0.25, 0.17), vec4f(0.29, -0.28, 0.18, 0.12));
const L_COL = array<vec3f, 2>(vec3f(1.0, 0.48, 0.15) * 1.3, vec3f(1.0, 0.48, 0.15));

/** Curtains of light: thin folded sheets hanging in the upper half of the globe. */
fn aurora(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  var c = vec3f(0);
  let jitter = dither(px);
  let dt = te / 14.0;
  let time = u.res.z * 0.10;
  for (var i = 0; i < 14; i++) {
    let p = ro + rd * dt * (f32(i) + jitter);
    if (p.y < -0.12) { continue; }
    if (p.y > 0.86) { continue; }
    let warp = vec2f(noise2(p.xz * 2.2 + time), noise2(p.zx * 2.2 - time * 0.8 + 7.0)) - 0.5;
    let q = p.xz + warp * 0.75;
    let sheet = abs(q.y + 0.18 + 0.20 * sin(q.x * 3.2 + time * 3.0));
    let sheet2 = abs(q.y - 0.32 + 0.16 * sin(q.x * 4.1 - time * 2.0 + 2.0));
    if (min(sheet, sheet2) > 0.10) { continue; }
    let foot = 0.02 + 0.13 * noise2(vec2f(q.x * 3.0, time * 2.0));
    let y = (p.y - foot) / 0.75;
    let fall = smoothstep(-0.03, 0.05, y) * exp(-max(y, 0.0) * 2.6);
    let ray = 0.35 + 0.95 * pow(noise2(vec2f(q.x * 26.0, time * 5.0)), 2.0);
    let d = (exp(-sheet * sheet * 700.0) + 0.55 * exp(-sheet2 * sheet2 * 900.0)) * fall * ray;
    let hue = mix(mix(vec3f(0.08, 1.0, 0.48), vec3f(0.05, 0.75, 0.95), smoothstep(0.05, 0.4, y)), vec3f(0.75, 0.16, 0.95), smoothstep(0.25, 0.85, y));
    c += hue * d;
  }
  return c * dt * (13.0 + 20.0 * u.camF.w);
}

fn sky(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  let e = ro + rd * te;
  var c = mix(vec3f(0.02, 0.10, 0.13), vec3f(0.006, 0.012, 0.05), smoothstep(-0.3, 0.7, e.y));
  let g = vec2f(atan2(e.x, -e.z) * 30.0, asin(clamp(e.y, -1.0, 1.0)) * 30.0);
  let h = hash21(floor(g));
  c += vec3f(0.9, 1.0, 1.1) * smoothstep(0.14, 0.0, length(fract(g) - 0.5 - 0.5 * (hash13(h * 77.0).xy - 0.5))) * step(0.70, h) * (h - 0.55) * 4.0
    * (0.5 + 0.5 * sin(u.res.z * (1.0 + 3.0 * h) + h * 50.0));
  return c;
}
fn air(ro: vec3f, rd: vec3f, t: f32, px: vec2f) -> vec3f { return aurora(ro, rd, t, px); }
fn wet() -> f32 { return 0.0; }
`;
