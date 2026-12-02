# NEON DRIFT

A browser-based 3D drift racing game inspired by *Forza Horizon* and *CarX Drift Racing*.
Built with **Three.js**, vanilla JavaScript (ES modules), HTML5 and CSS3. No backend, no build step, no paid APIs, and no external art or audio files: the car, track, city, textures, engine sound and music are all generated in code.

## Features

- Arcade-sim drift physics: power-oversteer, handbrake flicks, trail-braking and weight transfer
- 3-lap night circuit with kerbs, barriers, neon rails, chevron boards, street lights and a start gantry
- Drift scoring with combo multipliers (×1 to ×8), banked when you straighten out and lost on a crash
- **Garage with 6 cars** styled after the reference photos (white/blue drift coupe, white/blue/red GT racer, lime hypercar, orange 90s coupe, yellow modern coupe, navy widebody). Each has its own livery, wing, wheels and handling. The choice is saved.
- **Gas (nitro) pickups** glow on the road (and on the minimap). Drive over them to fill the tank, then **double-tap accelerate** (or tap the bottle button / press `N`) to boost until the gas runs out. Brake cancels it. Rivals collect gas too.
- **Overtake notifications** ("OVERTAKE! YOU ARE P2 · PASSED KAI") and a flashing position readout
- 5 AI opponents (the other garage cars) with corner-speed planning, overtaking and rubber-banding
- Tire smoke, skid marks, sparks, head/tail lights, underglow and bloom
- 5 cameras: Chase, Far chase, Hood, Bumper, Cinematic
- Mobile-racer style HUD: round rotating minimap, time-left / position / lap / score chips, race-time box, curved speed bar with gear, nitro ring button
- Procedural engine, tire squeal and wind sounds, plus a synthwave music loop (Web Audio)
- Loading screen, instructions, pause, restart and results/game-over screens (finish or time-up), with a saved best score
- Desktop keyboard and multi-touch mobile controls (arrow buttons, brake and tall accelerator pedals, drift button, nitro button); compact layout that keeps the road visible on phones, with a portrait camera mode
- Audio is suspended automatically whenever the page is hidden, locked or backgrounded, and resumes when you return; a speaker button mutes everything
- Adaptive performance: High/Medium/Low presets plus dynamic resolution scaling to hold frame rate

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Accelerate (double-tap = boost) | `W` / `↑` | ACCEL pedal (double-tap) |
| Boost now | `N` | Bottle button |
| Brake / reverse | `S` / `↓` | Small pedal |
| Steer | `A` `D` / `←` `→` | ◀ ▶ |
| Handbrake (start a drift) | `Space` / `Shift` | DRIFT |
| Camera | `C` or `1`–`5` | Camera chip (top right) |
| Reset onto track | `T` | n/a (auto-recovery when stuck) |
| Pause | `P` / `Esc` | ❚❚ button |
| Restart race | `R` | Pause → Restart |
| Music on/off | `M` | Menu / Pause |

**Drift tips:** turn in, then floor the throttle mid-corner to kick the rear out, or tap the handbrake at speed. More speed and more sideways angle score more. Roughly every 1.6 s of continuous drift raises the multiplier.

## Run locally

ES modules need an HTTP server (opening `index.html` via `file://` will not work):

```bash
cd neon-drift
python3 -m http.server 8000      # or: npx serve .
# open http://localhost:8000
```

## Deploy to GitHub Pages

The project is fully static and uses only relative paths. Three.js is vendored in `vendor/`, so it has no CDN dependency (only the optional Google Fonts link, which falls back to system fonts).

1. Create a GitHub repository and push this folder's contents to the repo root:
   ```bash
   cd neon-drift
   git init && git add . && git commit -m "Neon Drift"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
2. In the repo go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**.
4. After a minute the game is live at `https://<you>.github.io/<repo>/`.

Any other static host (Netlify, Cloudflare Pages, S3, etc.) works the same way: upload the folder as-is. The `.nojekyll` file stops GitHub from processing the files.

## Project structure

```
index.html          Page shell: HUD, menus, touch controls, import map
css/style.css       Neon HUD/menu styling, responsive and touch layouts
js/main.js          Boot, menus, settings, input wiring
js/game.js          Game class: scene, loop, race state, collisions, drift scoring, quality
js/config.js        Tunables: laps, time limit, AI count, track points, colours, lighting
js/physics.js       CarPhysics (pure JS, no Three.js dependency)
js/trackData.js     Centreline sampling, nearest-point queries, curvature
js/trackMesh.js     Road, kerbs, barriers, gantry, chevrons, street lights
js/scenery.js       Sky, stars, ground, skyline, trees
js/cars.js          Garage roster: colours, liveries, stats, handling per car
js/carModel.js      Procedural car builder (6 body styles, wings, decals, wheels)
js/pickups.js       Gas pickups on the track
js/effects.js       GPU particle pool and ring-buffer skid marks
js/camera.js        Five-mode cinematic camera rig
js/ai.js            Opponent cars
js/hud.js           DOM HUD, canvas speedometer and minimap
js/audio.js         Web Audio engine, SFX and music
js/input.js         Keyboard and multi-touch input
js/textures.js      Procedural canvas textures
vendor/three/       Three.js r160 (MIT) and the post-processing addons used
```

## Customising

- **Difficulty / length:** `js/config.js` (`laps`, `timeLimit`, `aiCount`); AI pace is set in `Game.init` (`skill`, `vmax`).
- **Track layout:** edit `controlPoints` in `js/config.js`. It is a closed spline, so keep corners wider than about 35 m radius and the track away from itself.
- **Car handling:** `DEFAULT_CAR` in `js/physics.js` (grip, drift grip, yaw response, power).
- **Cars:** add or edit entries in `js/cars.js` (colours, livery, `phys` overrides of `DEFAULT_CAR`).
- **Gas / boost:** `pickups` and `boost` in `js/config.js` (pickup count, gas per pickup, drain rate, minimum gas to start); boost strength is `boostAdd` / `boostAccel` in `js/physics.js`.
- **Colours:** neon accents and chip styling in `css/style.css` (`--cyan`, `--pink`, `--chip`).

## Performance notes

- Instanced meshes for buildings, trees, lights and chevrons; shared geometries and materials
- A single shadow-casting light with a shadow frustum that follows the car
- Particles run as one pooled `Points` draw call each; skid marks are one ring-buffer mesh
- Pixel ratio is capped (2 / 1.5 / 1 by preset) and scaled down automatically if the frame rate drops
- Low preset disables bloom and shrinks shadows and smoke. The game picks a preset on first run, and it can be changed in the menu.

## Browser support

Current Chrome, Edge, Firefox and Safari (desktop, Android, iOS) with WebGL. Audio starts after the first click or tap, as browsers require.

## License

Game code: MIT. Three.js is MIT-licensed (`vendor/three/LICENSE`).
