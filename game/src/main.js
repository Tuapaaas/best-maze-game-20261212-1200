// Lantern Labyrinth — game entry point and screen state machine.
//
// Screens: title → playing ⇄ paused / map → end → next level (or retry).
// This module owns the campaign (level, banked score, seed), feeds input
// intents into the world simulation, drains world events into sound, and
// drives the render loop. Screenshot modes (?shot=start|play|map|end&seed=N)
// stage a deterministic, attractive moment and freeze the clock.

import { createSoundEngine } from './audio.js';
import { STAGE, VIEW, levelDefinition } from './config.js';
import { attachInput, pointInRect } from './input.js';
import { BUTTONS, drawFrame, stagePointToCell } from './render.js';
import { createRun, queuePathTo, stageExploration, updateRun } from './world.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

/** Parse ?shot= and ?seed= from the URL (screenshot staging + shared seeds). */
function readUrlOptions() {
  const params = new URLSearchParams(window.location.search);
  return {
    shot: params.get('shot'),
    seed: params.get('seed') ?? String(Math.floor(Math.random() * 900000) + 100000),
  };
}

const options = readUrlOptions();
const sound = createSoundEngine();

/** Campaign + screen state. totalScore banks completed levels' scores. */
const game = {
  screen: 'title',
  level: 1,
  totalScore: 0,
  seed: options.seed,
  run: null,
  hover: null,
  frozenClock: null, // screenshot modes pin the animation clock
  get muted() { return sound.muted; },
  get nextLevelName() { return levelDefinition(this.level + 1).name; },
};

/** Start (or restart) a level with a fresh labyrinth. */
function startLevel(levelNumber, { bankScore = false } = {}) {
  if (bankScore && game.run) game.totalScore += game.run.score;
  game.level = levelNumber;
  game.run = createRun(levelNumber, game.seed);
  game.screen = 'playing';
}

/** Which button (if any) is under a stage point on the current screen. */
function buttonAt(x, y) {
  const byScreen = {
    title: ['start'],
    paused: ['resume'],
    end: [game.run.won ? 'nextLevel' : 'retry'],
  };
  for (const name of byScreen[game.screen] ?? []) {
    if (pointInRect(x, y, BUTTONS[name])) return name;
  }
  return null;
}

/** Activate a button / confirm action for the current screen. */
function activate(name) {
  sound.unlock();
  if (name === 'start') {
    sound.uiClick();
    game.totalScore = 0;
    startLevel(1);
  } else if (name === 'resume') {
    sound.uiClick();
    game.screen = 'playing';
  } else if (name === 'nextLevel') {
    sound.uiClick();
    startLevel(game.level + 1, { bankScore: true });
  } else if (name === 'retry') {
    sound.uiClick();
    startLevel(game.level);
  }
}

const input = attachInput(canvas, {
  onAnyGesture() {
    sound.unlock();
  },
  onDirectionPress() {
    // A key press interrupts click-to-move pathfinding.
    if (game.screen === 'playing' && game.run) game.run.player.pathQueue = [];
  },
  onAction(action) {
    if (action === 'mute') {
      sound.toggleMute();
      return;
    }
    if (action === 'confirm') {
      if (game.screen === 'title') activate('start');
      else if (game.screen === 'paused') activate('resume');
      else if (game.screen === 'end') activate(game.run.won ? 'nextLevel' : 'retry');
      return;
    }
    if (action === 'pause') {
      if (game.screen === 'playing') game.screen = 'paused';
      else if (game.screen === 'paused' || game.screen === 'map') game.screen = 'playing';
      return;
    }
    if (action === 'map') {
      if (game.screen === 'playing') game.screen = 'map';
      else if (game.screen === 'map') game.screen = 'playing';
      return;
    }
    if (action === 'restart' && game.screen !== 'title') {
      startLevel(game.level);
    }
  },
  onClick(x, y) {
    const button = buttonAt(x, y);
    if (button) {
      activate(button);
      return;
    }
    if (game.screen === 'map') {
      game.screen = 'playing';
      return;
    }
    if (game.screen !== 'playing') return;
    // Click-to-move: pathfind through the maze to the clicked cell.
    if (x < VIEW.width) {
      const cell = stagePointToCell(game.run, x, y);
      if (cell.col >= 0 && cell.row >= 0 && cell.col < game.run.maze.cols && cell.row < game.run.maze.rows) {
        queuePathTo(game.run, cell.col, cell.row);
      }
    } else {
      // Clicking the panel's minimap opens the big chart.
      game.screen = 'map';
    }
  },
  onHover(x, y) {
    game.hover = buttonAt(x, y);
    canvas.style.cursor = game.hover ? 'pointer' : 'default';
  },
});

