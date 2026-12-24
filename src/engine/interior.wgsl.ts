/** Ray-marches the world inside the glass. Output: colour, and distance along the ray for the flakes. */
export const interior = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var snowTex: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1);
}

fn march(ro: vec3f, rd: vec3f, tmax: f32, steps: i32) -> vec2f {
  var t = 0.004;
  for (var i = 0; i < steps; i++) {
    let h = map(ro + rd * t);
    if (h.x < 0.0008 + 0.0006 * t && h.y > 0.5) {
      // Steep snow can be overshot; step back out of it or it would shadow itself.
      var back = h.x;
      for (var k = 0; k < 4 && back < -0.0004; k++) { t += back * 1.3; back = map(ro + rd * t).x; }
      return vec2f(max(t, 0.0), h.y);
    }
    t += h.x;
    if (t > tmax) { break; }
  }
  return vec2f(tmax, 0.0);
}
fn normalAt(p: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.0011;
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}
fn shadow(p: vec3f, l: vec3f) -> f32 {
  var t = 0.012; var s = 1.0;
  for (var i = 0; i < 12; i++) {
    let h = map(p + l * t).x;
    s = min(s, 9.0 * h / t);
    t += clamp(h, 0.014, 0.12);
    if (s < 0.01 || t > 0.8) { break; }
  }
  return clamp(s, 0.0, 1.0);
}
fn occlusion(p: vec3f, n: vec3f) -> f32 {
  var o = 0.0;
  o += (0.018 - map(p + n * 0.018).x) * 14.0;
  o += (0.050 - map(p + n * 0.050).x) * 6.0;
  o += (0.110 - map(p + n * 0.110).x) * 2.6;
  return clamp(1.0 - o, 0.12, 1.0);
}

