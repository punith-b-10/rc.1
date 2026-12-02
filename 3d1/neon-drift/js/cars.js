// Garage roster. Original low-poly designs that follow the colourways and body styles of the reference
// photos (white/blue drift coupe, white/blue/red GT racer, lime hypercar, orange 90s coupe, yellow modern coupe,
// navy widebody). No brand badges, logos or real model names are used.
// stats = [top speed, acceleration, grip, drift-ability], each 1-5 (display only).
export const CARS = [
  {
    id: 'kaze', name: 'KAZE 34', tag: 'DRIFT COUPE',
    desc: 'White 90s coupe with blue brush-stroke graphics, blue wheels and a big blue wing. Slides on a whisper.',
    body: 'coupe', wing: 'blade', livery: 'tribal',
    color: 0xf2f5ff, accent: 0x2f6bff, stripe: [0x1c3bff, 0x4a78ff, 0x0a1a7a], wingColor: 0x1c3bff, roof: null,
    rim: { color: 0x2434ff, spokes: 10 },
    stats: [4, 4, 3, 5],
    phys: { maxSpeed: 66, accel: 17, gripBase: 9, gripDrift: 2.2, yawResponse: 7.5 },
  },
  {
    id: 'volt', name: 'VOLT GT', tag: 'GT RACER',
    desc: 'Track-bred GT in white with blue and red race stripes and a black wing. Fast and planted, a bit stubborn to slide.',
    body: 'gt', wing: 'gt', livery: 'tristripe',
    color: 0xf4f6fa, accent: 0x2f8bff, stripe: [0x4aa8ff, 0x1c3bb0, 0xe0213a], wingColor: 0x0c0c10, roof: null,
    rim: { color: 0x0c0c10, spokes: 10 },
    stats: [5, 4, 5, 2],
    phys: { maxSpeed: 71, accel: 18.5, gripBase: 11, gripDrift: 3.3, yawResponse: 6.5 },
  },
  {
    id: 'venom', name: 'VENOM X', tag: 'HYPERCAR',
    desc: 'Lime wedge hypercar with carbon accents. Savage acceleration, twitchy at the limit.',
    body: 'wedge', wing: 'wedge', livery: 'solid',
    color: 0x8be02f, accent: 0xb7ff3a, stripe: [0x0d0d10, 0x0d0d10, 0x0d0d10], wingColor: 0x0d0d10, roof: 0x0d0d10,
    rim: { color: 0x555861, spokes: 10 },
    stats: [5, 5, 3, 3],
    phys: { maxSpeed: 76, accel: 21, gripBase: 10, gripDrift: 2.8, steerLock: 0.46, yawResponse: 7 },
  },
  {
    id: 'inferno', name: 'INFERNO 94', tag: 'MUSCLE COUPE',
    desc: 'Orange 90s coupe with chrome wheels, a tall black wing and lime flame graphics. Loves to hang the tail out.',
    body: 'sport', wing: 'tall', livery: 'flame',
    color: 0xff6a00, accent: 0x9cff2a, stripe: [0x9cff2a, 0x0b0b0e, 0x0b0b0e], wingColor: 0x0b0b0e, roof: null,
    rim: { color: 0xdfe3ea, spokes: 5 },
    stats: [3, 3, 2, 5],
    phys: { maxSpeed: 64, accel: 16, gripBase: 8.5, gripDrift: 2.0, driftYawBoost: 1.5, yawResponse: 7.5 },
  },
  {
    id: 'canary', name: 'CANARY M', tag: 'MODERN COUPE',
    desc: 'Bright yellow modern coupe with a black roof and black wheels. The all-rounder.',
    body: 'modern', wing: 'lip', livery: 'clean',
    color: 0xffd21a, accent: 0xffe14d, stripe: [0x101014, 0x101014, 0x101014], wingColor: 0x0b0b0e, roof: 0x0b0b0e,
    rim: { color: 0x101015, spokes: 10 },
    stats: [4, 4, 4, 3],
    phys: { maxSpeed: 68, accel: 18, gripBase: 9.5, gripDrift: 2.5 },
  },
  {
    id: 'night', name: 'NIGHT WIDE', tag: 'RETRO WIDEBODY',
    desc: 'Navy retro widebody with a ducktail wing and a bold yellow door panel. Nimble and playful.',
    body: 'retro', wing: 'whale', livery: 'block',
    color: 0x14257a, accent: 0xffc21a, stripe: [0xffc21a, 0xe0213a, 0xffffff], wingColor: 0x1a2f9a, roof: 0xf4f4f6,
    rim: { color: 0x2b2d35, spokes: 5 },
    stats: [3, 3, 4, 4],
    phys: { maxSpeed: 63, accel: 15.5, gripBase: 9, gripDrift: 2.1, steerRate: 8, yawResponse: 8 },
  },
];

export const AI_NAMES = ['KAI', 'RYO', 'NOVA', 'VEGA', 'ZED'];
