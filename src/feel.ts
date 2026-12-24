import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import type { GlobeEvent } from './engine/sim.ts';

const { Light, Medium, Heavy, Rigid, Soft } = Haptics.ImpactFeedbackStyle;

/** Sound and vibration for everything the globe does. */
export function createFeel() {
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  const glass = createAudioPlayer(require('../assets/sounds/glass.m4a'));
  const shimmer = createAudioPlayer(require('../assets/sounds/shimmer.m4a'));
  const thunders = [createAudioPlayer(require('../assets/sounds/thunder1.m4a')), createAudioPlayer(require('../assets/sounds/thunder2.m4a'))];
  let clap = 0;
  const bursts = [
    createAudioPlayer(require('../assets/sounds/firework1.m4a')),
    createAudioPlayer(require('../assets/sounds/firework2.m4a')),
    createAudioPlayer(require('../assets/sounds/firework3.m4a')),
  ];
  let burst = 0;
  const wind = createAudioPlayer(require('../assets/sounds/wind.m4a'));
  wind.loop = true;
  wind.volume = 0;
  const all: AudioPlayer[] = [glass, shimmer, ...thunders, ...bursts, wind];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let windOn = false;
  let windVolume = 0;

  const play = (p: AudioPlayer, volume: number) => {
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  };
  const bump = (style: Haptics.ImpactFeedbackStyle) => { if (Platform.OS !== 'web') Haptics.impactAsync(style).catch(() => {}); };
  const later = (ms: number, fn: () => void) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };

  return {
    on(e: GlobeEvent) {
      if (e.type === 'tap') {
        play(glass, 0.45 + 0.4 * e.strength);
        bump(e.strength > 0.7 ? Rigid : Light);
      } else if (e.type === 'storm') {
        for (let i = 0; i < 9; i++) later(i * 120, () => bump(i < 4 ? Soft : Medium));
      } else if (e.type === 'world') {
        play(shimmer, e.first ? 0.7 : 0.4);
        bump(Heavy);
      } else if (e.type === 'thunder') {
        later(e.delay * 1000, () => { play(thunders[clap++ % 2], 1); bump(Heavy); later(110, () => bump(Medium)); });
      } else {
        later(90, () => { play(bursts[burst++ % 3], 0.5 + Math.random() * 0.35); bump(Soft); });
      }
    },
    /** Loudness of the wind, 0..1, called every frame. */
    wind(level: number) {
      const v = Math.round(Math.min(level, 1) * 40) / 40;
      if (v === windVolume) return;
      windVolume = v;
      wind.volume = v * 0.9;
      if (v > 0 && !windOn) wind.play();
      if (v === 0 && windOn) wind.pause();
      windOn = v > 0;
    },
    destroy() { timers.forEach(clearTimeout); all.forEach((p) => p.release()); },
  };
}
