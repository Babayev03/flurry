/** Uniforms, noise and distance-field helpers shared by every shader. */
export const common = /* wgsl */ `
struct Uniforms {
  res: vec4f,    // width, height, time, dt
  cam: vec4f,    // world camera position, focal length
  camR: vec4f,   // w: how far the camera has dived in (0..1)
  camU: vec4f,   // w: blizzard fog (0..1)
  camF: vec4f,   // w: pulse, 1 right after a tap and then decays
  objX: vec4f,   // globe axes in world space; w: world index
  objY: vec4f,   // w: bit mask of the worlds found so far
  objZ: vec4f,   // w: frame counter
  objT: vec4f,   // globe centre in world space; w: flake count
  grav: vec4f,   // gravity in globe space, w: storm energy
  slosh: vec4f,  // liquid push in globe space, w: liquid spin
  tap: vec4f,    // last tap in globe space, w: seconds since
  flash: vec4f,  // colour of lightning / fireworks, w: seed
  glow: vec4f,   // light the world throws on the table, w: resolution of the ray-marched world
  bokehA: vec4f, // two colours for the lights in the room
  bokehB: vec4f,
  room: vec4f,   // backdrop
  fog: vec4f,    // colour of the white-out
  jitter: vec4f, // sub-pixel offset of this frame's rays; w: 1 = forget earlier frames
  oldCam: vec4f, // last frame's camera in globe space, w: focal length
  oldR: vec4f,
  oldU: vec4f,
  oldF: vec4f,
  fwPos: array<vec4f, 6>, // firework centre, w: start time
  fwCol: array<vec4f, 6>, // firework colour, w: seed
};

const PI = 3.14159265;
const ETA = 0.86; // liquid inside the glass; softer than water so the scene stays readable
const INNER = 0.975;
const MAX_FOG = 7.0;

fn toLocal(v: vec3f) -> vec3f { return vec3f(dot(v, u.objX.xyz), dot(v, u.objY.xyz), dot(v, u.objZ.xyz)); }
fn toWorld(v: vec3f) -> vec3f { return v.x * u.objX.xyz + v.y * u.objY.xyz + v.z * u.objZ.xyz; }
fn viewRay(frag: vec2f, size: vec2f) -> vec3f {
  let p = (frag - 0.5 * size) / size.x * 2.0;
  return normalize(u.camR.xyz * p.x - u.camU.xyz * p.y + u.camF.xyz * u.cam.w);
}

fn innerSize() -> vec2f { return max(round(u.res.xy * u.glow.w), vec2f(1)); }

fn hash11(x: f32) -> f32 { var p = fract(x * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
fn hash21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn hash13(x: f32) -> vec3f {
  var p = fract(vec3f(x) * vec3f(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xxy + p.yzz) * p.zyx);
}
fn noise2(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1, 0)), w.x),
             mix(hash21(i + vec2f(0, 1)), hash21(i + vec2f(1, 1)), w.x), w.y);
}
fn noise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash31(i), hash31(i + vec3f(1, 0, 0)), w.x),
              mix(hash31(i + vec3f(0, 1, 0)), hash31(i + vec3f(1, 1, 0)), w.x), w.y);
  let b = mix(mix(hash31(i + vec3f(0, 0, 1)), hash31(i + vec3f(1, 0, 1)), w.x),
              mix(hash31(i + vec3f(0, 1, 1)), hash31(i + vec3f(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z);
}
/** Evenly spread dither; far less visible than white noise after a few frames. */
fn dither(px: vec2f) -> f32 { return fract(52.9829189 * fract(dot(px + 5.588238 * floor(u.res.z * 60.0) % 64.0, vec2f(0.06711056, 0.00583715)))); }
fn fbm2(p0: vec2f) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < 4; i++) { s += a * noise2(p); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}

fn rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
fn sdBox(p: vec3f, b: vec3f) -> f32 { let q = abs(p) - b; return length(max(q, vec3f(0))) + min(max(q.x, max(q.y, q.z)), 0.0); }
fn sdBox2(p: vec2f, b: vec2f) -> f32 { let q = abs(p) - b; return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0.0); }
fn sdCapsule(p: vec3f, a: vec3f, b: vec3f, ra: f32, rb: f32) -> f32 {
  let pa = p - a; let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
fn sdCyl(p: vec3f, r: f32, h: f32) -> f32 { return sdBox2(vec2f(length(p.xz), p.y), vec2f(r, h)); }
fn sphere(ro: vec3f, rd: vec3f, r: f32) -> vec2f {
  let b = dot(ro, rd); let h = b * b - dot(ro, ro) + r * r;
  if (h < 0.0) { return vec2f(1e5, -1e5); }
  let s = sqrt(h); return vec2f(-b - s, -b + s);
}
/** Light scattered towards the eye by thin air around a point light. */
fn halo(ro: vec3f, rd: vec3f, tmax: f32, l: vec3f, r: f32) -> f32 {
  let q = ro - l; let b = dot(rd, q);
  let s = 1.0 / sqrt(max(dot(q, q) - b * b, 0.0) + r * r);
  return s * (atan((tmax + b) * s) - atan(b * s));
}
`;

