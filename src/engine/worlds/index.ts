import { lighthouse } from './lighthouse.ts';
import { midnight } from './midnight.ts';
import { polar } from './polar.ts';
import { sakura } from './sakura.ts';
import { village } from './village.ts';

type RGB = [number, number, number];

export interface World {
  name: string;
  /** WGSL that models, colours and lights the world. See README, "Add your own world". */
  wgsl: string;
  /** Light it throws on the table, the lights in the room, and the backdrop. */
  glow: RGB;
  bokeh: [RGB, RGB];
  room: RGB;
  /** Colour of the white-out when it is shaken hard. */
  fog: RGB;
  /** Share of the flakes that is drawn; the rest only settle. */
  density: number;
}

/** The last world stays hidden until all the others have been found. */
export const worlds: World[] = [
  {
    name: 'SILENT NIGHT',
    density: 1,
    wgsl: village,
    fog: [0.42, 0.55, 0.85],
    glow: [0.24, 0.28, 0.5],
    bokeh: [[1.0, 0.5, 0.18], [0.85, 0.16, 0.12]],
    room: [0.012, 0.015, 0.034],
  },
  {
    name: 'POLAR LIGHTS',
    density: 0.85,
    wgsl: polar,
    fog: [0.30, 0.66, 0.66],
    glow: [0.09, 0.42, 0.33],
    bokeh: [[0.1, 0.85, 0.55], [0.45, 0.2, 0.9]],
    room: [0.005, 0.018, 0.024],
  },
  {
    name: 'LAST LIGHTHOUSE',
    density: 0.38,
    wgsl: lighthouse,
    fog: [0.36, 0.42, 0.60],
    glow: [0.28, 0.27, 0.31],
    bokeh: [[0.95, 0.62, 0.25], [0.25, 0.4, 0.8]],
    room: [0.010, 0.013, 0.024],
  },
  {
    name: 'SAKURA SNOW',
    density: 0.7,
    wgsl: sakura,
    fog: [1.0, 0.60, 0.68],
    glow: [0.62, 0.24, 0.24],
    bokeh: [[1.0, 0.36, 0.42], [1.0, 0.62, 0.3]],
    room: [0.03, 0.011, 0.02],
  },
  {
    name: 'MIDNIGHT',
    density: 0.42,
    wgsl: midnight,
    fog: [1.0, 0.68, 0.32],
    glow: [0.62, 0.33, 0.13],
    bokeh: [[1.0, 0.68, 0.24], [0.9, 0.24, 0.3]],
    room: [0.022, 0.012, 0.018],
  },
];
