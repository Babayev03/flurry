/** Bloom and the final grade. */
const quad = /* wgsl */ `
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Q {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Q(vec4f(p * vec2f(2, -2) + vec2f(-1, 1), 0, 1), p);
}
`;
export const bloomDown = /* wgsl */ `
${quad}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
fn tap(uv: vec2f) -> vec3f { let c = min(textureSampleLevel(src, samp, uv, 0.0).rgb, vec3f(24.0)); return c / (1.0 + 0.10 * max(c.r, max(c.g, c.b))); }
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = tap(q.uv) * 0.25;
  c += (tap(q.uv + t * vec2f(-1, -1)) + tap(q.uv + t * vec2f(1, -1)) + tap(q.uv + t * vec2f(-1, 1)) + tap(q.uv + t * vec2f(1, 1))) * 0.125;
  c += (tap(q.uv + t * vec2f(-2, 0)) + tap(q.uv + t * vec2f(2, 0)) + tap(q.uv + t * vec2f(0, 2)) + tap(q.uv + t * vec2f(0, -2))) * 0.0625;
  return vec4f(c, 1);
}
`;
export const bloomUp = /* wgsl */ `
${quad}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = vec3f(0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    c += textureSampleLevel(src, samp, q.uv + t * vec2f(f32(x), f32(y)), 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y)));
  } }
  return vec4f(c / 16.0, 1);
}
`;
/** Smooths what is still jagged: fine lines on the plate, the brass, the gems (FXAA). */
export const smoothEdges = /* wgsl */ `
${quad}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  let here = textureSampleLevel(src, samp, q.uv, 0.0);
  let m = here.rgb;
  // Inside the glass the picture is smooth already, and this filter would eat the small flakes.
  if (here.a > 0.5) { return vec4f(m, 1); }
  let nw = luma(textureSampleLevel(src, samp, q.uv + t * vec2f(-1, -1), 0.0).rgb); let ne = luma(textureSampleLevel(src, samp, q.uv + t * vec2f(1, -1), 0.0).rgb);
  let sw = luma(textureSampleLevel(src, samp, q.uv + t * vec2f(-1, 1), 0.0).rgb); let se = luma(textureSampleLevel(src, samp, q.uv + t * vec2f(1, 1), 0.0).rgb);
  let l = luma(m);
  let lo = min(l, min(min(nw, ne), min(sw, se))); let hi = max(l, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.035, hi * 0.10)) { return vec4f(m, 1); }
  var d = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  let k = max((nw + ne + sw + se) * 0.03125, 0.0078);
  d = clamp(d / (min(abs(d.x), abs(d.y)) + k), vec2f(-8), vec2f(8)) * t;
  let a = 0.5 * (textureSampleLevel(src, samp, q.uv - d / 6.0, 0.0).rgb + textureSampleLevel(src, samp, q.uv + d / 6.0, 0.0).rgb);
  let b = a * 0.5 + 0.25 * (textureSampleLevel(src, samp, q.uv - d * 0.5, 0.0).rgb + textureSampleLevel(src, samp, q.uv + d * 0.5, 0.0).rgb);
  let lb = luma(b);
  return vec4f(select(b, a, lb < lo || lb > hi), 1);
}
`;
export const grade = /* wgsl */ `
${quad}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var<uniform> u: Uniforms;
fn film(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0), vec3f(1)); }
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let v = q.uv - 0.5;
  let ca = v * dot(v, v) * 0.006;
  var c = vec3f(textureSampleLevel(src, samp, q.uv + ca, 0.0).r, textureSampleLevel(src, samp, q.uv, 0.0).g, textureSampleLevel(src, samp, q.uv - ca, 0.0).b);
  let b = textureSampleLevel(bloom, samp, q.uv, 0.0).rgb;
  c = c * 0.96 + b * 0.026;
  c *= 1.0 - 0.75 * smoothstep(0.30, 0.95, length(v * vec2f(0.95, 1.15)));
  c = film(c * 0.92);
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = mix(vec3f(l), c, 1.12);
  c = pow(max(c, vec3f(0)), vec3f(1.22));
  c = pow(max(c, vec3f(0)), vec3f(1.0 / 2.2));
  c += (hash21(q.pos.xy + fract(u.res.z) * 100.0) - 0.5) * 0.014;
  return vec4f(c, textureSampleLevel(src, samp, q.uv, 0.0).a);
}
`;