/** Turn world events into sound. */
function drainEvents(run) {
  for (const event of run.events.splice(0)) {
    if (event.type === 'footstep') sound.footstep();
    else if (event.type === 'bump') sound.bump();
    else if (event.type === 'firefly') sound.fireflyPickup(event.combo);
    else if (event.type === 'oil') sound.oilPickup();
    else if (event.type === 'wispHit') sound.wispHit();
    else if (event.type === 'lowOil') sound.lowOilWarning();
    else if (event.type === 'win') sound.levelComplete();
    else if (event.type === 'gameOver') sound.gameOver();
  }
}

/** Fit the canvas into the window at the stage's 1280×480 aspect. */
function fitCanvasToWindow() {
  if (options.shot) {
    // Screenshot staging: pin the canvas to exactly the stage size so a
    // 1280x480 capture is full-bleed with no letterbox margins.
    document.body.style.display = 'block';
    canvas.style.width = `${STAGE.width}px`;
    canvas.style.height = `${STAGE.height}px`;
    canvas.style.borderRadius = '0';
    canvas.width = STAGE.width;
    canvas.height = STAGE.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  const cssWidth = Math.floor(STAGE.width * scale);
  const cssHeight = Math.floor(STAGE.height * scale);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(STAGE.width * dpr);
  canvas.height = Math.round(STAGE.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvasToWindow);
fitCanvasToWindow();

/**
 * Stage a deterministic screenshot moment. The animation clock is pinned so
 * repeated captures of the same seed look the same.
 */
function stageScreenshot(shot) {
  game.frozenClock = 4.25;
  if (shot === 'start') {
    game.level = 1;
    game.run = createRun(1, game.seed);
    stageExploration(game.run, 0.16);
    game.run.elapsedSeconds = 0;
    game.run.steps = 0;
    game.run.oilSeconds = game.run.definition.oilSeconds;
    game.run.score = 0;
    game.run.firefliesCollected = 0;
    game.screen = 'title';
  } else if (shot === 'play') {
    game.level = 2;
    game.totalScore = 850;
    game.run = createRun(2, game.seed);
    stageExploration(game.run, 0.52);
    game.screen = 'playing';
  } else if (shot === 'map') {
    game.level = 2;
    game.totalScore = 850;
    game.run = createRun(2, game.seed);
    stageExploration(game.run, 0.62);
    game.screen = 'map';
  } else if (shot === 'end') {
    game.level = 1;
    game.totalScore = 0;
    game.run = createRun(1, game.seed);
    stageExploration(game.run, 0.97);
    // Finish the run properly so stats and bonus are real.
    game.run.player.col = game.run.maze.exit.col;
    game.run.player.row = game.run.maze.exit.row;
    game.run.player.x = game.run.maze.exit.col + 0.5;
    game.run.player.y = game.run.maze.exit.row + 0.5;
    game.run.finished = true;
    game.run.won = true;
    game.run.completionBonus = Math.round(game.run.oilSeconds) * 10 + 240;
    game.run.score += game.run.completionBonus;
    game.screen = 'end';
  }
}

if (options.shot) {
  stageScreenshot(options.shot);
} else {
  game.run = createRun(1, game.seed);
  stageExploration(game.run, 0.16); // a lived-in maze behind the title
  game.run.elapsedSeconds = 0;
  game.run.steps = 0;
  game.run.oilSeconds = game.run.definition.oilSeconds;
  game.run.score = 0;
  game.run.firefliesCollected = 0;
  game.screen = 'title';
}

/** Main loop: fixed-clamp dt, simulate when playing, always render. */
let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  const animTime = game.frozenClock ?? timestamp / 1000;

  if (game.screen === 'playing' && !options.shot) {
    updateRun(game.run, dt, input.heldDirection());
    drainEvents(game.run);
    if (game.run.finished) {
      // Brief beat to enjoy the gate burst, then show the end screen.
      if (!game.finishedAt) game.finishedAt = timestamp;
      if (timestamp - game.finishedAt > 1150) {
        game.finishedAt = null;
        game.screen = 'end';
      }
    }
  } else if (game.run) {
    game.run.events.length = 0;
  }

  drawFrame(ctx, game, animTime);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
