# Lantern Labyrinth

![make.fun competition](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/Tuapaaas/best-maze-game-20261212-1200/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/Tuapaaas/best-maze-game-20261212-1200/reward.svg)

An entry for the make.fun [best maze game](https://make.fun/competitions/best-maze-game-20261212-1200) competition.

Carry a lantern through a hedge-stone labyrinth at dusk. Every level grows a
brand-new procedurally generated maze; somewhere across it stands a glowing
emerald exit gate, its beacon of light rising over the hedges. Reach the gate
before your lantern oil runs out. Gather fireflies for score, pick up oil
flasks to keep the flame alive, and give the patrolling wisps a wide berth —
their touch burns precious oil. The map in the side panel fills in as you
explore, so the labyrinth you have charted is the labyrinth you can trust.

## How to play

- **Move** with `WASD` or the arrow keys — or **click** any cell and your
  lantern-bearer pathfinds through the maze to it.
- **Tab** (or click the minimap) opens the full chart; **P**/**Esc** pauses,
  **R** restarts the level, **M** mutes.
- Your run is **timed and counted**: the panel tracks elapsed time, steps,
  score, fireflies gathered, oil remaining and how much of the map you have
  charted. A compass hints at the gate's direction and distance.
- Finish a level to bank your score plus a completion bonus for oil left and
  an efficient route, earn up to three stars, and step into a bigger, darker
  labyrinth with more wisps. Five named levels, then the Midnight Deep keeps
  growing.
- Share a maze with `?seed=12345` — the same seed always grows the same
  campaign.

## Features

- Procedural mazes (recursive backtracker with braided loops) from a seeded
  RNG; the exit is always the farthest cell from the entrance.
- Dusk-haze exploration: the whole labyrinth stays readable while
  unexplored ground sits cooler and dimmer; the minimap permanently charts
  everywhere you have been, the exit gate is always marked ◆, and a golden
  breadcrumb trail records your exact route for painless backtracking.
  Glowing fireflies, oil flasks and wisps shine through the haze, so every
  detour is a deliberate choice.
- Smooth gliding movement with facing, scarf and a swinging lantern;
  click-to-move uses real BFS pathfinding through the maze.
- Collectibles and hazards: fireflies (+100, with combo pitch), oil flasks
  (+14s), wisps that hunt and patrol (−7s oil on touch).
- Fully procedural art on canvas — mossy hedge-stone walls, the exit gate
  with banners and rising motes, ambient fireflies, moon and stars — and a
  fully synthesised WebAudio soundscape (night pad, footsteps, chimes, win
  jingle). No image or audio assets, no network requests, no build step.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. The hand-in
program (`node main.ts`, with `MAKEFUN_OUTPUT_DIR` set locally) copies
`game/` and `screenshots/` to the output directory and writes `dossier.json`
for the competition judge.

## Layout

- `game/index.html` + `game/src/*.js` — the game (config, random, maze,
  world, render, hud, input, audio, main modules).
- `screenshots/` — captures of mid-run play (cover), the full chart, the
  title and the level-complete screen at 1280×800
  (`?shot=play|map|start|end&seed=7` reproduces them).
- `main.ts` — competition hand-in; `vendor/makefun-game.ts` — the vendored
  make.fun dossier library; `serve.ts` — local playtest server.

MIT licensed — see [LICENSE](LICENSE).