/** The snow each flake leaves behind, as a height map over the ground. */
export const snowMap = /* wgsl */ `
fn snowAt(xz: vec2f) -> f32 { return textureSampleLevel(snowTex, samp, xz * 0.5 + 0.5, 0.0).x; }
`;

/** Little models used by more than one world. Each returns (distance, material). */
export const props = /* wgsl */ `
const M_SNOW = 1.0; const M_WALL = 2.0; const M_ROOF = 3.0; const M_PINE = 4.0; const M_LAMP = 5.0;
const M_WOOD = 6.0; const M_ROCK = 7.0; const M_WATER = 8.0; const M_RED = 9.0; const M_LEAF = 10.0;
const M_TOWER = 11.0; const M_COAL = 12.0; const M_CARROT = 13.0; const M_SAIL = 14.0; const M_METAL = 15.0;

struct Surface { albedo: vec3f, emit: vec3f, gloss: f32 };

fn near(a: vec2f, b: vec2f) -> vec2f { return select(b, a, a.x < b.x); }

/** Pine tree standing on the origin. */
fn pine(p: vec3f, h: f32, r: f32) -> f32 {
  let y = p.y / h;
  let q = length(p.xz);
  let bound = max(q - r * 1.15, max(-p.y, p.y - h));
  if (bound > 0.06) { return bound; }
  let tier = y * 5.5;
  let k = fract(tier);
  let a = atan2(p.z, p.x);
  let taper = pow(max(1.0 - y, 0.0), 0.85);
  let ft = floor(tier);
  let cut = 1.0 + 0.10 * sin(a * 7.0 + ft * 2.4) + 0.07 * sin(a * 12.0 + ft * 5.1 + 1.0) + 0.06 * sin(a * 31.0 + ft);
  let radius = r * taper * (0.62 + 0.46 * (1.0 - k)) * cut;
  return max((q - radius) * 0.5, max(-p.y, p.y - h) * 0.8);
}

/** House with a gabled roof (ridge along z) and snow lying on it. */
fn house(p: vec3f, b: vec3f, rise: f32, snow: f32) -> vec2f {
  let ax = abs(p.x);
  let n = normalize(vec2f(rise, b.x));
  let slope = dot(vec2f(ax, p.y - b.y - rise), n);
  let wall = max(sdBox(p - vec3f(0, b.y * 0.5, 0), vec3f(b.x, b.y * 0.5 + rise, b.z)), slope);
  let eave = max(ax - b.x - 0.018, abs(p.z) - b.z - 0.018);
  let roof = max(abs(slope) - 0.006, eave);
  let cap = max(abs(slope - snow * 0.5 - 0.004) - snow * 0.5, eave - 0.004) - 0.003;
  return near(near(vec2f(wall, M_WALL), vec2f(roof, M_ROOF)), vec2f(cap, M_SNOW));
}
`;
