// Lantern Labyrinth world state: a run through one labyrinth — the player,
// collectibles, patrolling wisps, explored-map memory, timer and oil.
// Pure simulation lives here; rendering (render.js) only reads this state,
// and main.js feeds it input intents and clock ticks.

import {
  OIL_FLASK_SECONDS, PLAYER_SPEED, REVEAL_RADIUS, SCORE,
  WISP_OIL_PENALTY, WISP_SPEED, levelDefinition,
} from './config.js';
import { canStep, cellAt, DIRECTION_BY_NAME, findPath, generateMaze, openNeighbours, walkingDistances } from './maze.js';
import { createRandom } from './random.js';

/**
 * Build a fresh run for a level. The seed mixes the player's base seed with
 * the level number, so each level is its own labyrinth but a shared seed
 * reproduces the whole campaign.
 */
export function createRun(levelNumber, baseSeed) {
  const definition = levelDefinition(levelNumber);
  const random = createRandom(`${baseSeed}:level:${levelNumber}`);
  const maze = generateMaze(definition.cols, definition.rows, random);
  const distances = walkingDistances(maze.cells, maze.cols, maze.rows, maze.start);

  const run = {
    levelNumber,
    definition,
    maze,
    random,
    // Player position in cell units (cell centres are at col+0.5, row+0.5).
    player: {
      col: maze.start.col,
      row: maze.start.row,
      x: maze.start.col + 0.5,
      y: maze.start.row + 0.5,
      facing: 'east',
      moving: false,
      moveTarget: null, // { col, row } cell being glided into
      pathQueue: [], // direction names queued by click-to-move
      invulnerableUntil: 0,
      stunUntil: 0,
    },
    explored: new Set(),
    // Golden breadcrumb trail: every cell the player has walked, in order,
    // so backtracking (and the run's story) reads at a glance.
    trail: [{ col: maze.start.col, row: maze.start.row }],
    fireflies: [],
    oilFlasks: [],
    wisps: [],
    particles: [],
    floatingTexts: [],
    elapsedSeconds: 0,
    oilSeconds: definition.oilSeconds,
    steps: 0,
    score: 0,
    firefliesCollected: 0,
    fireflyCombo: 0,
    lastFireflyAt: -10,
    lowOilWarned: false,
    finished: false,
    won: false,
    events: [], // sound / feedback events main.js drains each frame
  };

  placeCollectibles(run, distances);
  placeWisps(run, distances);
  revealAround(run, run.player.col, run.player.row);
  return run;
}

/** Scatter fireflies and oil flasks on reachable cells away from the start. */
function placeCollectibles(run, distances) {
  const { maze, definition, random } = run;
  const candidates = maze.cells
    .filter((cell) => {
      const d = distances[cell.row * maze.cols + cell.col];
      const isStart = cell.col === maze.start.col && cell.row === maze.start.row;
      const isExit = cell.col === maze.exit.col && cell.row === maze.exit.row;
      return d >= 4 && !isStart && !isExit;
    })
    .map((cell) => ({ col: cell.col, row: cell.row, distance: distances[cell.row * maze.cols + cell.col] }));

  const shuffled = random.shuffle(candidates);
  const taken = new Set();
  const takeSpread = (count, minGap) => {
    const chosen = [];
    for (const candidate of shuffled) {
      if (chosen.length >= count) break;
      const key = `${candidate.col},${candidate.row}`;
      if (taken.has(key)) continue;
      if (chosen.some((other) => Math.abs(other.col - candidate.col) + Math.abs(other.row - candidate.row) < minGap)) continue;
      chosen.push(candidate);
      taken.add(key);
    }
    return chosen;
  };

  run.fireflies = takeSpread(definition.fireflies, 3).map((spot, index) => ({
    ...spot, id: index, collected: false, phase: random.range(0, Math.PI * 2),
  }));
  run.oilFlasks = takeSpread(definition.oilFlasks, 6).map((spot, index) => ({
    ...spot, id: index, collected: false, phase: random.range(0, Math.PI * 2),
  }));
}

