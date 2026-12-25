import { DeviceMotion, type DeviceMotionMeasurement } from 'expo-sensors';
import { useEffect, useRef } from 'react';
import { PixelRatio, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Canvas, requestAnimationFrame as nextFrame, type CanvasRef } from 'react-native-webgpu';
import { createRenderer } from './engine/renderer.ts';
import { Sim } from './engine/sim.ts';
import { createFeel } from './feel.ts';

const G = 9.80665;
const HOLD_MS = 260;
// Sharpness of the whole picture, and of the ray-marched world inside it. Slow phones slide down the list.
const QUALITY = [[3, 0.46], [2.7, 0.46], [2.4, 0.45], [2, 0.45], [1.6, 0.44], [1.25, 0.42]] as const;
const WEB = Platform.OS === 'web';
const WEB_QUALITY = [[2, 0.45], [1.6, 0.44], [1.25, 0.42], [1, 0.42], [0.8, 0.42]] as const;
const HEAVY = 0.12; // the part of the frames a browser may miss because the graphics chip is still busy
const REST = 60; // frames after a pause that are not judged: the graphics chip has to wake up first

type Props = { onReady: () => void; onPlay: () => void; onError: (message: string) => void };

export function Globe({ onReady, onPlay, onError }: Props) {
  const canvas = useRef<CanvasRef>(null);
  const size = useRef({ w: 1, h: 1 });
  const sim = useRef<Sim>(null);
  sim.current ??= new Sim();

  useEffect(() => {
    const s = sim.current!;
    const feel = createFeel();
    let alive = true;
    let stop = () => {};
    s.onEvent = (e) => feel.on(e);

    (async () => {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw new Error('This device has no WebGPU support.');
      const device = await adapter.requestDevice();
      device.addEventListener('uncapturederror', (e) => console.error('[gpu]', e.error.message));
      const format = navigator.gpu.getPreferredCanvasFormat();
      const renderer = await createRenderer(device, format);
      const ctx = canvas.current?.getContext('webgpu');
      if (!alive || !ctx) { renderer.destroy(); return; }
      ctx.configure({ device, format, alphaMode: 'opaque' });
      const el = ctx.canvas as unknown as { width: number; height: number };
      stop = () => renderer.destroy();

      const quality = WEB ? WEB_QUALITY : QUALITY;
      let level = 0;
      let warm = false;
      renderer.rest.then(() => setTimeout(() => { warm = true; }, WEB ? 0 : 1000));
      let last = 0;
      let slow = 0;
      let count = 0;

      let open = !WEB, waiting = 0, rest = 5, heavy = 0, drawn = 0, missed = 0, spent = 0, before = 1, fixed = false;
      // The time until a frame is reported ready says little: Safari needs 10 ms for that even with a tiny picture.
      // So this counts the frames that could not start because the chip was still busy.
      const judge = (dt: number) => {
        if (dt > 0.2) rest = REST;
        if (!warm || rest > 0) { if (warm) rest--; drawn = missed = spent = 0; return; }
        drawn++; spent += dt;
        if (drawn < (open ? 40 : 20)) return;
        const miss = missed / (missed + drawn), slowNow = spent / drawn > 0.03;
        drawn = missed = spent = 0;
        const tooSlow = miss > HEAVY, lower = tooSlow && !fixed && level < quality.length - 1;
        // Fewer pixels do not help when something else slows the browser down. Then the sharp picture comes back.
        if (tooSlow && !fixed && level > 0 && miss > before * 0.85) { level--; fixed = true; if (open) return; }
        if (!open) {
          // The right quality is found behind the opening screen.
          if (lower && !fixed) { level++; before = miss; } else { open = true; onReady(); }
          return;
        }
        heavy = tooSlow ? heavy + (slowNow ? 4 : 1) : 0;
        if (heavy >= 4 && lower) { level++; heavy = 0; before = miss; }
      };

      const frame = (now: number) => {
        if (!alive) return;
        // 60 steady frames look smoother than 120 uneven ones. And browsers let unfinished frames pile up,
        // which makes everything late and uneven: two are enough.
        if (now - last < 12) { nextFrame(frame); return; }
        if (waiting >= 2) { missed++; nextFrame(frame); return; }
        const dt = last ? (now - last) / 1000 : 1 / 60;
        last = now;
        if (WEB) judge(dt);
        // Judge speed over 40 frames, ignoring pauses and the seconds when shaders still compile.
        else if (warm && dt < 0.2) { slow += dt; count++; }
        if (count === 40) {
          if (slow / count > 0.0185 && level < quality.length - 1) level++;
          slow = 0; count = 0;
        }
        const { w, h } = size.current;
        const dpr = Math.min(PixelRatio.get(), quality[level][0]);
        const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
        if (el.width !== pw || el.height !== ph) { el.width = pw; el.height = ph; }
        s.step(dt, w / h);
        if (!renderer.has(s.world)) s.show(0);
        renderer.frame(s, ctx.getCurrentTexture().createView(), pw, ph, quality[level][1]);
        if (WEB) {
          waiting++;
          device.queue.onSubmittedWorkDone().then(() => { waiting--; });
        } else ctx.present();
        feel.wind(s.uniforms[4 * 4 - 1] * 0.8 + Math.max(s.uniforms[9 * 4 + 3] - 0.25, 0) * 0.5);
        nextFrame(frame);
      };
      nextFrame(frame);
      if (!WEB) onReady();
    })().catch((e) => onError(String(e?.message ?? e)));

    return () => { alive = false; stop(); feel.destroy(); };
  }, []);

  useMotion(sim);
  const touch = useTouch(sim, size, onPlay);

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}
      {...touch}
    >
      <Canvas ref={canvas} style={StyleSheet.absoluteFill} pointerEvents="none" android={{ backingView: 'SurfaceView' }} />
    </View>
  );
}

