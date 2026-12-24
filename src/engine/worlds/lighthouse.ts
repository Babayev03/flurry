/** Last Lighthouse: a storm at sea. The water stays level when the phone tilts. */
export const lighthouse = /* wgsl */ `
const SNOW_TINT = vec3f(0.80, 0.86, 0.98);
const MOON_DIR = vec3f(-0.45, 0.70, 0.50);
const MOON_COL = vec3f(0.22, 0.30, 0.50);
const AMB_TOP = vec3f(0.09, 0.12, 0.24);
const AMB_LOW = vec3f(0.03, 0.06, 0.10);
const LAMP = vec3f(0.17, 0.335, -0.12);

fn swell(q: vec2f) -> f32 {
  let t = u.res.z; let a = 0.55 + 0.9 * min(u.grav.w, 1.3);
  var h = 0.020 * sin(q.x * 6.0 + t * 1.5 + 1.2 * sin(q.y * 3.0)) + 0.015 * sin(q.y * 9.0 - t * 1.9 + q.x * 4.0);
  h += 0.022 * (1.0 - abs(2.0 * noise2(q * 6.5 + vec2f(t * 0.5, t * 0.32)) - 1.0));
  h += 0.009 * noise2(q * 17.0 - vec2f(t * 0.8, 0.0));
  return h * a;
}
fn up() -> vec3f { return normalize(mix(vec3f(0, 1, 0), -u.grav.xyz, 0.65)); }
fn seaHeight(q: vec2f) -> f32 { let n = up(); return (-0.44 - dot(q, n.xz)) / max(n.y, 0.3) + swell(q); }
fn ground(q: vec2f) -> f32 { return seaHeight(q); }

fn boatSpace(p: vec3f) -> vec3f {
  let b = vec2f(-0.40, 0.34);
  let h = seaHeight(b);
  let dx = seaHeight(b + vec2f(0.06, 0)) - seaHeight(b - vec2f(0.06, 0));
  let dz = seaHeight(b + vec2f(0, 0.06)) - seaHeight(b - vec2f(0, 0.06));
  var q = p - vec3f(b.x, h, b.y);
  let r1 = rot(q.xy, -dx * 6.0); q = vec3f(r1, q.z);
  let r2 = rot(q.zy, -dz * 6.0); q = vec3f(q.x, r2.y, r2.x);
  let r3 = rot(q.xz, 0.5); return vec3f(r3.x, q.y, r3.y);
}

fn map(p: vec3f) -> vec2f {
  if (p.y > 0.51) { return vec2f(p.y - 0.46, 0.0); }
  let s = snowAt(p.xz);
  var r = vec2f((p.y - seaHeight(p.xz)) * 0.55, M_WATER);

  let c = p - vec3f(LAMP.x, -0.44, LAMP.z);
  let far = length(c * vec3f(1.0, 0.55, 1.0) - vec3f(0, 0.12, 0)) - 0.42;
  if (far > 0.05) { r = near(r, vec2f(far, M_ROCK)); }
  else {
    var rock = length((c - vec3f(0.0, -0.10, 0.0)) * vec3f(0.85, 1.0, 0.95)) - 0.235;
    rock = smin(rock, length(c - vec3f(0.19, -0.09, 0.10)) - 0.135, 0.05);
    rock = smin(rock, length(c - vec3f(-0.20, -0.09, 0.08)) - 0.120, 0.05);
    rock = smin(rock, length(c - vec3f(0.05, -0.12, 0.24)) - 0.110, 0.04);
    rock += 0.060 * (noise3(p * 11.0) - 0.5) + 0.022 * (noise3(p * 27.0) - 0.5);
    r = near(r, vec2f(rock * 0.6, M_ROCK));
    let y = c.y;
    let rad = mix(0.086, 0.056, clamp((y - 0.08) / 0.56, 0.0, 1.0)) + 0.010 * smoothstep(0.03, 0.0, abs(y - 0.10));
    r = near(r, vec2f(max(length(c.xz) - rad, max(-y, y - 0.70)) * 0.9, M_WALL));
    r = near(r, vec2f(sdCyl(c - vec3f(0, 0.700, 0), 0.080, 0.008), M_COAL));
    let a = atan2(c.z, c.x); let k = 6.2832 / 12.0; let sa = (fract(a / k) - 0.5) * k;
    let post = vec3f(length(c.xz) * cos(sa) - 0.074, c.y - 0.725, length(c.xz) * sin(sa));
    r = near(r, vec2f(min(sdBox(post, vec3f(0.0022, 0.020, 0.0022)), length(vec2f(length(c.xz) - 0.074, c.y - 0.746)) - 0.0026), M_COAL));
    r = near(r, vec2f(sdCyl(c - vec3f(0, 0.775, 0), 0.036, 0.040), M_LAMP));
    r = near(r, vec2f(max(sdCyl(c - vec3f(0, 0.775, 0), 0.0385, 0.040), 0.0028 - abs(rot(vec2f(abs(c.x), abs(c.z)), -0.785).y) ), M_LAMP));
    let dome = max(length(c - vec3f(0, 0.805, 0)) - 0.048, 0.812 - c.y);
    r = near(r, vec2f(min(dome, sdCapsule(c, vec3f(0, 0.84, 0), vec3f(0, 0.895, 0), 0.004, 0.002)), M_RED));
    var h = c - vec3f(0.165, 0.045, 0.065); let t = rot(h.xz, -0.45); h = vec3f(t.x, h.y, t.y);
    r = near(r, house(h, vec3f(0.050, 0.060, 0.065), 0.045, 0.003 + 0.016 * min(s, 1.2)));
  }

  let b0 = p - vec3f(-0.40, -0.36, 0.34);
  let far2 = length(b0) - 0.24;
  if (far2 > 0.05) { return near(r, vec2f(far2, M_WOOD)); }
  let q = boatSpace(p);
  let taper = 1.0 - 0.95 * smoothstep(0.0, 0.115, abs(q.x)) * smoothstep(0.0, 0.115, abs(q.x));
  let hull = max(max(abs(q.z) - 0.034 * taper * (0.75 + 6.0 * clamp(q.y + 0.01, 0.0, 0.03)), abs(q.y - 0.006) - 0.022 - 0.08 * q.x * q.x), abs(q.x) - 0.112);
  r = near(r, vec2f(hull * 0.7, M_WOOD));
  r = near(r, vec2f(sdCapsule(q, vec3f(0, 0.02, 0), vec3f(0, 0.215, 0), 0.0032, 0.002), M_WOOD));
  let belly = q.z - 0.020 * sin(clamp((q.y - 0.045) / 0.15, 0.0, 1.0) * PI);
  let main = max(abs(belly) - 0.0015, max(0.045 - q.y, max(0.006 - q.x, q.x * 1.7 + q.y - 0.205)));
  let jib = max(abs(belly) - 0.0015, max(0.045 - q.y, max(q.x + 0.006, -q.x * 1.9 + q.y - 0.195)));
  return near(r, vec2f(min(main, jib) * 0.75, M_SAIL));
}

fn surface(p: vec3f, n: vec3f, m: f32) -> Surface {
  var s = Surface(SNOW_TINT, vec3f(0), 0.15);
  if (m == M_WATER) {
    let crest = smoothstep(0.022, 0.050, swell(p.xz)) * (0.4 + 0.9 * noise2(p.xz * 34.0 + u.res.z * 0.4));
    let c = p - vec3f(LAMP.x, -0.44, LAMP.z);
    let surf = smoothstep(0.42, 0.24, length(c.xz)) * smoothstep(0.35, 0.8, noise2(p.xz * 22.0 - u.res.z * 0.5) + 0.25 * sin(length(c.xz) * 40.0 - u.res.z * 2.0));
    s.albedo = mix(vec3f(0.012, 0.055, 0.085), vec3f(0.75, 0.85, 0.95), clamp(crest * 0.6 + surf * 0.8, 0.0, 1.0));
    s.gloss = 1.0 - clamp(crest + surf, 0.0, 0.8);
  } else if (m == M_WALL) {
    let c = p - vec3f(LAMP.x, -0.44, LAMP.z);
    if (length(c.xz) < 0.105) {
      s.albedo = mix(vec3f(0.80, 0.78, 0.74), vec3f(0.55, 0.035, 0.03), step(0.5, fract(c.y * 3.6 + 0.12)));
      s.albedo *= 0.75 + 0.35 * noise3(p * vec3f(40.0, 9.0, 40.0));
      let a = atan2(c.x, c.z) - 0.1;
      let w = max(abs(a) - 0.14, abs(fract(c.y * 4.6) - 0.5) - 0.11);
      s.emit = vec3f(1.0, 0.55, 0.18) * step(w, 0.0) * step(0.12, c.y) * step(c.y, 0.64) * 5.0;
    } else {
      var h = c - vec3f(0.165, 0.045, 0.065); let t = rot(h.xz, -0.45); h = vec3f(t.x, h.y, t.y);
      s.albedo = vec3f(0.62, 0.60, 0.56);
      let side = abs(h.x) > 0.048; let g = select(h.x, abs(h.z) - 0.03, side);
      s.emit = vec3f(1.0, 0.52, 0.17) * step(max(abs(g) - 0.013, abs(h.y - 0.040) - 0.014), 0.0) * smoothstep(0.001, 0.002, abs(g)) * 5.0;
    }
  } else if (m == M_ROCK) {
    let snow = smoothstep(0.55, 0.85, n.y + 0.3 * noise3(p * 30.0) - 0.15) * smoothstep(-0.44, -0.34, p.y);
    s.albedo = mix(vec3f(0.045, 0.05, 0.06), SNOW_TINT, snow * clamp(0.35 + snowAt(p.xz) * 2.0, 0.0, 1.0));
    s.gloss = 0.5 * (1.0 - snow);
  } else if (m == M_ROOF) { s.albedo = vec3f(0.35, 0.05, 0.04); }
  else if (m == M_COAL) { s.albedo = vec3f(0.03); s.gloss = 0.4; }
  else if (m == M_LAMP) { s.albedo = vec3f(1); s.emit = vec3f(1.0, 0.82, 0.45) * 16.0; }
  else if (m == M_RED) { s.albedo = vec3f(0.5, 0.03, 0.03); s.gloss = 0.4; }
  else if (m == M_WOOD) { s.albedo = vec3f(0.24, 0.10, 0.045); s.emit = vec3f(0.02, 0.008, 0.002); }
  else if (m == M_SAIL) { s.albedo = vec3f(0.92, 0.86, 0.74); s.emit = vec3f(0.05, 0.045, 0.04); }
  return s;
}

const LIGHTS = 3;
const L_POS = array<vec4f, 3>(vec4f(0.17, 0.335, -0.12, 0.13), vec4f(0.34, -0.34, 0.06, 0.10), vec4f(-0.40, -0.28, 0.40, 0.08));
const L_COL = array<vec3f, 3>(vec3f(1.0, 0.78, 0.42) * 1.6, vec3f(1.0, 0.5, 0.2) * 0.8, vec3f(1.0, 0.6, 0.25) * 0.25);

/** x: the bolt, y: how much of the sky lights up around it. */
fn bolt(e: vec3f, seed: f32) -> vec2f {
  let y = e.y;
  if (y < -0.5) { return vec2f(0); }
  let a = atan2(e.x, -e.z) - (hash11(seed) - 0.5) * 1.1;
  let bend = 0.22 * (noise2(vec2f(y * 5.0, seed)) - 0.5) + 0.10 * (noise2(vec2f(y * 14.0, seed + 5.0)) - 0.5) + 0.035 * (noise2(vec2f(y * 40.0, seed)) - 0.5);
  let x = a - bend * smoothstep(1.0, 0.7, abs(y));
  let y0 = 0.10 + 0.35 * hash11(seed + 3.0); let side = sign(hash11(seed + 1.0) - 0.5);
  let fork = x - side * (y0 - y) * 0.45 - 0.09 * (noise2(vec2f(y * 19.0, seed + 9.0)) - noise2(vec2f(y0 * 19.0, seed + 9.0)));
  let f = step(y, y0) * smoothstep(-0.35, -0.05, y);
  return vec2f(smoothstep(0.013, 0.002, abs(x)) * 7.0 + smoothstep(0.008, 0.001, abs(fork)) * 3.0 * f, exp(-abs(x) * 5.0));
}

fn sky(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  let e = ro + rd * te;
  let q = vec2f(atan2(e.x, -e.z) * 1.6, e.y * 2.6);
  let t = u.res.z * 0.05;
  let cloud = fbm2(q * 1.7 + vec2f(t, 0.0) + 0.8 * fbm2(q * 2.5 - t));
  var c = mix(vec3f(0.022, 0.036, 0.066), vec3f(0.004, 0.006, 0.016), smoothstep(-0.4, 0.8, e.y));
  c = mix(c, vec3f(0.050, 0.062, 0.105), smoothstep(0.38, 0.85, cloud) * 0.8);
  let f = max(u.flash.x, max(u.flash.y, u.flash.z));
  c += u.flash.xyz * (0.04 + 0.5 * smoothstep(0.35, 0.8, cloud)) * 0.35;
  if (f > 0.02) { let b = bolt(e, u.flash.w); c += vec3f(0.72, 0.80, 1.2) * (b.x + b.y * 0.5) * f * 0.6; }
  return c;
}

/** The turning beam. */
fn air(ro: vec3f, rd: vec3f, t: f32, px: vec2f) -> vec3f {
  let a = u.res.z * 0.8;
  let dir = normalize(vec3f(cos(a), -0.07, sin(a)));
  let jitter = dither(px);
  let dt = t / 12.0;
  var s = 0.0;
  for (var i = 0; i < 12; i++) {
    let v = ro + rd * dt * (f32(i) + jitter) - LAMP;
    let along = dot(v, dir);
    let perp = dot(v, v) - along * along;
    let w = 0.022 + 0.13 * abs(along);
    s += exp(-perp / (w * w) * 2.2) * 0.030 / (w * (0.25 + abs(along)));
  }
  return vec3f(1.0, 0.80, 0.46) * s * dt * (4.6 + 5.0 * u.camF.w) * (1.0 + u.camU.w);
}
fn wet() -> f32 { return 1.0; }
`;