/** Place wisps deep in the maze; each patrols between far-apart waypoints. */
function placeWisps(run, distances) {
  const { maze, definition, random } = run;
  const deep = maze.cells
    .filter((cell) => distances[cell.row * maze.cols + cell.col] >= maze.solutionLength * 0.45)
    .map((cell) => ({ col: cell.col, row: cell.row }));
  const shuffled = random.shuffle(deep);
  run.wisps = [];
  for (let i = 0; i < definition.wisps && i < shuffled.length; i++) {
    const home = shuffled[i * 3] ?? shuffled[i];
    run.wisps.push({
      col: home.col,
      row: home.row,
      x: home.col + 0.5,
      y: home.row + 0.5,
      home,
      pathQueue: [],
      moveTarget: null,
      phase: random.range(0, Math.PI * 2),
      pauseUntil: 0,
    });
  }
}

/** Mark every cell within the lantern's reveal radius as explored (the map). */
export function revealAround(run, centreCol, centreRow) {
  const radius = Math.ceil(REVEAL_RADIUS);
  for (let row = centreRow - radius; row <= centreRow + radius; row++) {
    for (let col = centreCol - radius; col <= centreCol + radius; col++) {
      if (!cellAt(run.maze, col, row)) continue;
      const dx = col - centreCol;
      const dy = row - centreRow;
      if (dx * dx + dy * dy <= REVEAL_RADIUS * REVEAL_RADIUS) {
        run.explored.add(row * run.maze.cols + col);
      }
    }
  }
}

/** Is this cell on the player's explored map yet? */
export function isExplored(run, col, row) {
  return run.explored.has(row * run.maze.cols + col);
}

/** Fraction of the labyrinth explored, 0..1 — shown on the HUD and end screen. */
export function exploredFraction(run) {
  return run.explored.size / (run.maze.cols * run.maze.rows);
}

/**
 * Queue a click-to-move: pathfind from the player's current (or incoming)
 * cell to the clicked cell and store the direction list to follow.
 */
export function queuePathTo(run, targetCol, targetRow) {
  const from = run.player.moveTarget ?? { col: run.player.col, row: run.player.row };
  const path = findPath(run.maze, from, { col: targetCol, row: targetRow });
  if (path) run.player.pathQueue = path;
  return Boolean(path);
}

/** Try to start gliding into the neighbouring cell in a direction. */
function tryStep(run, directionName) {
  const player = run.player;
  player.facing = directionName;
  if (!canStep(run.maze, player.col, player.row, directionName)) {
    run.events.push({ type: 'bump' });
    return false;
  }
  const dir = DIRECTION_BY_NAME[directionName];
  player.moveTarget = { col: player.col + dir.dx, row: player.row + dir.dy };
  player.moving = true;
  return true;
}

/** Spawn a burst of spark particles at a world position. */
export function spawnParticles(run, x, y, { count = 14, colour = '#ffd98a', speed = 1.6, life = 0.7, size = 2.4 } = {}) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.35 + Math.random() * 0.85);
    run.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.55,
      bornAt: run.elapsedSeconds,
      life: life * (0.6 + Math.random() * 0.7),
      colour,
      size: size * (0.6 + Math.random() * 0.9),
    });
  }
}

/** A rising "+100" style label at a world position. */
function spawnFloatingText(run, x, y, text, colour) {
  run.floatingTexts.push({ x, y, text, colour, bornAt: run.elapsedSeconds, life: 1.15 });
}

/** Collect whatever the player is standing on: fireflies, oil, the exit. */
function collectAtPlayerCell(run) {
  const { player } = run;
  for (const firefly of run.fireflies) {
    if (firefly.collected || firefly.col !== player.col || firefly.row !== player.row) continue;
    firefly.collected = true;
    run.fireflyCombo = run.elapsedSeconds - run.lastFireflyAt < 6 ? run.fireflyCombo + 1 : 0;
    run.lastFireflyAt = run.elapsedSeconds;
    run.firefliesCollected += 1;
    run.score += SCORE.firefly;
    spawnParticles(run, player.x, player.y, { colour: '#ffe9a3', count: 16 });
    spawnFloatingText(run, player.x, player.y - 0.4, `+${SCORE.firefly}`, '#ffe9a3');
    run.events.push({ type: 'firefly', combo: run.fireflyCombo });
  }
  for (const flask of run.oilFlasks) {
    if (flask.collected || flask.col !== player.col || flask.row !== player.row) continue;
    flask.collected = true;
    run.oilSeconds += OIL_FLASK_SECONDS;
    run.score += SCORE.oilFlask;
    spawnParticles(run, player.x, player.y, { colour: '#ffb84d', count: 18, speed: 1.3 });
    spawnFloatingText(run, player.x, player.y - 0.4, `+${OIL_FLASK_SECONDS}s oil`, '#ffb84d');
    run.events.push({ type: 'oil' });
  }
  if (player.col === run.maze.exit.col && player.row === run.maze.exit.row && !run.finished) {
    run.finished = true;
    run.won = true;
    const oilBonus = Math.round(run.oilSeconds) * SCORE.oilSecondBonus;
    const parSteps = run.maze.solutionLength;
    const stepBonus = Math.max(0, parSteps * 2 - run.steps) * SCORE.stepParBonus;
    run.completionBonus = oilBonus + stepBonus;
    run.score += run.completionBonus;
    spawnParticles(run, player.x, player.y, { colour: '#5ff2c0', count: 42, speed: 2.6, life: 1.2, size: 3 });
    spawnParticles(run, player.x, player.y, { colour: '#ffd98a', count: 30, speed: 1.9, life: 1.0 });
    run.events.push({ type: 'win' });
  }
}

