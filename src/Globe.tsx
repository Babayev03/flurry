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

      let level = 0;
      let warm = false;
      renderer.rest.then(() => setTimeout(() => { warm = true; }, 1000));
      let last = 0;
      let slow = 0;
      let count = 0;
      const frame = (now: number) => {
        if (!alive) return;
        // 60 steady frames look smoother than 120 uneven ones.
        if (now - last < 12) { nextFrame(frame); return; }
        const dt = last ? (now - last) / 1000 : 1 / 60;
        last = now;
        // Judge speed over 40 frames, ignoring pauses and the seconds when shaders still compile.
        if (warm && dt < 0.2) { slow += dt; count++; }
        if (count === 40) {
          if (slow / count > 0.0185 && level < QUALITY.length - 1) level++;
          slow = 0; count = 0;
        }
        const { w, h } = size.current;
        const dpr = Math.min(PixelRatio.get(), QUALITY[level][0]);
        const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
        if (el.width !== pw || el.height !== ph) { el.width = pw; el.height = ph; }
        s.step(dt, w / h);
        if (!renderer.has(s.world)) s.show(0);
        renderer.frame(s, ctx.getCurrentTexture().createView(), pw, ph, QUALITY[level][1]);
        if (Platform.OS !== 'web') ctx.present();
        feel.wind(s.uniforms[4 * 4 - 1] * 0.8 + Math.max(s.uniforms[9 * 4 + 3] - 0.25, 0) * 0.5);
        nextFrame(frame);
      };
      nextFrame(frame);
      onReady();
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
