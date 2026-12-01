# Pasture Manager

A 3D goat grazing sim in the browser. Manage a herd of West African
Dwarf goats on a low-poly pasture: rotate them between four paddocks
so the grass regrows, mix feed supplements from a real phytogenic
blend (orange peel, oregano, scent leaf), watch rumen health and
methane, sell goats at market, and survive the dry season.

Win by reaching the season profit target. Lose if the herd's health
collapses or the money runs out.

## Play it

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173).
Drag to look around, scroll to zoom.

## Controls

- **WASD / arrow keys** — walk the herder (movement is relative
  to the camera, so W always walks away from you).
- **Space** — call the herd. Goats within 25 m come to you.
- **E** — open or close the nearest gate. Goats only cross between
  paddocks through an open gate, so open one, call the herd, and
  lead them through.

To make a production build:

```bash
npm run build
npm run preview
```

## How it is built

- [Three.js](https://threejs.org/) for the 3D scene, [Vite](https://vite.dev/) for the dev server and build.
- Plain JavaScript, one module per game system under `src/`.

```
src/
  main.js      — renderer, camera, lights, animation loop
  sky.js       — sun, hemisphere light, drifting clouds
  terrain.js   — low-poly pasture, ground-height function
  paddocks.js  — four fenced paddocks with gates and signs
  goats.js     — the herd: low-poly goats, wander/graze/follow AI
  herder.js    — the player: movement, herd call, gate controls
```

## Status

Day 2 of 5: goats and herder controls are in. Grass, feed and
health, market, seasons and polish follow, one system at a time.
