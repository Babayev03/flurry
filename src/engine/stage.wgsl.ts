/** Everything outside the snow: the room, the table, the wooden base and the glass. */
const room = /* wgsl */ `
const TABLE = -1.36;
fn softbox(d: vec3f) -> f32 {
  let f = normalize(vec3f(-0.62, 0.62, 0.62));
  let z = dot(d, f); if (z <= 0.0) { return 0.0; }
  let r = normalize(cross(vec3f(0, 1, 0), f)); let up = cross(f, r);
  let q = vec2f(dot(d, r), dot(d, up)) / z;
  let e = abs(q) - vec2f(0.34, 0.42);
  let box = smoothstep(0.035, -0.035, max(e.x, e.y));
  return box * smoothstep(0.012, 0.032, abs(q.x)) * smoothstep(0.012, 0.032, abs(q.y + 0.02)) * (0.75 + 0.6 * q.y);
}
/** What shiny things reflect. */
fn env(d: vec3f) -> vec3f {
  var c = mix(u.room.xyz * 0.5, u.room.xyz * 1.6 + 0.012, smoothstep(-0.2, 0.9, d.y));
  c += vec3f(0.80, 0.90, 1.12) * softbox(d) * 2.6;
  c += vec3f(1.0, 0.52, 0.22) * (pow(max(dot(d, normalize(vec3f(0.86, 0.30, 0.42))), 0.0), 90.0) * 2.2);
  c += u.bokehA.xyz * pow(max(dot(d, normalize(vec3f(0.70, 0.52, -0.55))), 0.0), 60.0) * 0.8;
  c += u.bokehB.xyz * pow(max(dot(d, normalize(vec3f(-0.90, 0.18, -0.40))), 0.0), 60.0) * 0.8;
  return c;
}
fn ripple(n: vec3f) -> f32 {
  let a = acos(clamp(dot(n, normalize(u.tap.xyz + vec3f(0, 1e-4, 0))), -1.0, 1.0));
  let x = a - u.tap.w * 2.6;
  return sin(x * 34.0) * exp(-x * x * 55.0) * exp(-u.tap.w * 2.4) * step(u.tap.w, 2.5);
}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1);
}
`;

