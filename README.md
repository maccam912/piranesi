# PIRANESI — The House

A procedural BabylonJS tech demo inspired by Susanna Clarke's *Piranesi*: an
infinite-feeling marble House generated fresh from a seed, with the Tides
washing through its Drowned Halls, statues lining the middle halls, birds
wheeling through the tall halls, and clouds drifting through the highest ones.

**Play it:** push to `main` and GitHub Actions deploys it to GitHub Pages.

## The Halls

| Level | Theme |
| --- | --- |
| 0 | **The Drowned Halls** — a Gerstner-wave ocean shader rides a real tide cycle (~2 min); the marble darkens at the waterline; surf and drips swell with the tide |
| 1 | **The Halls of Statues** — dense ranks of marble figures on pedestals, brazier firelight, colonnades |
| 2 | **The Halls of Birds** — 15 m ceilings, clerestory windows, flocks banking through the rooms |
| 3 | **The Halls of Clouds** — 18 m ceilings, indoor clouds, oculi with volumetric god rays |

## Controls

WASD + mouse · Shift sprint · Space jump · **F** spirit flight (noclip) ·
**R** generate another House · the seed lives in the URL hash, so links are shareable.

## Why the stairs never run into walls

Staircases are planned **before** rooms exist. Each stair reserves a straight
4-cell strip — foot, two run cells, landing — on *both* its lower and upper
level. The upper level's floor is punched open above the run, the landing is
guaranteed solid floor, and after wall generation the exact edges a climbing
body crosses are force-opened (a grand arch at the foot). Balustrades are added
around the open shafts only where they provably don't disconnect the House
(checked with a BFS per rail).

All of that is pure, engine-free TypeScript (`src/gen/`), so the test suite
walks a simulated player up **every staircase of eight different seeds** and
asserts they arrive on the landing — plus full-house reachability, stair
geometry, and determinism checks. `npm test`.

## Tech

- **BabylonJS 7** — PBR with custom GLSL injected for procedural veined marble
  (no textures; veins are 3D noise over world position), custom Gerstner ocean
  shader, cascaded sun shadows, SSAO2, volumetric light scattering god rays,
  glow layer, altitude-graded fog, ACES tonemapping, bloom/grain/vignette.
- The whole House renders as a handful of **thin-instanced** master meshes.
- Movement/collision is the same pure grid walker the tests use; the camera
  just follows it.
- Audio: Web Audio — ambient loop, synthesized tide surf (filtered noise),
  echoing drips, footsteps that become wading splashes in the water.

## Development

```bash
npm install
npm run dev      # vite dev server
npm test         # worldgen + walker test suite
npm run build    # typecheck + production build to dist/
node scripts/smoke.mjs   # headless-Chrome screenshot tour (needs local Chrome)
```

## Credits

3D models (Graveyard Kit) and audio (Music Loops "Infinite Descent", RPG Audio
footsteps, Foley water) by **[Kenney](https://kenney.nl)** — CC0.
Built with [BabylonJS](https://babylonjs.com).

> “The Beauty of the House is immeasurable; its Kindness infinite.”