/** Glide an actor (player or wisp) toward its move target; true on arrival. */
function glideActor(actor, speed, dt) {
  if (!actor.moveTarget) return false;
  const targetX = actor.moveTarget.col + 0.5;
  const targetY = actor.moveTarget.row + 0.5;
  const dx = targetX - actor.x;
  const dy = targetY - actor.y;
  const distance = Math.hypot(dx, dy);
  const step = speed * dt;
  if (distance <= step) {
    actor.x = targetX;
    actor.y = targetY;
    actor.col = actor.moveTarget.col;
    actor.row = actor.moveTarget.row;
    actor.moveTarget = null;
    return true;
  }
  actor.x += (dx / distance) * step;
  actor.y += (dy / distance) * step;
  return false;
}

/** Wisp AI: drift along shortest paths to random deep cells, pausing between. */
function updateWisp(run, wisp, dt) {
  if (wisp.moveTarget) {
    glideActor(wisp, WISP_SPEED, dt);
    return;
  }
  if (run.elapsedSeconds < wisp.pauseUntil) return;
  if (wisp.pathQueue.length === 0) {
    const neighbours = openNeighbours(run.maze, wisp.col, wisp.row);
    if (neighbours.length === 0) return;
    // Prefer wandering toward the player sometimes — wisps are curious.
    let destination;
    if (Math.random() < 0.45) {
      destination = { col: run.player.col, row: run.player.row };
    } else {
      destination = {
        col: Math.floor(Math.random() * run.maze.cols),
        row: Math.floor(Math.random() * run.maze.rows),
      };
    }
    const path = findPath(run.maze, { col: wisp.col, row: wisp.row }, destination);
    if (!path || path.length === 0) {
      wisp.pauseUntil = run.elapsedSeconds + 0.6;
      return;
    }
    wisp.pathQueue = path.slice(0, 14);
  }
  const directionName = wisp.pathQueue.shift();
  const dir = DIRECTION_BY_NAME[directionName];
  if (dir && canStep(run.maze, wisp.col, wisp.row, directionName)) {
    wisp.moveTarget = { col: wisp.col + dir.dx, row: wisp.row + dir.dy };
  } else {
    wisp.pathQueue = [];
  }
}

/** A wisp touched the player: burn oil, stun briefly, grant invulnerability. */
function wispTouch(run, wisp) {
  run.oilSeconds = Math.max(0, run.oilSeconds - WISP_OIL_PENALTY);
  run.player.invulnerableUntil = run.elapsedSeconds + 2.2;
  run.player.stunUntil = run.elapsedSeconds + 0.45;
  run.player.pathQueue = [];
  spawnParticles(run, run.player.x, run.player.y, { colour: '#b79cff', count: 22, speed: 2.0 });
  spawnFloatingText(run, run.player.x, run.player.y - 0.45, `-${WISP_OIL_PENALTY}s oil`, '#c9b3ff');
  run.events.push({ type: 'wispHit' });
  wisp.pathQueue = [];
  wisp.pauseUntil = run.elapsedSeconds + 1.4;
}

/**
 * Advance the simulation by dt seconds. `heldDirection` is the currently
 * held keyboard direction (or null); click-to-move queues take precedence
 * until exhausted or interrupted by a key press (handled in main.js).
 */