export const stage = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var sceneTex: texture_2d<f32>;
@group(0) @binding(3) var nameTex: texture_2d<f32>;
${room}
fn sdSeg2(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

/** Turned-wood base with brass rings. x: distance, y: 1 wood, 2 brass. */
fn base(p: vec3f) -> vec2f {
  let q = vec2f(length(p.xz), p.y);
  let h = clamp((-0.70 - q.y) / 0.32, 0.0, 1.0);
  let flare = 0.735 + 0.185 * h * h * (1.6 - 0.6 * h);
  var wood = max((q.x - flare) * 0.82, max(q.y + 0.70, -1.05 - q.y));
  wood = min(wood, sdBox2(q - vec2f(0.0, -1.185), vec2f(0.945, 0.118)) - 0.018);
  var brass = length(q - vec2f(0.742, -0.702)) - 0.030;
  brass = min(brass, length(q - vec2f(0.930, -1.050)) - 0.020);
  brass = min(brass, sdBox2(q - vec2f(0.90, -1.335), vec2f(0.075, 0.018)) - 0.006);
  if (wood < brass) { return vec2f(wood, 1.0); }
  return vec2f(brass, 2.0);
}
/** x: distance, y: material, z: how much of the pixel the base covers. */
fn baseHit(ro: vec3f, rd: vec3f, steps: i32, px: f32) -> vec3f {
  // Start on the upright cylinder that encloses the base.
  let y0 = (-0.665 - ro.y) / rd.y; let y1 = (-1.362 - ro.y) / rd.y;
  let a = dot(rd.xz, rd.xz); let b = dot(ro.xz, rd.xz); let h2 = b * b - a * (dot(ro.xz, ro.xz) - 0.975);
  if (h2 < 0.0) { return vec3f(1e5, 0.0, 0.0); }
  let near = max(max(min(y0, y1), (-b - sqrt(h2)) / a), 0.0);
  let far = min(max(y0, y1), (-b + sqrt(h2)) / a);
  if (near > far) { return vec3f(1e5, 0.0, 0.0); }
  var t = near; var best = vec3f(1e5, 0.0, 0.0);
  for (var i = 0; i < steps; i++) {
    let h = base(ro + rd * t);
    if (h.x < 0.0005) { return vec3f(t, h.y, 1.0); }
    let cover = 1.0 - h.x / px;
    if (cover > best.z) { best = vec3f(t, h.y, cover); }
    t += h.x;
    if (t > far) { break; }
  }
  return best;
}
fn baseNormal(p: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.0012;
  return normalize(e.xyy * base(p + e.xyy).x + e.yyx * base(p + e.yyx).x + e.yxy * base(p + e.yxy).x + e.xxx * base(p + e.xxx).x);
}
fn flakeMark(p: vec2f) -> f32 {
  let k = PI / 3.0; let a = atan2(p.x, p.y); let s = abs((fract(a / k + 0.5) - 0.5) * k);
  let q = vec2f(sin(s), cos(s)) * length(p);
  return min(sdSeg2(q, vec2f(0, 0), vec2f(0, 1)), min(sdSeg2(q, vec2f(0, 0.55), vec2f(0.24, 0.80)), sdSeg2(q, vec2f(0, 0.28), vec2f(0.17, 0.46)))) - 0.055;
}

fn shadeBase(p: vec3f, rdl: vec3f, m: f32) -> vec3f {
  var n = baseNormal(p);
  let a = atan2(p.x, p.z);
  var albedo = vec3f(0); var metal = 0.0; var rough = 0.0; var emit = vec3f(0);
  if (m > 1.5) { metal = 1.0; albedo = vec3f(0.95, 0.66, 0.30); }
  else {
    let grain = noise2(vec2f(a * 5.0 + 1.5 * noise2(vec2f(a * 3.0, p.y * 6.0)), p.y * 60.0 + 6.0 * noise2(vec2f(a * 7.0, p.y * 9.0))));
    albedo = mix(vec3f(0.022, 0.008, 0.005), vec3f(0.075, 0.026, 0.012), grain);
    // Brass plate with the engraved name.
    let q = vec2f(a * 0.96, p.y + 1.185);
    let plate = sdBox2(q, vec2f(0.400, 0.066)) - 0.016;
    if (plate < 0.0 && n.y < 0.6) {
      metal = 1.0; albedo = vec3f(0.92, 0.64, 0.30) * (0.86 + 0.20 * noise2(vec2f(q.x * 9.0, q.y * 420.0)));
      let bevel = smoothstep(-0.012, 0.0, plate);
      n = normalize(n + vec3f(0, sign(q.y) * 0.6, 0) * bevel);
      let uv = vec2f(q.x / 0.70 + 0.5, (0.5 - q.y / 0.0875 + u.objX.w) / 5.0);
      var ink = 0.0;
      if (abs(q.x) < 0.345 && abs(q.y) < 0.043) { ink = smoothstep(0.44, 0.56, textureSampleLevel(nameTex, samp, uv, 0.0).r); }
      ink = max(ink, smoothstep(0.002, -0.002, abs(plate + 0.020) - 0.0014));
      let mk = flakeMark((vec2f(abs(q.x) - 0.372, q.y)) / 0.022);
      ink = max(ink, smoothstep(0.08, -0.08, mk));
      albedo *= 1.0 - 0.90 * ink; metal *= 1.0 - 0.6 * ink; rough = 0.35;
    }
    // Five gems; each lights up once its world has been found.
    for (var i = 0; i < 5; i++) {
      let g = vec2f((a - (f32(i) - 2.0) * 0.115) * 0.86, p.y + 0.955);
      let d = length(g);
      if (d < 0.0195) {
        let found = (u32(u.objY.w) >> u32(i)) & 1u;
        let hue = array<vec3f, 5>(vec3f(1.0, 0.62, 0.25), vec3f(0.15, 1.0, 0.62), vec3f(0.35, 0.55, 1.0), vec3f(1.0, 0.32, 0.50), vec3f(1.0, 0.80, 0.30))[i];
        metal = 1.0; albedo = vec3f(0.92, 0.64, 0.30);
        n = normalize(n + 0.8 * vec3f(g.x * cos(a), g.y, -g.x * sin(a)) / 0.0195);
        if (d < 0.0140) {
          metal = 0.0; albedo = hue * 0.08;
          let here = f32(u32(u.objX.w) == u32(i));
          emit = hue * (0.03 + f32(found) * (1.0 + here * (1.6 + 0.7 * sin(u.res.z * 2.4)))) * (0.6 + 0.8 * smoothstep(0.014, 0.0, d));
        }
      }
    }
  }
  let nw = toWorld(n); let rw = reflect(toWorld(rdl), nw);
  let f = pow(clamp(1.0 + dot(rdl, n), 0.0, 1.0), 5.0);
  var refl = env(rw);
  // The table and the globe above, as seen in the lacquer and the brass.
  refl = mix(refl, u.room.xyz * 0.4 + u.glow.xyz * 0.05, smoothstep(0.05, -0.25, rw.y));
  let toGlobe = normalize(-p); let near = length(p);
  let glow = u.glow.xyz * (max(dot(n, toGlobe), 0.0) + 0.12) / (near * near) + u.flash.xyz * 0.12 * max(n.y, 0.0);
  let key = max(dot(nw, normalize(vec3f(-0.62, 0.62, 0.62))), 0.0) * vec3f(0.62, 0.70, 0.88) + max(dot(nw, normalize(vec3f(0.86, 0.30, 0.42))), 0.0) * vec3f(0.60, 0.30, 0.12);
  let ao = 0.35 + 0.65 * smoothstep(-1.36, -1.22, p.y);
  var c = albedo * (key * 1.1 + glow * 1.4 + u.room.xyz) * ao * (1.0 - 0.8 * metal);
  c += mix(vec3f(0.04 + 0.96 * f), albedo, metal) * mix(refl, vec3f(dot(refl, vec3f(0.33))) * 0.5 + 0.10, rough) * ao;
  c += albedo * metal * glow * 0.22 + metal * albedo * 0.012;
  return c + emit * 0.95;
}

fn bokeh(rd: vec3f) -> vec3f {
  var c = vec3f(0);
  let p = rd.xy / max(-rd.z, 0.2);
  for (var i = 0; i < 16; i++) {
    let h = hash13(f32(i) * 7.13 + 2.0);
    let deep = 0.5 + h.z;
    let o = vec2f((h.x - 0.5) * 0.56, -0.015 + h.y * 0.50) + vec2f(sin(u.res.z * 0.05 + h.z * 40.0), cos(u.res.z * 0.043 + h.x * 40.0)) * 0.012;
    let r = mix(0.008, 0.034, h.z * h.z);
    let d = length(p - o);
    let disc = smoothstep(r, r * 0.90, d) * (0.55 + 0.45 * smoothstep(r * 0.55, r * 0.95, d));
    let tw = 0.7 + 0.3 * sin(u.res.z * (0.5 + h.x) + h.y * 40.0);
    c += mix(u.bokehA.xyz, u.bokehB.xyz, step(0.5, fract(h.x * 9.7))) * disc * tw * 0.085 / deep;
  }
  return c;
}

fn behind(ro: vec3f, rd: vec3f, frag: vec4f) -> vec3f {
  var c = vec3f(0);
  let t = (TABLE - ro.y) / rd.y;
  let q = ro + rd * t;
  let edge = smoothstep(-5.2, -2.6, q.z) * step(rd.y, 0.0);
  if (edge > 0.0) {
    let v = q - vec3f(0, TABLE, 0); let r = length(v.xz);
    let grain = noise2(vec2f(q.x * 3.0 + 2.0 * noise2(q.xz * vec2f(0.8, 3.0)), q.z * 42.0)) * 0.6 + 0.4 * noise2(q.xz * vec2f(9.0, 130.0));
    let plank = smoothstep(0.0, 0.012, abs(fract(q.z / 0.95 + 0.35) - 0.5) * 0.95);
    let albedo = mix(vec3f(0.030, 0.016, 0.011), vec3f(0.095, 0.048, 0.028), grain) * (0.35 + 0.65 * plank);
    let shade = smoothstep(0.86, 1.55, r) * 0.80 + 0.20;
    let pool = u.glow.xyz * 1.5 / (0.35 + r * r) + u.flash.xyz * 0.25 / (0.5 + r * r);
    // Light focused by the ball lands as a bright crescent on the far side of the lamp.
    let ca = length((v.xz - vec2f(1.15, -0.55)) * vec2f(1.0, 1.7));
    let caustic = exp(-pow((ca - 0.34) * 7.0, 2.0)) * smoothstep(0.1, 0.7, v.x) * (0.7 + 0.6 * noise2(v.xz * 9.0 + u.res.z * 0.15));
    c = albedo * (pool * shade + vec3f(0.30, 0.34, 0.44) * 0.55 * shade + u.glow.xyz * caustic * 1.2);

    let wob = (noise2(vec2f(q.x * 9.0, q.z * 60.0)) - 0.5) * 0.030;
    let rr = normalize(vec3f(rd.x + wob, -rd.y, rd.z));
    let rol2 = toLocal(q - u.objT.xyz); let rrl = toLocal(rr);
    let bh2 = baseHit(rol2, rrl, 18, 0.004);
    let ball2 = sphere(rol2, rrl, 1.0);
    var rc = u.room.xyz * 0.5;
    if (bh2.x < ball2.x && bh2.x < 9e4) { rc = shadeBase(rol2 + rrl * bh2.x, rrl, bh2.y); }
    else if (ball2.x < 9e4) {
      let h = toWorld(rol2 + rrl * ball2.x) + u.objT.xyz - ro; let z = dot(h, u.camF.xyz);
      let s = vec2f(dot(h, u.camR.xyz), -dot(h, u.camU.xyz) * u.res.x / u.res.y) * u.cam.w / z * 0.5 + 0.5;
      rc = vec3f(0);
      for (var i = 0; i < 5; i++) { rc += textureSampleLevel(sceneTex, samp, s + (hash13(f32(i) + hash21(frag.xy) * 91.0).xy - 0.5) * vec2f(0.03, 0.05), 0.0).rgb * 0.2; }
    }
    let f = 0.05 + 0.55 * pow(1.0 + rd.y, 5.0);
    c += min(rc, vec3f(4.0)) * f * (0.6 + 0.5 * grain);
  }
  if (edge < 1.0) {
    let y = rd.y;
    let halo = exp(-dot(rd.xy - vec2f(0, 0.02), rd.xy - vec2f(0, 0.02)) * 16.0);
    var back = u.room.xyz * (0.35 + 0.65 * smoothstep(0.45, -0.05, y)) + (u.glow.xyz + u.flash.xyz * 0.3) * 0.050 * halo;
    back += bokeh(rd);
    c = mix(back, c, edge);
  }
  return c;
}

fn throughBall(ro: vec3f, rd: vec3f, near: vec3f, frag: vec4f) -> vec3f {
  let n = normalize(near - rd * sqrt(max(1.0 - dot(near, near), 0.0)));
  let rim = 1.0 - clamp(-dot(rd, n), 0.0, 1.0);
  let nw = toWorld(n);
  let screenN = vec2f(dot(nw, u.camR.xyz), -dot(nw, u.camU.xyz)) * vec2f(1.0, u.res.x / u.res.y);
  let w = ripple(n);
  let uv = frag.xy / u.res.xy;
  let bend = screenN * (-0.030 * pow(rim, 3.0) + w * 0.010);
  let split = screenN * (0.0024 * pow(rim, 2.0) + abs(w) * 0.004);
  let c = vec3f(textureSampleLevel(sceneTex, samp, uv + bend + split, 0.0).r, textureSampleLevel(sceneTex, samp, uv + bend, 0.0).g, textureSampleLevel(sceneTex, samp, uv + bend - split, 0.0).b);
  return c * 0.96 * (1.0 - pow(rim, 5.0)) * (1.0 - 0.35 * smoothstep(0.55, 0.95, rim));
}

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let rd = viewRay(frag.xy, u.res.xy);
  let ro = u.cam.xyz;
  let rol = toLocal(ro - u.objT.xyz); let rdl = toLocal(rd);
  let along = -dot(rol, rdl);
  let near = rol + rdl * along; let miss = length(near);
  let px = along * 2.0 / (u.cam.w * u.res.x);
  let inBall = clamp((1.0 - miss) / px + 0.5, 0.0, 1.0);
  let wood = baseHit(rol, rdl, 40, px * 1.4);
  var inBase = wood.z;
  if (inBall > 0.0 && wood.x > along - sqrt(max(1.0 - miss * miss, 0.0))) { inBase *= 1.0 - inBall; }

  // Only pixels on an outline need more than one of these.
  var c = vec3f(0);
  if (inBall < 1.0 && inBase < 1.0) { c = behind(ro, rd, frag); }
  if (inBall > 0.0 && inBase < 1.0) { c = mix(c, throughBall(rol, rdl, near * min(1.0, 0.9999 / miss), frag), inBall); }
  if (inBase > 0.0) { c = mix(c, shadeBase(rol + rdl * wood.x, rdl, wood.y), inBase); }
  return vec4f(c, inBall * (1.0 - inBase));
}
`;

/** Reflections on the glass, added over the snow. The stage's alpha masks out the base. */
export const glass = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var sceneTex: texture_2d<f32>;
@group(0) @binding(3) var nameTex: texture_2d<f32>;
${room}
@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let rd = viewRay(frag.xy, u.res.xy);
  let ro = u.cam.xyz - u.objT.xyz;
  let ball = sphere(ro, rd, 1.0);
  if (ball.x > 9e4) { discard; }
  var n = ro + rd * ball.x;
  let nl = toLocal(n);
  let w = ripple(nl);
  let axis = normalize(u.tap.xyz + vec3f(0, 1e-4, 0));
  n = normalize(n + toWorld(normalize(axis - nl * dot(axis, nl) + vec3f(1e-5))) * w * 0.10);
  let rim = 1.0 - clamp(-dot(rd, n), 0.0, 1.0);
  let f = 0.04 + 0.96 * pow(rim, 5.0);
  var c = env(reflect(rd, n)) * (f * 0.95 + 0.030);
  // The same window once more, upside down, from the far wall of the glass.
  let p1 = refract(rd, n, ETA); let back = n - p1 * 2.0 * dot(n, p1);
  c += env(reflect(p1, -back)) * 0.018;
  c += u.glow.xyz * (0.55 * pow(rim, 3.5) + 0.05 * pow(rim, 1.5));
  let film = 0.5 + 0.5 * cos(6.283 * (rim * 2.3 + vec3f(0.0, 0.33, 0.67)));
  c += film * 0.055 * smoothstep(0.55, 0.92, rim);
  c += (0.35 + film) * max(w, 0.0) * 0.30 * (u.glow.xyz + 0.25);
  let edge = 1.0 - smoothstep(0.982, 1.0, rim);
  return vec4f(c * edge, 0.0);
}
`;