function useMotion(sim: React.RefObject<Sim | null>) {
  useEffect(() => {
    let last = 0;
    const listen = (m: DeviceMotionMeasurement) => {
      const all = m.accelerationIncludingGravity;
      if (!all || all.x == null) return;
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const a = m.acceleration ?? { x: 0, y: 0, z: 0 };
      const g: [number, number, number] = [(all.x - a.x) / G, (all.y - a.y) / G, (all.z - a.z) / G];
      sim.current?.motion([-a.x / G, -a.y / G, -a.z / G], g, dt);
    };
    let sub: { remove(): void } | undefined;
    let gone = false;
    const start = async () => {
      const { granted } = await DeviceMotion.requestPermissionsAsync();
      if (!granted || gone || sub) return;
      DeviceMotion.setUpdateInterval(16);
      sub = DeviceMotion.addListener(listen);
    };
    if (Platform.OS !== 'web') { start().catch(() => {}); return () => { gone = true; sub?.remove(); }; }

    // Browsers only ask for motion access after a touch. Without a sensor: mouse and space bar.
    const first = () => { if ('ontouchstart' in window) start().catch(() => {}); };
    const key = (e: KeyboardEvent) => { if (e.code === 'Space') sim.current?.shake(); };
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') sim.current?.lookAt((e.clientX / window.innerWidth) * 2 - 1); };
    window.addEventListener('click', first, { once: true });
    window.addEventListener('keydown', key);
    window.addEventListener('pointermove', move);
    return () => {
      gone = true; sub?.remove();
      window.removeEventListener('click', first); window.removeEventListener('keydown', key); window.removeEventListener('pointermove', move);
    };
  }, []);
}

/** Tap knocks, drag spins, hold leans in. */
function useTouch(sim: React.RefObject<Sim | null>, size: React.RefObject<{ w: number; h: number }>, onPlay: () => void) {
  const t = useRef({ x: 0, y: 0, px: 0, py: 0, mode: 'none' as 'none' | 'down' | 'drag' | 'hold', timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const end = (e: GestureResponderEvent, cancelled: boolean) => {
    const s = t.current; const { w, h } = size.current;
    clearTimeout(s.timer);
    if (s.mode === 'down' && !cancelled && sim.current?.tap(s.x / w, s.y / h, w / h)) onPlay();
    if (s.mode === 'drag') sim.current?.dragEnd();
    sim.current?.hold(false);
    s.mode = 'none';
  };
  return {
    onStartShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => {
      const { pageX, pageY } = e.nativeEvent; const s = t.current;
      Object.assign(s, { x: pageX, y: pageY, px: pageX, py: pageY, mode: 'down' });
      s.timer = setTimeout(() => { if (s.mode === 'down') { s.mode = 'hold'; sim.current?.hold(true); onPlay(); } }, HOLD_MS);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const { pageX, pageY } = e.nativeEvent; const s = t.current;
      if (s.mode === 'down' && Math.hypot(pageX - s.x, pageY - s.y) > 8) { clearTimeout(s.timer); s.mode = 'drag'; sim.current?.dragStart(); onPlay(); }
      if (s.mode === 'drag' || s.mode === 'hold') sim.current?.dragBy(((pageX - s.px) / size.current.w) * 3.4, (pageY - s.py) / size.current.h);
      s.px = pageX; s.py = pageY;
    },
    onResponderRelease: (e: GestureResponderEvent) => end(e, false),
    onResponderTerminate: (e: GestureResponderEvent) => end(e, true),
  };
}
