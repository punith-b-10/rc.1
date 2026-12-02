// Global configuration — tweak these to tune the game.
export const CFG = {
  laps: 3,
  timeLimit: 360, // seconds before "TIME UP"
  aiCount: 5,
  scale: 1.6, // track control-point scale (metres)
  road: { halfWidth: 12, kerb: 1.7, barrier: 15.2, limit: 13.5, samples: 800 },
  // [x, z] control points of the closed circuit (before scaling)
  controlPoints: [
    [0, 0], [120, -10], [220, -60], [280, -150], [260, -250], [170, -300],
    [70, -285], [10, -230], [-50, -190], [-110, -240], [-200, -255],
    [-265, -170], [-245, -60], [-150, 0], [-70, 35],
  ],
  // Gas (nitro) pickups scattered on the road
  pickups: { count: 18, start: 70, gas: 35, respawn: 12, radius: 3.4 },
  // Boost: double-tap ACCEL. Drains the tank at `drain` units/s; needs at least `minGas` to start.
  boost: { drain: 22, minGas: 12, maxGas: 100 },
  // Lighting (physically based units, Three r155+)
  light: { hemi: 3.0, moon: 4.8, exposure: 1.25, headlight: 2800 },
};

export const IS_TOUCH =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || false);
