/** Midnight: a city on New Year's Eve, gold leaf instead of snow. Found last. */
export const midnight = /* wgsl */ `
const SNOW_TINT = vec3f(1.0, 0.72, 0.32);
const MOON_DIR = vec3f(-0.40, 0.75, 0.52);
const MOON_COL = vec3f(0.34, 0.30, 0.52);
const AMB_TOP = vec3f(0.12, 0.09, 0.22);
const AMB_LOW = vec3f(0.16, 0.08, 0.05);
const CELL = 0.155;
const CLOCK = vec3f(-0.06, -0.47, 0.16);

fn ground(q: vec2f) -> f32 { return -0.47 - 0.22 * smoothstep(0.62, 1.0, length(q)); }

/** Half width, height and style of the building in a city block. Height 0: park. */
fn block(id: vec2f) -> vec3f {
  let c = id * CELL; let r = length(c); let h = hash21(id + 13.7);
  if (r > 0.74 || length(c - CLOCK.xz) < 0.135 || (c.y > 0.24 && abs(c.x) < 0.30)) { return vec3f(0); }
  let tall = mix(0.62, 0.13, smoothstep(-0.70, 0.50, c.y)) * (0.45 + 0.75 * h) * smoothstep(0.90, 0.35, r);
  return vec3f(0.044 + 0.014 * hash21(id + 3.1), max(tall, 0.07), hash21(id + 8.2));
}

fn map(p: vec3f) -> vec2f {
  let s = snowAt(p.xz);
  var r = vec2f((p.y - ground(p.xz) - s * 0.020) * 0.85, M_SNOW);
  let id = round(p.xz / CELL);
  let q = p.xz - id * CELL;
  let b = block(id);
  let edge = CELL * 0.5 - max(abs(q.x), abs(q.y)) + 0.026;
  if (b.y > 0.0) {
    let y = p.y + 0.47;
    var d = sdBox(vec3f(q.x, y, q.y), vec3f(b.x, b.y * step(b.z, 0.5) + b.y * 0.74 * step(0.5, b.z), b.x));
    if (b.z > 0.5) {
      d = min(d, sdBox(vec3f(q.x, y, q.y), vec3f(b.x * 0.70, b.y * 0.92, b.x * 0.70)));
      d = min(d, sdBox(vec3f(q.x, y, q.y), vec3f(b.x * 0.36, b.y, b.x * 0.36)));
      d = min(d, sdCapsule(vec3f(q.x, y, q.y), vec3f(0, b.y, 0), vec3f(0, b.y + 0.075, 0), 0.0035, 0.001));
    }
    r = near(r, vec2f(d, M_TOWER));
  }
  if (p.y < 0.30) { r = near(r, vec2f(max(edge, 0.004), 0.0)); }

  let c = p - CLOCK;
  let far = max(length(c.xz) - 0.10, c.y - 0.80);
  if (far > 0.04) { return near(r, vec2f(far, M_WALL)); }
  let m = max(abs(c.x), abs(c.z));
  var t = sdBox(c - vec3f(0, 0.22, 0), vec3f(0.050, 0.24, 0.050));
  t = min(t, sdBox(c - vec3f(0, 0.505, 0), vec3f(0.060, 0.062, 0.060)));
  t = min(t, sdBox(vec3f(abs(c.x) - 0.050, c.y - 0.24, abs(c.z) - 0.050), vec3f(0.008, 0.33, 0.008)));
  t = min(t, sdBox(c - vec3f(0, 0.02, 0), vec3f(0.078, 0.03, 0.078)));
  r = near(r, vec2f(t, M_WALL));
  let sp = max((m - 0.060 * pow(clamp(1.0 - (c.y - 0.567) / 0.20, 0.0, 1.0), 1.25)) * 0.8, 0.567 - c.y);
  return near(r, vec2f(min(sp, sdCapsule(c, vec3f(0, 0.74, 0), vec3f(0, 0.80, 0), 0.003, 0.0015)), M_METAL));
}

fn surface(p: vec3f, n: vec3f, m: f32) -> Surface {
  var s = Surface(SNOW_TINT, vec3f(0), 0.3);
  if (m == M_SNOW) {
    let lane = abs(fract(p.xz / CELL) - 0.5);
    let road = smoothstep(0.40, 0.46, max(lane.x, lane.y));
    let c = clamp(snowAt(p.xz) * 1.3, 0.0, 1.0) * smoothstep(0.1, 1.0, noise3(p * 70.0) + 0.1);
    s.albedo = mix(vec3f(0.018, 0.016, 0.026), SNOW_TINT * 0.6, c * 0.7);
    s.emit = vec3f(1.0, 0.45, 0.12) * road * 0.35 * step(length(p.xz), 0.75);
  } else if (m == M_TOWER) {
    let id = round(p.xz / CELL); let q = p.xz - id * CELL; let b = block(id);
    let tint = mix(vec3f(0.07, 0.08, 0.13), vec3f(0.13, 0.09, 0.08), b.z);
    s.albedo = tint; s.gloss = 0.5;
    if (n.y > 0.6) { s.albedo = mix(tint, SNOW_TINT, clamp(snowAt(p.xz) * 2.0, 0.0, 0.9)); }
    else {
      let a = select(q.x, q.y, abs(n.x) > 0.5);
      let g = vec2f(a, p.y + 0.47) / vec2f(0.0135, 0.0175);
      let k = hash21(floor(g) + id * 37.0 + 100.0 * abs(n.x) + 7.0 * sign(n.x + n.z));
      let f = abs(fract(g) - 0.5);
      let lit = step(0.52, fract(k + 0.03 * floor(u.res.z * 0.25 + k * 20.0)));
      let col = mix(vec3f(1.0, 0.56, 0.20), vec3f(0.75, 0.85, 1.0), step(0.86, fract(k * 17.0)));
      s.emit = col * lit * step(max(f.x - 0.30, f.y - 0.28), 0.0) * (0.8 + 2.4 * fract(k * 7.0));
    }
    if (p.y + 0.47 > b.y + 0.05) { s.emit = vec3f(1.0, 0.06, 0.03) * 6.0 * step(0.5, fract(u.res.z * 0.5 + b.z)); }
  } else if (m == M_WALL) {
    let c = p - CLOCK;
    s.albedo = vec3f(0.55, 0.38, 0.22) * (0.8 + 0.3 * noise3(p * 60.0));
    s.emit = vec3f(0.75, 0.32, 0.08) * (0.10 + 0.45 * smoothstep(0.35, 0.0, c.y));
    let a = select(c.x, c.z, abs(n.x) > 0.5);
    let q = vec2f(a, c.y - 0.505); let r = length(q);
    if (abs(n.y) < 0.5 && r < 0.050 && c.y > 0.44) {
      let ang = atan2(q.x, q.y); let tick = abs(fract(ang / PI * 6.0 + 0.5) - 0.5);
      var ink = step(0.034, r) * step(r, 0.041) * step(tick, 0.13) + step(0.0455, r);
      ink = max(ink, step(sdBox2(q - vec2f(0.0, 0.014), vec2f(0.0021, 0.017)), 0.0));
      ink = max(ink, step(sdBox2(rot(q, 0.10) - vec2f(0.0, 0.009), vec2f(0.0030, 0.012)), 0.0));
      s.emit = mix(vec3f(1.0, 0.80, 0.48) * 3.2, vec3f(0.03, 0.015, 0.0), clamp(ink, 0.0, 1.0));
    } else if (c.y < 0.42 && c.y > 0.07) {
      let slit = step(abs(fract(a / 0.021 + 0.5) - 0.5), 0.16) * step(abs(a), 0.036) * step(0.18, fract(c.y * 9.0));
      s.emit += vec3f(1.0, 0.55, 0.18) * slit * 1.5;
    }
  } else if (m == M_METAL) { s.albedo = vec3f(0.16, 0.22, 0.20); s.gloss = 0.6; }
  return s;
}

const LIGHTS = 3;
const L_POS = array<vec4f, 3>(vec4f(-0.06, 0.04, 0.30, 0.14), vec4f(-0.06, -0.36, 0.32, 0.18), vec4f(0.05, -0.38, -0.20, 0.35));
const L_COL = array<vec3f, 3>(vec3f(1.0, 0.68, 0.32) * 0.8, vec3f(1.0, 0.50, 0.16), vec3f(1.0, 0.42, 0.14) * 0.9);

fn sky(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  let e = ro + rd * te;
  var c = mix(vec3f(0.20, 0.075, 0.075), vec3f(0.022, 0.013, 0.055), smoothstep(-0.45, 0.30, e.y));
  c = mix(c, vec3f(0.008, 0.007, 0.030), smoothstep(0.1, 0.95, e.y));
  let q = vec2f(atan2(e.x, -e.z) * 1.8, e.y * 3.0);
  let smoke = smoothstep(0.35, 0.9, fbm2(q * 1.6 + vec2f(u.res.z * 0.03, 0.0)));
  c += u.flash.xyz * (0.05 + 0.30 * smoke);
  let g = vec2f(atan2(e.x, -e.z) * 28.0, asin(clamp(e.y, -1.0, 1.0)) * 28.0);
  let h = hash21(floor(g));
  return c + vec3f(1.0, 0.85, 0.6) * smoothstep(0.13, 0.0, length(fract(g) - 0.5 - 0.6 * (hash13(h * 77.0).xy - 0.5))) * step(0.80, h) * (h - 0.7) * 3.0 * smoothstep(0.0, 0.4, e.y);
}
fn air(ro: vec3f, rd: vec3f, t: f32, px: vec2f) -> vec3f { return vec3f(0); }
fn wet() -> f32 { return 0.0; }
`;
