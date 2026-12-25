# Flurry

A snow globe for your phone. Tap it, spin it, hold it, and shake it hard: when the snow clears, there is a new world inside.

**[Try it in your browser](https://babayev03.github.io/flurry/)** (needs WebGPU; press space to shake)

<p align="center"><img src="docs/flurry.gif" width="400" alt="The globe is tapped, then shaken; the snow clears and a new world is inside"></p>

There are no images and no 3D models in this app. The five worlds, the glass, the wood, the brass and 12,000 snowflakes are drawn by shaders, live, at 60 frames per second on an iPhone 14 Pro.

![The five worlds: a Christmas village, northern lights, a lighthouse, cherry blossom, and a city at midnight](docs/worlds.jpg)

## What it does

| You | The globe |
| --- | --- |
| **Tap** | Rocks on the table. A ripple runs through the glass, and snow jumps from your finger. |
| **Shake** | White-out. When the snow clears, you are somewhere else. |
| **Spin** | Turns, and the snow keeps turning after the glass has stopped. |
| **Hold** | You lean in close and time slows down. |
| **Tilt** | The snow falls to the real ground, even upside down. The sea in the lighthouse world stays level. |

Tapping also does something different in each world: it calls lightning at the lighthouse and launches fireworks at midnight. The five gems on the base light up as you find the worlds. The last one appears only after the other four.

## Run it

It needs a development build, because Expo Go does not include WebGPU.

```bash
npm install
npx expo run:ios --device    # or: npx expo run:android --device
npm run web                  # in a browser with WebGPU; press space to shake
```

Tested on an iPhone 14 Pro, in Safari and in Chromium. Android should work but has not been tested yet; reports are welcome.

## How it works

Built with [Expo](https://expo.dev) and [react-native-webgpu](https://github.com/wcandillon/react-native-webgpu). Each frame, in [`renderer.ts`](src/engine/renderer.ts):

1. **Snow moves.** A compute shader moves every flake through a swirling liquid, and lets it land on the roofs and the ground ([`flakes.wgsl.ts`](src/engine/flakes.wgsl.ts)).
2. **Snow piles up.** Landed flakes are counted into a small height map, and the models grow a snow layer from it. Shake, and the roofs really lose their snow.
3. **The world is ray-marched** through the curved glass, at a lower resolution ([`interior.wgsl.ts`](src/engine/interior.wgsl.ts)). Then many frames are added up into one smooth, sharp picture that follows the globe as it turns ([`resolve.wgsl.ts`](src/engine/resolve.wgsl.ts)).
4. **The room, base and table** are drawn at full resolution ([`stage.wgsl.ts`](src/engine/stage.wgsl.ts)).
5. **Flakes are drawn on top.** Each one solves where the glass bends it to, so it lines up with the world behind.
6. **Reflections, bloom and colour** finish the picture.

The physics of the toy itself (rocking, spinning, storms) is plain TypeScript in [`sim.ts`](src/engine/sim.ts). If a phone is too slow, the resolution drops until it is smooth.

## Add your own world

A world is one file of WGSL in [`src/engine/worlds`](src/engine/worlds). It describes:

- `map(p)`: the shapes, as a distance field
- `surface(p, n, m)`: the colour and glow of each material
- `sky(...)` and `air(...)`: what is behind, and light in the air
- a few constants for the moon, the lamps and the snow colour

Copy `village.ts`, add it to `worlds/index.ts`, add its name to `tools/names.py` for the brass plate, and raise the `5`s for rows and gems in `stage.wgsl.ts`.

You can look at it without a phone:

```bash
node tools/shoot.ts out.png --world 2 --t 12                    # one picture
node tools/shoot.ts x --shake 3 --t 9 --every 2 --out frames    # frames for a video
node tools/bench.ts                                             # what each part costs
```

The sounds are made from maths too: `python3 tools/sounds.py` (macOS). Only the thunder and the fireworks are real.

## Licence

MIT. The font is [Marcellus](https://fonts.google.com/specimen/Marcellus) (SIL Open Font License). The thunder and firework recordings are Creative Commons (BY-SA), see [credits](assets/sounds/CREDITS.md).