export function updateRun(run, dt, heldDirection) {
  if (run.finished) {
    updateParticles(run, dt);
    return;
  }
  run.elapsedSeconds += dt;
  run.oilSeconds -= dt;
  if (run.oilSeconds <= 15 && !run.lowOilWarned) {
    run.lowOilWarned = true;
    run.events.push({ type: 'lowOil' });
  }
  if (run.oilSeconds <= 0) {
    run.oilSeconds = 0;
    run.finished = true;
    run.won = false;
    run.events.push({ type: 'gameOver' });
    return;
  }

  const player = run.player;
  const stunned = run.elapsedSeconds < player.stunUntil;
  if (!player.moveTarget && !stunned) {
    if (player.pathQueue.length > 0) {
      tryStep(run, player.pathQueue.shift());
    } else if (heldDirection) {
      tryStep(run, heldDirection);
    }
  }
  if (player.moveTarget) {
    const arrived = glideActor(player, PLAYER_SPEED, dt);
    if (arrived) {
      player.moving = false;
      run.steps += 1;
      run.trail.push({ col: player.col, row: player.row });
      revealAround(run, player.col, player.row);
      run.events.push({ type: 'footstep' });
      collectAtPlayerCell(run);
    }
  } else {
    player.moving = false;
  }

  for (const wisp of run.wisps) {
    updateWisp(run, wisp, dt);
    const distance = Math.hypot(wisp.x - player.x, wisp.y - player.y);
    if (distance < 0.55 && run.elapsedSeconds >= player.invulnerableUntil && !run.finished) {
      wispTouch(run, wisp);
    }
  }

  updateParticles(run, dt);
}

/** Age out particles and floating texts. */
function updateParticles(run, dt) {
  run.particles = run.particles.filter((p) => run.elapsedSeconds - p.bornAt < p.life);
  for (const particle of run.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy -= 0.7 * dt; // sparks float upward like embers
    particle.vx *= 0.96;
  }
  run.floatingTexts = run.floatingTexts.filter((t) => run.elapsedSeconds - t.bornAt < t.life);
}

/**
 * Screenshot staging: walk the player along the solution path for a
 * fraction of its length, exploring and collecting as if played, and set
 * plausible timer/oil/step counters. Deterministic for a given seed.
 */
export function stageExploration(run, fraction) {
  const path = findPath(run.maze, run.maze.start, run.maze.exit) ?? [];
  const walkCount = Math.floor(path.length * fraction);
  let col = run.maze.start.col;
  let row = run.maze.start.row;
  for (let i = 0; i < walkCount; i++) {
    const dir = DIRECTION_BY_NAME[path[i]];
    col += dir.dx;
    row += dir.dy;
    run.trail.push({ col, row });
    revealAround(run, col, row);
    // A couple of believable detours so the explored map is not a thin line.
    if (i % 5 === 3) {
      for (const neighbour of openNeighbours(run.maze, col, row)) {
        revealAround(run, neighbour.col, neighbour.row);
      }
    }
  }
  run.player.col = col;
  run.player.row = row;
  run.player.x = col + 0.5;
  run.player.y = row + 0.5;
  run.player.facing = path[walkCount] ?? 'east';
  run.steps = walkCount + Math.floor(walkCount * 0.3);
  run.elapsedSeconds = Math.min(run.definition.oilSeconds * 0.58, walkCount * 0.72 + 5);
  run.oilSeconds = Math.max(24, run.definition.oilSeconds - run.elapsedSeconds * 0.62);

  // Collect fireflies/flasks the staged walk would have passed.
  for (const firefly of run.fireflies) {
    const nearPlayer = Math.hypot(firefly.col - col, firefly.row - row) < 3.4;
    if (!nearPlayer && isExplored(run, firefly.col, firefly.row) && Math.random() < 0.72) {
      firefly.collected = true;
      run.firefliesCollected += 1;
      run.score += SCORE.firefly;
    }
  }
  for (const flask of run.oilFlasks) {
    const nearPlayer = Math.hypot(flask.col - col, flask.row - row) < 3.4;
    if (!nearPlayer && isExplored(run, flask.col, flask.row) && Math.random() < 0.45) {
      flask.collected = true;
      run.score += SCORE.oilFlask;
    }
  }
  return run;
}
