/** Silent Night: a village at Christmas. */
export const village = /* wgsl */ `
const SNOW_TINT = vec3f(0.86, 0.91, 1.0);
const MOON_DIR = vec3f(-0.52, 0.66, 0.54);
const MOON_COL = vec3f(0.50, 0.68, 1.15);
const AMB_TOP = vec3f(0.10, 0.17, 0.38);
const AMB_LOW = vec3f(0.05, 0.06, 0.13);

const HOUSES = array<vec4f, 4>( // x, z, turn, size
  vec4f(-0.12, -0.44, 0.35, 0.115), vec4f(0.53, 0.10, -0.75, 0.125),
  vec4f(-0.60, -0.12, 0.95, 0.12), vec4f(0.60, -0.36, 0.3, 0.10));
const PINES = array<vec4f, 7>( // x, z, height, radius
  vec4f(-0.33, 0.20, 0.72, 0.235), vec4f(-0.40, -0.52, 0.42, 0.13), vec4f(-0.70, 0.22, 0.24, 0.085),
  vec4f(0.40, -0.60, 0.46, 0.14), vec4f(0.72, -0.14, 0.32, 0.10), vec4f(0.10, -0.68, 0.38, 0.12),
  vec4f(0.68, 0.36, 0.17, 0.07));
const CHURCH = vec3f(0.17, -0.45, -0.20);
const LAMP = vec3f(0.13, -0.18, 0.30);

fn ground(q: vec2f) -> f32 {
  return -0.47 - 0.22 * smoothstep(0.55, 1.0, length(q))
    + 0.020 * sin(q.x * 6.0 + 1.0) * cos(q.y * 5.0) + 0.010 * sin(q.x * 13.0 - q.y * 9.0);
}

fn map(p: vec3f) -> vec2f {
  if (p.y > 0.47) { return vec2f(p.y - 0.42, 0.0); }
  let s = snowAt(p.xz);
  var r = vec2f((p.y - ground(p.xz) - s * 0.05) * 0.78, M_SNOW);
  let cap = 0.004 + 0.030 * min(s, 1.2);

  for (var i = 0; i < 4; i++) {
    let h = HOUSES[i];
    var q = p - vec3f(h.x, -0.485, h.y);
    let far = length(q - vec3f(0, 0.12, 0)) - 0.27;
    if (far > 0.05) { r = near(r, vec2f(far, M_WALL)); continue; }
    let t = rot(q.xz, h.z); q = vec3f(t.x, q.y, t.y);
    r = near(r, house(q, vec3f(h.w, h.w * 0.95, h.w * 1.25), h.w * 1.05, cap));
    r = near(r, vec2f(sdBox(q - vec3f(h.w * 0.5, h.w * 1.75, -h.w * 0.4), vec3f(0.016, 0.045, 0.016)), M_ROCK));
  }

  var c = p - CHURCH;
  let far = length(c - vec3f(0, 0.32, 0)) - 0.50;
  if (far > 0.05) { r = near(r, vec2f(far, M_WALL)); }
  else {
    let t = rot(c.xz, -0.28); c = vec3f(t.x, c.y, t.y);
    r = near(r, house(c, vec3f(0.115, 0.17, 0.20), 0.14, cap));
    let w = c - vec3f(0, 0, 0.215);
    r = near(r, vec2f(sdBox(w - vec3f(0, 0.22, 0), vec3f(0.062, 0.25, 0.062)), M_WALL));
    r = near(r, vec2f(sdBox(w - vec3f(0, 0.475, 0), vec3f(0.073, 0.009, 0.073)) , M_SNOW));
    let sp = (max(abs(w.x), abs(w.z)) - 0.066 * (1.0 - (w.y - 0.48) / 0.30)) * 0.9;
    r = near(r, vec2f(max(sp, 0.48 - w.y), M_ROOF));
    let cr = min(sdBox(w - vec3f(0, 0.81, 0), vec3f(0.004, 0.034, 0.004)), sdBox(w - vec3f(0, 0.818, 0), vec3f(0.016, 0.004, 0.004)));
    r = near(r, vec2f(cr, M_METAL));
  }

  for (var i = 0; i < 7; i++) {
    let t = PINES[i];
    if (length(p.xz - t.xy) - t.w * 1.15 > r.x) { continue; }
    r = near(r, vec2f(pine(p - vec3f(t.x, -0.49, t.y), t.z, t.w), M_PINE));
  }
  let star = p - vec3f(-0.33, 0.262, 0.20);
  let sa = abs(fract(atan2(star.x, star.y) / 1.25664 + 0.5) - 0.5) * 1.25664;
  let sq = vec2f(cos(sa), sin(sa)) * length(star.xy);
  r = near(r, vec2f(max(dot(sq, vec2f(0.454, 0.891)) - 0.0165, abs(star.z) - 0.007 + 0.12 * length(star.xy)) * 0.9, M_LAMP));

  let l = p - vec3f(LAMP.x, 0.0, LAMP.z);
  r = near(r, vec2f(sdCapsule(l, vec3f(0, -0.5, 0), vec3f(0, -0.21, 0), 0.007, 0.005), M_COAL));
  r = near(r, vec2f(length(p - LAMP) - 0.021, M_LAMP));
  r = near(r, vec2f(sdCyl(l - vec3f(0, -0.155, 0), 0.022, 0.004), M_COAL));

  let m = p - vec3f(0.30, -0.44, 0.47);
  let far2 = length(m - vec3f(0, 0.05, 0)) - 0.15;
  if (far2 > 0.05) { return near(r, vec2f(far2, M_SNOW)); }
  let body = smin(smin(length(m - vec3f(0, 0.005, 0)) - 0.058, length(m - vec3f(0, 0.082, 0)) - 0.040, 0.012), length(m - vec3f(0, 0.142, 0)) - 0.028, 0.01);
  r = near(r, vec2f(body, M_SNOW));
  r = near(r, vec2f(sdCapsule(m, vec3f(-0.006, 0.142, 0.026), vec3f(-0.018, 0.139, 0.062), 0.0065, 0.001), M_CARROT));
  let e = vec3f(abs(m.x + 0.004) - 0.011, m.y - 0.151, m.z - 0.024);
  var coal = length(e) - 0.0042;
  coal = min(coal, length(m - vec3f(0, 0.098, 0.038)) - 0.005);
  coal = min(coal, length(m - vec3f(0, 0.075, 0.041)) - 0.005);
  coal = min(coal, sdCyl(m - vec3f(0, 0.166, 0), 0.030, 0.003));
  coal = min(coal, sdCyl(m - vec3f(0, 0.188, 0), 0.018, 0.022));
  r = near(r, vec2f(coal, M_COAL));
  let sc = vec2f(length(m.xz) - 0.026, m.y - 0.117);
  return near(r, vec2f(length(sc) - 0.009, M_RED));
}

/** Warm window panes on a wall whose lower edge is the origin. */
fn panes(q: vec2f, half: vec2f) -> f32 {
  let d = abs(q) - half;
  let inside = step(max(d.x, d.y), 0.0);
  let bars = smoothstep(0.0012, 0.0028, min(abs(q.x), abs(q.y)));
  return inside * bars;
}

/** 0 at the tips of a tier of branches, 1 where the next tier hides it. */
fn tierOf(p: vec3f) -> f32 {
  var best = 1e5; var k = 0.0;
  for (var i = 0; i < 7; i++) { let t = PINES[i]; let d = length(p.xz - t.xy) / t.w; if (d < best) { best = d; k = fract((p.y + 0.49) / t.z * 5.5); } }
  return k;
}

fn surface(p: vec3f, n: vec3f, m: f32) -> Surface {
  let warm = vec3f(1.0, 0.52, 0.17);
  var s = Surface(SNOW_TINT, vec3f(0), 0.12);
  if (m == M_WALL) {
    var best = 1e5; var q = vec3f(0); var size = 0.1; var id = 0.0; var kirk = false;
    for (var i = 0; i < 4; i++) {
      let h = HOUSES[i]; let v = p - vec3f(h.x, -0.485, h.y); let d = length(v.xz);
      if (d < best) { best = d; let t = rot(v.xz, h.z); q = vec3f(t.x, v.y, t.y); size = h.w; id = f32(i); }
    }
    let c = p - CHURCH; let tc = rot(c.xz, -0.28);
    if (sdBox2(tc - vec2f(0, 0.04), vec2f(0.12, 0.24)) < 0.02) { kirk = true; q = vec3f(tc.x, c.y, tc.y); }
    if (kirk) {
      s.albedo = vec3f(0.52, 0.47, 0.44) * (0.85 + 0.3 * noise3(p * 60.0));
      var w = 0.0;
      if (q.z > 0.27) {
        let rose = length(vec2f(q.x, q.y - 0.36));
        w = smoothstep(0.030, 0.026, rose) * smoothstep(0.0, 0.25, abs(sin(atan2(q.y - 0.36, q.x) * 4.0)) + step(rose, 0.008));
        let door = max(abs(q.x) - 0.020, q.y - 0.125);
        w = max(w, step(door, 0.0) * step(0.0015, abs(q.x)) * 0.55);
      } else if (abs(q.z) < 0.19) {
        let z = (fract(q.z / 0.085) - 0.5) * 0.085;
        let arch = max(abs(z) - 0.014, select(abs(q.y - 0.09) - 0.045, length(vec2f(z, q.y - 0.135)) - 0.014, q.y > 0.135));
        w = step(arch, 0.0) * smoothstep(0.001, 0.0025, abs(z));
      }
      s.emit = warm * w * 5.5;
    } else {
      let tint = select(vec3f(0.42, 0.20, 0.13), vec3f(0.36, 0.30, 0.24), id > 0.5 && id < 2.5);
      s.albedo = tint * (0.75 + 0.35 * step(0.18, fract(q.y * 90.0)));
      let side = abs(q.x) > size * 0.97;
      let g = select(q.x, q.z, side);
      let w = panes(vec2f(abs(g) - size * 0.48, q.y - size * 0.62), vec2f(size * 0.19, size * 0.21))
            + panes(vec2f(g, q.y - size * 1.28), vec2f(size * 0.13, size * 0.15)) * f32(!side);
      let door = f32(!side) * step(max(abs(q.x) - size * 0.13, q.y - size * 0.62), 0.0);
      s.albedo = mix(s.albedo, vec3f(0.12, 0.05, 0.03), door);
      s.emit = warm * w * (4.2 + 2.5 * u.camF.w) * (0.9 + 0.1 * sin(u.res.z * 7.0 + id * 9.0));
    }
  } else if (m == M_ROOF) { s.albedo = vec3f(0.10, 0.09, 0.12); s.gloss = 0.3; }
  else if (m == M_PINE) {
    let cover = smoothstep(0.85, 0.15, tierOf(p) + 0.35 * noise3(p * 60.0)) * smoothstep(-0.10, 0.55, n.y + 0.7 * noise3(p * 38.0) - 0.35) * clamp(snowAt(p.xz) * 1.3 + 0.15, 0.0, 1.0);
    s.albedo = mix(vec3f(0.018, 0.085, 0.050), SNOW_TINT, cover * 0.85);
    let t = p - vec3f(-0.33, -0.49, 0.20);
    if (length(t.xz) < 0.25) {
      let y = t.y / 0.72;
      let g = vec2f(atan2(t.z, t.x) / PI * 16.0 * max(1.0 - y, 0.12) + y * 5.0, y * 20.0);
      let id = floor(g);
      let c = length((fract(g) - 0.5 + 0.35 * (hash13(dot(id, vec2f(7.0, 31.0))).xy - 0.5)) * vec2f(1.0, 1.0));
      let k = hash21(id);
      let hue = 0.5 + 0.5 * cos(6.283 * (floor(k * 5.0) / 5.0 + vec3f(0.0, 0.33, 0.67)));
      let blink = 0.35 + 0.65 * smoothstep(-0.2, 0.5, sin(u.res.z * (1.0 + k * 1.5) + k * 40.0)) + u.camF.w * 1.5;
      s.emit = (hue * hue * hue * smoothstep(0.24, 0.10, c) * 9.0 + hue * hue * 0.35 * smoothstep(0.7, 0.1, c)) * blink;
    }
  }
  else if (m == M_LAMP) { s.albedo = vec3f(0.9); s.emit = vec3f(1.0, 0.68, 0.30) * 11.0; }
  else if (m == M_COAL) { s.albedo = vec3f(0.02); s.gloss = 0.3; }
  else if (m == M_CARROT) { s.albedo = vec3f(0.95, 0.30, 0.05); }
  else if (m == M_RED) { s.albedo = vec3f(0.65, 0.03, 0.04); }
  else if (m == M_METAL) { s.albedo = vec3f(0.9, 0.7, 0.3); s.emit = vec3f(0.5, 0.33, 0.1); }
  else if (m == M_ROCK) { s.albedo = mix(vec3f(0.25, 0.13, 0.10), SNOW_TINT, smoothstep(0.6, 0.9, n.y)); }
  return s;
}

const LIGHTS = 6;
const L_POS = array<vec4f, 6>( // position, reach
  vec4f(0.13, -0.18, 0.30, 0.16), vec4f(-0.33, -0.20, 0.42, 0.20), vec4f(0.24, -0.36, 0.13, 0.13),
  vec4f(0.41, -0.38, 0.25, 0.12), vec4f(-0.46, -0.38, 0.00, 0.12), vec4f(-0.10, -0.36, -0.24, 0.12));
const L_COL = array<vec3f, 6>(
  vec3f(1.0, 0.56, 0.20), vec3f(0.9, 0.40, 0.22), vec3f(1.0, 0.50, 0.18),
  vec3f(1.0, 0.48, 0.16), vec3f(1.0, 0.48, 0.16), vec3f(1.0, 0.48, 0.16));

fn sky(ro: vec3f, rd: vec3f, te: f32, px: vec2f) -> vec3f {
  let e = ro + rd * te;
  var c = mix(vec3f(0.036, 0.055, 0.155), vec3f(0.004, 0.009, 0.042), smoothstep(-0.35, 0.85, e.y));
  let g = vec2f(atan2(e.x, -e.z) * 26.0, asin(clamp(e.y, -1.0, 1.0)) * 26.0);
  let id = floor(g); let h = hash21(id);
  let star = smoothstep(0.16, 0.0, length(fract(g) - 0.5 - 0.5 * (hash13(h * 91.0).xy - 0.5)));
  c += vec3f(0.8, 0.9, 1.2) * star * step(0.72, h) * (0.5 + 0.5 * sin(u.res.z * (1.0 + 3.0 * h) + h * 50.0)) * (h - 0.6) * 5.0;
  let moon = normalize(vec3f(0.30, 0.36, -0.88)) * INNER;
  let d = length(e - moon);
  let face = 0.75 + 0.35 * noise3((e - moon) * 24.0);
  c += vec3f(1.0, 0.95, 0.85) * (smoothstep(0.112, 0.107, d) * 2.0 * face) + vec3f(0.35, 0.48, 0.85) * 0.022 / (d * d + 0.035);
  return c;
}
fn air(ro: vec3f, rd: vec3f, t: f32, px: vec2f) -> vec3f { return vec3f(0); }
fn wet() -> f32 { return 0.0; }
`;