fn lit(p: vec3f, n: vec3f, rd: vec3f, m: f32, s: Surface, sh: f32, ao: f32) -> vec3f {
  let l = normalize(MOON_DIR);
  let nl = dot(n, l);
  let wrap = select(max(nl, 0.0), max(nl * 0.75 + 0.25, 0.0), m == M_SNOW || m == M_LEAF);
  var light = mix(AMB_LOW, AMB_TOP, n.y * 0.5 + 0.5) * ao + MOON_COL * wrap * sh;
  light += u.flash.xyz * (0.25 + 0.75 * max(n.y, 0.0)) * ao;
  var spec = vec3f(0);
  let h = normalize(l - rd);
  spec += MOON_COL * pow(max(dot(n, h), 0.0), 40.0) * sh * s.gloss * 1.5;
  for (var i = 0; i < LIGHTS; i++) {
    let v = L_POS[i].xyz - p; let d2 = dot(v, v); let r = L_POS[i].w;
    let dir = v / sqrt(d2 + 1e-5);
    let fall = r * r / (d2 + r * r * 0.18);
    light += L_COL[i] * max(dot(n, dir) * 0.7 + 0.3, 0.0) * fall * mix(ao, 1.0, 0.4) * 0.85;
    spec += L_COL[i] * pow(max(dot(n, normalize(dir - rd)), 0.0), 30.0) * fall * s.gloss;
  }
  var c = s.albedo * light + s.emit + spec;
  if (m == M_SNOW) {
    let g = p * 210.0; let id = floor(g);
    let k = hash13(dot(id, vec3f(1.0, 57.0, 113.0)));
    let facet = normalize(k - 0.5);
    let glint = pow(max(dot(reflect(rd, facet), l), 0.0), 60.0) * smoothstep(0.45, 0.1, length(fract(g) - 0.5));
    c += (MOON_COL * sh + light * 0.4) * glint * 5.0;
  }
  return c;
}

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let rdw = viewRay(frag.xy + u.jitter.xy, innerSize());
  let ro = toLocal(u.cam.xyz - u.objT.xyz);
  let rd0 = toLocal(rdw);
  // Rays just past the rim are pulled onto it, so upscaling has no dark fringe.
  let b = dot(ro, rd0); let miss = sqrt(max(dot(ro, ro) - b * b, 0.0));
  if (miss > 1.03) { return vec4f(0); }
  var q = ro + rd0 * -b;
  q *= min(1.0, 0.9992 / max(miss, 1e-4));
  let n0 = normalize(q - rd0 * sqrt(max(1.0 - dot(q, q), 0.0)));
  let rd = refract(rd0, n0, ETA);
  let p0 = n0 * INNER;
  let te = max(-2.0 * dot(p0, rd) , 0.02);

  let hit = march(p0, rd, te, 80);
  var c: vec3f;
  var t = hit.x;
  if (hit.y > 0.5) {
    let p = p0 + rd * t;
    // Where the ground meets the glass we look at its cut face.
    let cut = t < 0.0045 && map(p0).x < 0.0;
    var n = normalAt(p);
    if (cut) { n = normalize(n0 + vec3f(0, 0.45, 0)); }
    let s = surface(p, n, hit.y);
    var ao = 0.85; var sh = 0.75;
    if (!cut) {
      ao = occlusion(p, n); sh = 0.0;
      if (dot(n, MOON_DIR) > -0.2) { sh = shadow(p + n * 0.006, normalize(MOON_DIR)); }
    }
    c = lit(p, n, rd, hit.y, s, sh, ao);
    if (cut && hit.y == M_WATER) {
      let deep = clamp(-map(p0).x * 4.5, 0.0, 1.0);
      let a = noise3(vec3f(p.xz * 7.0, p.y * 3.0 + u.res.z * 0.25)); let b = noise3(vec3f(p.zx * 13.0, p.y * 5.0 - u.res.z * 0.35));
      let ray = pow(1.0 - abs(a + b - 1.0), 9.0);
      c = (mix(vec3f(0.035, 0.115, 0.165), vec3f(0.003, 0.010, 0.026), pow(deep, 0.55)) + vec3f(0.04, 0.11, 0.13) * ray * (1.0 - deep)) * 0.42;
      c += vec3f(0.20, 0.30, 0.36) * smoothstep(0.045, 0.0, deep) + u.flash.xyz * 0.05;
    } else if (hit.y == M_WATER) {
      var wn = n;
      wn = normalize(wn + 0.030 * vec3f(noise2(p.xz * 40.0 + u.res.z * 0.6) - 0.5, 0.0, noise2(p.zx * 40.0 - u.res.z * 0.6) - 0.5) * (1.0 + 3.0 * wet()));
      let r = reflect(rd, wn); let ro2 = p + wn * 0.004;
      let far = sphere(ro2, r, INNER).y;
      let h2 = march(ro2, r, far, 34);
      var rc: vec3f;
      if (h2.y > 0.5 && h2.y != M_WATER) {
        let p2 = ro2 + r * h2.x; let n2 = normalAt(p2);
        rc = lit(p2, n2, r, h2.y, surface(p2, n2, h2.y), 0.6, 0.8);
      } else { rc = sky(ro2, r, far, frag.xy) + air(ro2, r, far, frag.xy + 9.0); }
      let f = 0.06 + 0.94 * pow(clamp(1.0 + dot(rd, wn), 0.0, 1.0), 4.0);
      c = mix(c, rc, clamp(f * 1.25, 0.0, 0.92) * s.gloss);
    }
    c = mix(c, sky(p0, rd, te, frag.xy), 0.10 * smoothstep(0.6, 1.9, t));
  } else {
    t = te;
    c = sky(p0, rd, te, frag.xy);
  }
  c += air(p0, rd, t, frag.xy);
  for (var i = 0; i < LIGHTS; i++) {
    c += L_COL[i] * halo(p0, rd, t, L_POS[i].xyz, 0.035) * (0.0065 + 0.05 * u.camU.w) * L_POS[i].w * 5.0;
  }
  // Storm: churning white-out.
  let fog = u.camU.w;
  if (fog > 0.003) {
    let m = p0 + rd * min(t, 0.7) * 0.5;
    // Twisted streaks, so the white-out turns like a whirlpool.
    let a = rot(m.xz, u.res.z * 3.4 + m.y * 2.4);
    let n1 = noise3(vec3f(a.x * 3.2, m.y * 7.0 - u.res.z * 0.9, a.y * 3.2));
    let n2 = noise3(vec3f(a.y * 9.0, m.y * 19.0 + u.res.z * 1.6, a.x * 9.0));
    let churn = 0.35 + 1.1 * n1 * (0.45 + 1.0 * n2);
    let k = 1.0 - exp(-fog * fog * MAX_FOG * churn * min(t, 1.2) * 1.6);
    let lift = 0.40 + 0.35 * smoothstep(-0.8, 0.9, m.y);
    c = mix(c, u.fog.xyz * lift * (0.35 + 0.85 * churn) + u.flash.xyz * 0.6, k);
  }
  return vec4f(max(c, vec3f(0)), t);
}
`;
