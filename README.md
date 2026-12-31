# NIGHT CIRCUIT 6.0 — Open-World 3D City

A browser-based open-world 3D driving and exploration game built with **Three.js**, **TypeScript**, **WebGL2**, and **Vite**, featuring locally bundled GLB vehicles, rigged characters, HDRI environments, PBR textures, streamed enterable interiors, traffic/police/pedestrian AI, missions, vehicle modification, and procedural Web Audio.

## Key Features
- **Graphics & Weather**: ACES Filmic tone mapping, HDRI IBL (`night.hdr`, `sunset.hdr`, `day.hdr`), soft PCF shadows, bloom, cinematic color grading/vignette/speed blur, procedural PBR asphalt with localized rain puddles, animated GLSL ocean shader, drifting clouds, rain particles & lightning.
- **Open-World Coastal City**: Downtown skyscrapers, residential neighborhood, central park with fountain & benches, sandy beach & boardwalk, elevated highway bridge, stunt ramp, parking plaza, Pulse Arena, police HQ, hospital, hotel, shopping mall, bistro, auto mod shop & dealership.
- **Vehicles (12 GLB Specs)**: Ferrari-based supercars with steering wheel/interior/AO map, sedan, EV coupe, SUV, pickup, hauler truck, motorcycle, police interceptor, taxi, ambulance & fire engine. Includes suspension pitch/roll, drifting, tire smoke, gear shifting, lights, indicators, sirens, and visual damage.
- **Vehicle Modification Shop & Dealership**: Live 3D rotating preview, virtual currency purchasing, paint finish, rims, spoilers, bumpers, body kits, window tint, neon underglow, suspension height, performance upgrades, and repair.
- **Enterable Streamed Interiors**: Player house (living room, interactive TV, kitchen, bedroom w/ rest & wardrobe, bathroom, furniture style toggle, light toggle), mod shop garage, dealership, police HQ, bistro, 2-floor shopping mall with elevator, and grand hotel.
- **Character & NPC AI**: Rigged Mixamo civilian/athletic characters (`xbot.glb` / `michelle.glb`) with locomotion state machine (idle/walk/run/crouch/jump/swim/sit), clothing/color customization, surface footsteps, fictional non-graphic pulse blaster & Pulse Arena targets. Rigged pedestrians (`cesiumman.glb` + `xbot.glb`), lane-following traffic respecting signals, emergency vehicles, interactive vehicle takeover, and police pursuit patrols.
- **Missions, Economy & Save**: Delivery, checkpoint race, VIP taxi, precision parking, pursuit escape, landmark discovery rewards, fast travel, and persistent saves via `localStorage` + `IndexedDB`.
- **Procedural Audio**: Per-vehicle engine synth, tire screech, rain & thunder, city hum, interior tone, sirens, surface footsteps, horn, UI SFX, and original synthwave bassline.

## Development & Build
```bash
npm install
npm run dev      # local dev server
npm run build    # TypeScript check + Vite production bundle to ./dist
npm run preview  # preview production bundle
```

## Controls
- `WASD` / Arrows — Drive / Move
- `Space` — Handbrake / Drift / Jump
- `Shift` / `Ctrl` — Sprint / Crouch on foot
- `F` — Enter / Exit vehicle (or take nearby NPC vehicle)
- `E` — Interact (doors, interiors, benches, TV, bed, wardrobe, elevators)
- `C` — Cycle camera mode
- `L` / `Z` / `X` / `H` / `V` — Lights, indicators, horn, siren
- `Q` / Right-Click + Left-Click — Pulse blaster aim & fire
- `M` / `G` / `R` / `Esc` — Missions, Garage, Reset vehicle, Menu

See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for full asset licensing and attribution.