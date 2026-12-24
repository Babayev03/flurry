/**
 * Turns the small, jagged picture of the world into a large, smooth one.
 * Every frame looks through slightly different points of each pixel; this pass adds them up,
 * following the globe as it turns.
 */
export const resolve = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var sceneTex: texture_2d<f32>;
@group(0) @binding(3) var oldTex: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1);
}
// Very bright spots are squeezed while averaging, or they would crawl.
fn squeeze(c: vec3f) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b))); }
fn release(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.002); }

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let rd0 = toLocal(viewRay(frag.xy, u.res.xy));
  let ro = toLocal(u.cam.xyz - u.objT.xyz);
  let b = dot(ro, rd0); let miss = sqrt(max(dot(ro, ro) - b * b, 0.0));
  if (miss > 1.02) { return vec4f(0); }

  let size = innerSize();
  let uv = frag.xy / u.res.xy;
  let s = uv * size - u.jitter.xy;
  let base = vec2i(floor(s));
  var sum = vec3f(0); var total = 0.0; var closest = 0.0; var t = 1.0;
  var m1 = vec3f(0); var m2 = vec3f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let i = clamp(base + vec2i(x, y), vec2i(0), vec2i(size) - 1);
    let raw = textureLoad(sceneTex, i, 0);
    let c = squeeze(raw.rgb);
    let d = vec2f(base + vec2i(x, y)) + 0.5 - s;
    let w = exp(-dot(d, d) * 2.4);
    sum += c * w; total += w;
    if (w > closest) { closest = w; t = raw.a; }
    m1 += c; m2 += c * c;
  } }
  let now = sum / total;
  if (u.jitter.w > 0.5) { return vec4f(release(now), t); }

  // Where was this spot in the last frame?
  let q = (ro + rd0 * -b) * min(1.0, 0.9992 / max(miss, 1e-4));
  let n = normalize(q - rd0 * sqrt(max(1.0 - dot(q, q), 0.0)));
  let p = n * INNER + refract(rd0, n, ETA) * t;
  let v0 = p - ro; let v1 = p - u.oldCam.xyz;
  let a0 = vec2f(dot(v0, toLocal(u.camR.xyz)), dot(v0, toLocal(u.camU.xyz))) * u.cam.w / dot(v0, toLocal(u.camF.xyz));
  let a1 = vec2f(dot(v1, u.oldR.xyz), dot(v1, u.oldU.xyz)) * u.oldCam.w / dot(v1, u.oldF.xyz);
  let shift = (a1 - a0) * vec2f(0.5, -0.5 * u.res.x / u.res.y);
  let before = textureSampleLevel(oldTex, samp, uv + shift, 0.0);

  let mean = m1 / 9.0; let dev = sqrt(max(m2 / 9.0 - mean * mean, vec3f(0)));
  let old = clamp(squeeze(before.rgb), mean - dev * 1.35 - 0.002, mean + dev * 1.35 + 0.002);
  let travel = length(shift * u.res.xy);
  let k = mix(0.035, 0.13, closest) + 0.10 * clamp(travel * 0.12, 0.0, 1.0);
  let depth = select(t, mix(before.a, t, 0.2), abs(before.a - t) < 0.05);
  return vec4f(release(mix(old, now, k)), depth);
}
`;
