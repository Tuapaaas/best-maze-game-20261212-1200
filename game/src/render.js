// Lantern Labyrinth renderer: draws the dusk labyrinth on canvas — hedge-
// stone walls with moss and bevelled tops, a lantern-lit explorer, the
// glowing exit gate, fireflies, oil flasks, patrolling wisps, particles —
// plus the title, pause, map and end screens. The side panel lives in
// hud.js. Everything is procedural; the game loads no image assets.

import { FONTS, PALETTE, STAGE, TILE, VIEW, formatClock } from './config.js';
import { drawMinimap, drawPanel, roundedRect } from './hud.js';
import { cellHash } from './random.js';
import { exploredFraction, isExplored } from './world.js';

/** Clickable button rectangles, shared with main.js hit-testing. */
export const BUTTONS = {
  start: { x: 308, y: 520, width: 280, height: 58 },
  nextLevel: { x: 308, y: 556, width: 280, height: 56 },
  retry: { x: 308, y: 556, width: 280, height: 56 },
  resume: { x: 308, y: 428, width: 280, height: 56 },
};

/** Camera: centres the player in the maze viewport, clamped to the maze. */
export function cameraFor(run) {
  const mazePixelWidth = run.maze.cols * TILE;
  const mazePixelHeight = run.maze.rows * TILE;
  const clampAxis = (playerCells, viewSize, mazePixels) => {
    const centred = playerCells * TILE - viewSize / 2;
    if (mazePixels <= viewSize) return (mazePixels - viewSize) / 2;
    return Math.max(-TILE * 0.6, Math.min(mazePixels - viewSize + TILE * 0.6, centred));
  };
  return {
    x: clampAxis(run.player.x, VIEW.width, mazePixelWidth),
    y: clampAxis(run.player.y, VIEW.height, mazePixelHeight),
  };
}

/** Convert a stage point to a maze cell using the current camera. */
export function stagePointToCell(run, stageX, stageY) {
  const camera = cameraFor(run);
  return {
    col: Math.floor((stageX - VIEW.x + camera.x) / TILE),
    row: Math.floor((stageY - VIEW.y + camera.y) / TILE),
  };
}

/** Night-garden backdrop behind the maze: gradient, stars, moon, hills. */
function drawBackdrop(ctx, animTime) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, '#101c44');
  gradient.addColorStop(0.55, '#0b1434');
  gradient.addColorStop(1, '#081026');
  ctx.fillStyle = gradient;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);

  // Stars (stable hash positions, gentle twinkle).
  for (let i = 0; i < 90; i++) {
    const sx = cellHash(i, 7, 31) * VIEW.width;
    const sy = cellHash(i, 13, 37) * VIEW.height * 0.75;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(animTime * 0.7 + i * 1.93));
    ctx.fillStyle = `rgba(220,232,255,${0.5 * twinkle})`;
    ctx.fillRect(sx, sy, cellHash(i, 3, 41) > 0.85 ? 2 : 1.2, cellHash(i, 3, 41) > 0.85 ? 2 : 1.2);
  }

  // Crescent moon, top-left.
  ctx.save();
  ctx.shadowColor = 'rgba(240,240,210,0.8)';
  ctx.shadowBlur = 26;
  ctx.fillStyle = '#f2ecc8';
  ctx.beginPath();
  ctx.arc(56, 52, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#101c44';
  ctx.beginPath();
  ctx.arc(67, 45, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Distant hedge hills along the bottom.
  ctx.fillStyle = 'rgba(10,38,36,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, VIEW.height);
  for (let x = 0; x <= VIEW.width; x += 32) {
    ctx.lineTo(x, VIEW.height - 26 - Math.sin(x * 0.011 + 2) * 16 - Math.sin(x * 0.031) * 7);
  }
  ctx.lineTo(VIEW.width, VIEW.height);
  ctx.closePath();
  ctx.fill();
}

/** One floor cell: checker stone, speckles, occasional worn path patch. */
function drawFloorCell(ctx, col, row, px, py) {
  ctx.fillStyle = (col + row) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
  ctx.fillRect(px, py, TILE + 0.5, TILE + 0.5);
  // Stone speckles.
  ctx.fillStyle = PALETTE.floorSpeck;
  for (let i = 0; i < 4; i++) {
    const sx = px + 5 + cellHash(col, row, 100 + i) * (TILE - 10);
    const sy = py + 5 + cellHash(col, row, 200 + i) * (TILE - 10);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.6, 1.7, cellHash(col, row, 300 + i) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // A flagstone seam.
  ctx.strokeStyle = 'rgba(6,12,28,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7);
  // Moss creeping in a corner on some cells.
  if (cellHash(col, row, 55) > 0.62) {
    ctx.fillStyle = 'rgba(70,160,110,0.16)';
    ctx.beginPath();
    ctx.ellipse(px + 8, py + TILE - 7, 11, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Collect wall segments to draw for visible cells (each wall once). */
function visibleWallSegments(run, camera) {
  const segments = [];
  const firstCol = Math.max(0, Math.floor(camera.x / TILE) - 1);
  const lastCol = Math.min(run.maze.cols - 1, Math.ceil((camera.x + VIEW.width) / TILE) + 1);
  const firstRow = Math.max(0, Math.floor(camera.y / TILE) - 1);
  const lastRow = Math.min(run.maze.rows - 1, Math.ceil((camera.y + VIEW.height) / TILE) + 1);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) {
      const cell = run.maze.cells[row * run.maze.cols + col];
      const x = col * TILE - camera.x;
      const y = row * TILE - camera.y;
      if (cell.walls.n) segments.push({ x1: x, y1: y, x2: x + TILE, y2: y, col, row, side: 'n' });
      if (cell.walls.w) segments.push({ x1: x, y1: y, x2: x, y2: y + TILE, col, row, side: 'w' });
      if (col === run.maze.cols - 1 && cell.walls.e) segments.push({ x1: x + TILE, y1: y, x2: x + TILE, y2: y + TILE, col, row, side: 'e' });
      if (row === run.maze.rows - 1 && cell.walls.s) segments.push({ x1: x, y1: y + TILE, x2: x + TILE, y2: y + TILE, col, row, side: 's' });
    }
  }
  return { segments, firstCol, lastCol, firstRow, lastRow };
}

/** Hedge-stone walls: drop shadow, dark body, lit bevel top, moss and leaves. */
function drawWalls(ctx, run, camera, segments) {
  const strokeSegments = (offsetX, offsetY, width, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const seg of segments) {
      ctx.moveTo(seg.x1 + offsetX, seg.y1 + offsetY);
      ctx.lineTo(seg.x2 + offsetX, seg.y2 + offsetY);
    }
    ctx.stroke();
  };
  strokeSegments(3, 5, 17, 'rgba(2,6,16,0.55)'); // cast shadow
  strokeSegments(0, 0, 17, PALETTE.wallBodyDark); // body
  strokeSegments(0, -1.5, 13, PALETTE.wallBody); // hedge mass
  strokeSegments(0, -4.5, 6.5, PALETTE.wallTop); // lit top
  strokeSegments(0, -6.5, 2.2, PALETTE.wallTopLight); // rim light

  // Leaf dots and stone flecks along each segment, hash-stable.
  for (const seg of segments) {
    const horizontal = seg.y1 === seg.y2;
    for (let i = 0; i < 5; i++) {
      const t = cellHash(seg.col * 3 + i, seg.row * 5, seg.side.charCodeAt(0) + i * 17);
      const along = 4 + t * (TILE - 8);
      const across = (cellHash(seg.col, seg.row, 400 + i) - 0.5) * 9 - 2;
      const lx = horizontal ? seg.x1 + along : seg.x1 + across;
      const ly = horizontal ? seg.y1 + across : seg.y1 + along;
      ctx.fillStyle = i % 2 === 0 ? PALETTE.moss : 'rgba(150,230,180,0.16)';
      ctx.beginPath();
      ctx.arc(lx, ly, 1.6 + cellHash(seg.col, seg.row, 500 + i) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Fog of war: unexplored cells sink into darkness; explored ones remember. */
function drawFog(ctx, run, camera, bounds) {
  for (let row = bounds.firstRow; row <= bounds.lastRow; row++) {
    for (let col = bounds.firstCol; col <= bounds.lastCol; col++) {
      const distance = Math.hypot(col + 0.5 - run.player.x, row + 0.5 - run.player.y);
      const explored = isExplored(run, col, row);
      // Dusk haze, not darkness: the whole labyrinth's structure stays
      // readable, unexplored ground merely sits cooler and dimmer.
      let alpha;
      if (!explored) alpha = 0.30;
      else if (distance < 2.6) alpha = 0;
      else alpha = Math.min(0.16, 0.04 + (distance - 2.6) * 0.025);
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(5,8,24,${alpha})`;
      ctx.fillRect(col * TILE - camera.x - 1, row * TILE - camera.y - 1, TILE + 2, TILE + 2);
    }
  }
}

/**
 * Golden breadcrumb trail: a dotted ribbon through every walked cell,
 * brightest near the player, so the route taken (and dead ends tried)
 * reads at a glance and backtracking is painless.
 */
function drawTrail(ctx, run, camera) {
  if (!run.trail || run.trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Soft under-glow ribbon.
  ctx.strokeStyle = 'rgba(255,190,90,0.28)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  run.trail.forEach((cell, index) => {
    const x = (cell.col + 0.5) * TILE - camera.x;
    const y = (cell.row + 0.5) * TILE - camera.y;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  // Bright dotted core, one dot per walked cell.
  run.trail.forEach((cell, index) => {
    const x = (cell.col + 0.5) * TILE - camera.x;
    const y = (cell.row + 0.5) * TILE - camera.y;
    const recency = index / run.trail.length;
    ctx.fillStyle = `rgba(255,217,138,${0.45 + recency * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/** The exit gate: stone arch, emerald portal, runes, beacon of light. */
function drawExitGate(ctx, run, camera, animTime) {
  const { exit } = run.maze;
  const cx = (exit.col + 0.5) * TILE - camera.x;
  const cy = (exit.row + 0.5) * TILE - camera.y;
  if (cx < -90 || cy < -140 || cx > VIEW.width + 90 || cy > VIEW.height + 90) return;
  const pulse = 0.75 + Math.sin(animTime * 2.4) * 0.25;

  // Light spill and a tall beacon pillar (visible across the whole maze —
  // the way out is never in doubt, reaching it is the puzzle).
  const spill = ctx.createRadialGradient(cx, cy, 0, cx, cy, 150);
  spill.addColorStop(0, `rgba(95,242,192,${0.42 * pulse})`);
  spill.addColorStop(1, 'rgba(95,242,192,0)');
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.arc(cx, cy, 150, 0, Math.PI * 2);
  ctx.fill();
  const beam = ctx.createLinearGradient(0, cy - 340, 0, cy);
  beam.addColorStop(0, 'rgba(95,242,192,0)');
  beam.addColorStop(1, `rgba(95,242,192,${0.30 * pulse})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy - 8);
  ctx.lineTo(cx + 8, cy - 8);
  ctx.lineTo(cx + 26, cy - 340);
  ctx.lineTo(cx - 26, cy - 340);
  ctx.closePath();
  ctx.fill();
  // EXIT label above the arch so the goal reads instantly.
  ctx.save();
  ctx.shadowColor = 'rgba(95,242,192,0.9)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#c9ffe9';
  ctx.font = `800 15px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.fillText('✦ EXIT ✦', cx, cy - 52);
  ctx.restore();

  // Rising motes in the beam.
  for (let i = 0; i < 9; i++) {
    const rise = ((animTime * 0.14 + cellHash(i, 9, 61)) % 1);
    const mx = cx + Math.sin(animTime * 1.6 + i * 2.4) * 9 * (1 - rise * 0.5);
    const my = cy - 6 - rise * 120;
    ctx.fillStyle = `rgba(160,255,220,${0.75 * (1 - rise)})`;
    ctx.beginPath();
    ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stone pillars and arch.
  ctx.fillStyle = '#274b5e';
  ctx.strokeStyle = 'rgba(170,220,235,0.35)';
  ctx.lineWidth = 1;
  for (const side of [-1, 1]) {
    roundedRect(ctx, cx + side * 19 - 6, cy - 24, 12, 44, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#35647c';
    ctx.fillRect(cx + side * 19 - 6, cy - 24, 12, 5);
    ctx.fillStyle = '#274b5e';
  }
  ctx.beginPath();
  ctx.arc(cx, cy - 22, 25, Math.PI, 0);
  ctx.lineTo(cx + 19, cy - 22);
  ctx.arc(cx, cy - 22, 13, 0, Math.PI, true);
  ctx.closePath();
  ctx.fillStyle = '#2c5568';
  ctx.fill();
  ctx.stroke();

  // Portal surface: swirling emerald gradient with rune sparks.
  const portal = ctx.createRadialGradient(cx, cy - 6, 2, cx, cy - 4, 30);
  portal.addColorStop(0, '#d8fff0');
  portal.addColorStop(0.4, PALETTE.exitGlow);
  portal.addColorStop(1, PALETTE.exitDeep);
  ctx.save();
  ctx.shadowColor = PALETTE.exitGlow;
  ctx.shadowBlur = 22 * pulse;
  ctx.fillStyle = portal;
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy + 20);
  ctx.lineTo(cx - 13, cy - 20);
  ctx.arc(cx, cy - 20, 13, Math.PI, 0);
  ctx.lineTo(cx + 13, cy + 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(230,255,246,0.75)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const ry = cy + 10 - i * 13 + Math.sin(animTime * 3 + i * 2.1) * 2;
    ctx.beginPath();
    ctx.arc(cx, ry, 7 - i * 1.6, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // Banner flags on the pillars.
  for (const side of [-1, 1]) {
    const fx = cx + side * 19;
    const wave = Math.sin(animTime * 4 + side) * 2;
    ctx.fillStyle = '#c94f3d';
    ctx.beginPath();
    ctx.moveTo(fx, cy - 38);
    ctx.lineTo(fx + side * 15, cy - 33 + wave);
    ctx.lineTo(fx, cy - 27);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, cy - 40);
    ctx.lineTo(fx, cy - 24);
    ctx.stroke();
  }
}

/** A collectible firefly: glowing body, fluttering wings, halo. */
function drawFirefly(ctx, x, y, animTime, phase) {
  const bob = Math.sin(animTime * 2.6 + phase) * 3;
  const cy = y + bob;
  const glow = ctx.createRadialGradient(x, cy, 0, x, cy, 17);
  glow.addColorStop(0, 'rgba(255,233,163,0.75)');
  glow.addColorStop(1, 'rgba(255,233,163,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, cy, 17, 0, Math.PI * 2);
  ctx.fill();
  // Wings.
  const flutter = Math.sin(animTime * 26 + phase) * 0.5;
  ctx.fillStyle = 'rgba(230,242,255,0.65)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(x, cy - 2);
    ctx.rotate(side * (0.7 + flutter * 0.35));
    ctx.beginPath();
    ctx.ellipse(side * 5, -2, 5.5, 2.6, side * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#fff6cf';
  ctx.shadowColor = PALETTE.firefly;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(x, cy, 3.4, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#6a5320';
  ctx.beginPath();
  ctx.arc(x, cy - 4.6, 2, 0, Math.PI * 2);
  ctx.fill();
}

/** An oil flask: amber glass bottle with cork and warm glow. */
function drawOilFlask(ctx, x, y, animTime, phase) {
  const bob = Math.sin(animTime * 2.1 + phase) * 2;
  const cy = y + bob;
  const glow = ctx.createRadialGradient(x, cy, 0, x, cy, 20);
  glow.addColorStop(0, 'rgba(255,184,77,0.55)');
  glow.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, cy, 20, 0, Math.PI * 2);
  ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 13, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Bottle body and oil.
  ctx.fillStyle = 'rgba(255,170,60,0.92)';
  ctx.strokeStyle = '#7a4a12';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 3.5, cy - 11);
  ctx.lineTo(x + 3.5, cy - 11);
  ctx.quadraticCurveTo(x + 9, cy - 4, x + 8.5, cy + 5);
  ctx.quadraticCurveTo(x + 8, cy + 12, x, cy + 12);
  ctx.quadraticCurveTo(x - 8, cy + 12, x - 8.5, cy + 5);
  ctx.quadraticCurveTo(x - 9, cy - 4, x - 3.5, cy - 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,200,0.75)';
  ctx.beginPath();
  ctx.ellipse(x - 3.4, cy + 1, 2.2, 5.5, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Cork and twine.
  ctx.fillStyle = '#c9a15e';
  ctx.fillRect(x - 3.4, cy - 15, 6.8, 5);
  ctx.strokeStyle = '#7a4a12';
  ctx.strokeRect(x - 3.4, cy - 15, 6.8, 5);
}

/** A patrolling wisp: translucent violet ghost with trailing tail. */
function drawWisp(ctx, x, y, animTime, phase) {
  const bob = Math.sin(animTime * 3 + phase) * 3.5;
  const cy = y + bob;
  const glow = ctx.createRadialGradient(x, cy, 0, x, cy, 30);
  glow.addColorStop(0, 'rgba(183,156,255,0.5)');
  glow.addColorStop(1, 'rgba(183,156,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, cy, 30, 0, Math.PI * 2);
  ctx.fill();
  // Body with wavy tail.
  const body = ctx.createRadialGradient(x - 3, cy - 6, 2, x, cy, 17);
  body.addColorStop(0, 'rgba(232,222,255,0.95)');
  body.addColorStop(0.55, 'rgba(183,156,255,0.85)');
  body.addColorStop(1, 'rgba(106,79,208,0.75)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, cy - 3, 12.5, Math.PI, 0);
  for (let i = 0; i <= 4; i++) {
    const tx = x + 12.5 - i * 6.25;
    const ty = cy + 13 + Math.sin(animTime * 6 + phase + i * 1.8) * 3.2;
    ctx.quadraticCurveTo(tx - 3, cy + 6, tx - 6.25, ty - 4);
  }
  ctx.closePath();
  ctx.fill();
  // Eyes and mouth — mischievous, not terrifying.
  ctx.fillStyle = '#241445';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + side * 4.6, cy - 5, 2, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#241445';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, cy + 1.5, 3.4, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  // Cheek sparks.
  ctx.fillStyle = 'rgba(255,190,230,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * 8, cy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The lantern-bearer: hooded cloak, scarf, swinging lantern, warm halo. */
function drawPlayer(ctx, run, camera, animTime) {
  const player = run.player;
  const x = player.x * TILE - camera.x;
  const y = player.y * TILE - camera.y;
  const moving = player.moving || player.moveTarget;
  const bob = moving ? Math.abs(Math.sin(animTime * 13)) * 2.4 : Math.sin(animTime * 2.2) * 0.8;
  const invulnerable = run.elapsedSeconds < player.invulnerableUntil;
  if (invulnerable && Math.floor(animTime * 14) % 2 === 0) ctx.globalAlpha = 0.45;

  const facingVector = {
    north: { x: 0, y: -1 }, east: { x: 1, y: 0 },
    south: { x: 0, y: 1 }, west: { x: -1, y: 0 },
  }[player.facing];
  const flip = facingVector.x < 0 ? -1 : 1;

  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 16, 13, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(flip, 1);

  // Cloak.
  const cloakGradient = ctx.createLinearGradient(0, -18, 0, 17);
  cloakGradient.addColorStop(0, PALETTE.cloak);
  cloakGradient.addColorStop(1, PALETTE.cloakDark);
  ctx.fillStyle = cloakGradient;
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.quadraticCurveTo(11, -16, 12.5, 2);
  ctx.quadraticCurveTo(13.5, 12, 10, 16.5);
  ctx.quadraticCurveTo(4, 13.5, 0, 16.5);
  ctx.quadraticCurveTo(-5, 13.5, -10, 16.5);
  ctx.quadraticCurveTo(-13.5, 10, -12, 0);
  ctx.quadraticCurveTo(-10.5, -15, 0, -19);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,18,10,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Cloak trim and belt.
  ctx.strokeStyle = 'rgba(255,205,130,0.8)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-10, 15.2);
  ctx.quadraticCurveTo(0, 12.4, 10, 15.2);
  ctx.stroke();
  ctx.fillStyle = '#5a3a1a';
  ctx.fillRect(-8.5, 4.5, 17, 3.4);
  ctx.fillStyle = PALETTE.amberBright;
  ctx.fillRect(-2.2, 4.2, 4.4, 4);

  // Hood and face.
  ctx.fillStyle = '#a83f30';
  ctx.beginPath();
  ctx.arc(0, -13.5, 9.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.skin;
  ctx.beginPath();
  ctx.arc(1.6, -12.6, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a2c1a';
  ctx.beginPath();
  ctx.arc(1.6, -16.8, 6.2, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(1.6, -13.8, -4.4, -15.6);
  ctx.closePath();
  ctx.fill();
  // Eyes looking toward travel.
  ctx.fillStyle = '#2a1a12';
  const lookX = facingVector.x * 1.6 + 1.2;
  const lookY = facingVector.y * 1.2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(1.6 + side * 2.7 + lookX * 0.5, -12.4 + lookY, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(240,140,110,0.55)';
  ctx.beginPath();
  ctx.arc(6.4, -10.2, 1.9, 0, Math.PI * 2);
  ctx.fill();
  // Scarf.
  ctx.fillStyle = '#2c7a72';
  ctx.beginPath();
  ctx.ellipse(0.5, -5.6, 7.6, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  const scarfWave = Math.sin(animTime * 5.2) * 2;
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.quadraticCurveTo(-13, 0 + scarfWave, -15.5, 6 + scarfWave);
  ctx.quadraticCurveTo(-10, 7, -5, 3);
  ctx.closePath();
  ctx.fill();

  // Arm reaching to the lantern.
  const swing = Math.sin(animTime * (moving ? 9 : 2.4)) * (moving ? 0.16 : 0.07);
  const handX = 13 + facingVector.y * -3;
  const handY = 1 + facingVector.y * 5;
  ctx.strokeStyle = PALETTE.cloakDark;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(7, -2);
  ctx.quadraticCurveTo(11, 2, handX, handY);
  ctx.stroke();
  ctx.fillStyle = PALETTE.skin;
  ctx.beginPath();
  ctx.arc(handX, handY, 3, 0, Math.PI * 2);
  ctx.fill();

  // The lantern itself, swinging gently from the hand.
  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(swing);
  ctx.strokeStyle = '#3a2c18';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 5);
  ctx.stroke();
  const lampGlow = ctx.createRadialGradient(0, 12, 0, 0, 12, 26);
  lampGlow.addColorStop(0, 'rgba(255,205,110,0.85)');
  lampGlow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(0, 12, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3418';
  ctx.beginPath();
  ctx.moveTo(-6, 6);
  ctx.lineTo(6, 6);
  ctx.lineTo(4, 2.5);
  ctx.lineTo(-4, 2.5);
  ctx.closePath();
  ctx.fill();
  const glass = ctx.createRadialGradient(0, 12, 0, 0, 12, 8);
  glass.addColorStop(0, '#fff6cf');
  glass.addColorStop(0.55, PALETTE.amberBright);
  glass.addColorStop(1, PALETTE.amberDeep);
  ctx.fillStyle = glass;
  ctx.strokeStyle = '#4a3418';
  ctx.lineWidth = 1.6;
  roundedRect(ctx, -5.5, 6, 11, 12.5, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4a3418';
  ctx.fillRect(-6, 18.5, 12, 2.6);
  // Flame heart.
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath();
  ctx.ellipse(0, 12.4, 2.1, 3.6 + Math.sin(animTime * 12) * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
  ctx.globalAlpha = 1;
  return { x, y };
}

/** Particles and floating score texts. */
function drawParticlesAndTexts(ctx, run, camera) {
  for (const particle of run.particles) {
    const age = run.elapsedSeconds - particle.bornAt;
    const alpha = Math.max(0, 1 - age / particle.life);
    ctx.fillStyle = particle.colour;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(particle.x * TILE - camera.x, particle.y * TILE - camera.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = `800 15px ${FONTS.ui}`;
  for (const text of run.floatingTexts) {
    const age = run.elapsedSeconds - text.bornAt;
    const alpha = Math.max(0, 1 - age / text.life);
    const tx = text.x * TILE - camera.x;
    const ty = text.y * TILE - camera.y - age * 34;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(4,8,20,0.8)';
    ctx.fillText(text.text, tx + 1.5, ty + 1.5);
    ctx.fillStyle = text.colour;
    ctx.fillText(text.text, tx, ty);
  }
  ctx.globalAlpha = 1;
}

/** Ambient drifting fireflies over the whole viewport (pure decoration). */
function drawAmbientFireflies(ctx, animTime) {
  for (let i = 0; i < 26; i++) {
    const baseX = cellHash(i, 21, 71) * VIEW.width;
    const baseY = cellHash(i, 23, 73) * VIEW.height;
    const x = baseX + Math.sin(animTime * 0.35 + i * 2.7) * 26;
    const y = baseY + Math.cos(animTime * 0.27 + i * 1.9) * 17;
    const pulse = 0.25 + 0.75 * Math.pow(Math.abs(Math.sin(animTime * 0.9 + i * 1.37)), 2);
    ctx.fillStyle = `rgba(255,233,163,${0.55 * pulse})`;
    ctx.shadowColor = PALETTE.firefly;
    ctx.shadowBlur = 7 * pulse;
    ctx.beginPath();
    ctx.arc(x, y, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

/** Lantern darkness: a warm pool of light around the player, night beyond. */
function drawLanternLight(ctx, run, playerScreen, animTime) {
  const oilFraction = Math.max(0, Math.min(1, run.oilSeconds / run.definition.oilSeconds));
  const flicker = 1 + Math.sin(animTime * 9.3) * 0.012 + Math.sin(animTime * 23.7) * 0.008;
  const radius = run.definition.lanternRadius * (0.62 + 0.38 * oilFraction) * flicker;
  const gradient = ctx.createRadialGradient(
    playerScreen.x, playerScreen.y, radius * 0.18,
    playerScreen.x, playerScreen.y, radius,
  );
  gradient.addColorStop(0, 'rgba(255,190,90,0.16)');
  gradient.addColorStop(0.45, 'rgba(255,170,70,0.06)');
  gradient.addColorStop(0.72, 'rgba(6,9,26,0.07)');
  gradient.addColorStop(1, 'rgba(4,6,20,0.24)');
  ctx.fillStyle = gradient;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);

  // Extra warm core so the player's immediate ground glows amber.
  const core = ctx.createRadialGradient(playerScreen.x, playerScreen.y, 0, playerScreen.x, playerScreen.y, 130);
  core.addColorStop(0, 'rgba(255,196,100,0.26)');
  core.addColorStop(1, 'rgba(255,196,100,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(playerScreen.x, playerScreen.y, 130, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw the maze world (no panel, no screen overlays). */
function drawWorld(ctx, run, animTime) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  ctx.clip();

  drawBackdrop(ctx, animTime);
  const camera = cameraFor(run);
  const bounds = visibleWallSegments(run, camera);

  // Maze ground slab with a stone frame.
  ctx.fillStyle = '#0d1830';
  ctx.fillRect(-camera.x - 10, -camera.y - 10, run.maze.cols * TILE + 20, run.maze.rows * TILE + 20);
  ctx.strokeStyle = 'rgba(255,190,90,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-camera.x - 10, -camera.y - 10, run.maze.cols * TILE + 20, run.maze.rows * TILE + 20);

  for (let row = bounds.firstRow; row <= bounds.lastRow; row++) {
    for (let col = bounds.firstCol; col <= bounds.lastCol; col++) {
      drawFloorCell(ctx, col, row, col * TILE - camera.x, row * TILE - camera.y);
    }
  }

  // Entrance marker: a worn welcome mat of light.
  const startX = (run.maze.start.col + 0.5) * TILE - camera.x;
  const startY = (run.maze.start.row + 0.5) * TILE - camera.y;
  ctx.fillStyle = 'rgba(244,227,187,0.16)';
  ctx.beginPath();
  ctx.ellipse(startX, startY + 8, 17, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(244,227,187,0.75)';
  ctx.font = `700 13px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.fillText('⌂', startX, startY + 13);

  drawTrail(ctx, run, camera);
  drawWalls(ctx, run, camera, bounds.segments);
  drawFog(ctx, run, camera, bounds);
  drawExitGate(ctx, run, camera, animTime);

  // Glowing things shine through the dusk haze: fireflies, oil flasks and
  // wisps are visible across the maze, so every detour is a real choice.
  for (const firefly of run.fireflies) {
    if (firefly.collected) continue;
    drawFirefly(ctx, (firefly.col + 0.5) * TILE - camera.x, (firefly.row + 0.5) * TILE - camera.y, animTime, firefly.phase);
  }
  for (const flask of run.oilFlasks) {
    if (flask.collected) continue;
    drawOilFlask(ctx, (flask.col + 0.5) * TILE - camera.x, (flask.row + 0.5) * TILE - camera.y, animTime, flask.phase);
  }
  for (const wisp of run.wisps) {
    drawWisp(ctx, wisp.x * TILE - camera.x, wisp.y * TILE - camera.y, animTime, wisp.phase);
  }

  const playerScreen = drawPlayer(ctx, run, camera, animTime);
  drawParticlesAndTexts(ctx, run, camera);
  drawLanternLight(ctx, run, playerScreen, animTime);
  drawAmbientFireflies(ctx, animTime);

  // Vignette.
  const vignette = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42,
    VIEW.width / 2, VIEW.height / 2, VIEW.width * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(2,4,14,0.26)');
  ctx.fillStyle = vignette;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);

  ctx.restore();
}

/** A chunky amber call-to-action button with hover lift. */
function drawButton(ctx, rect, label, hovered, animTime) {
  const lift = hovered ? -2 : 0;
  ctx.save();
  ctx.shadowColor = 'rgba(255,170,60,0.55)';
  ctx.shadowBlur = hovered ? 24 : 14;
  const gradient = ctx.createLinearGradient(0, rect.y + lift, 0, rect.y + rect.height + lift);
  gradient.addColorStop(0, '#ffc46b');
  gradient.addColorStop(1, '#e07f2e');
  roundedRect(ctx, rect.x, rect.y + lift, rect.width, rect.height, 13);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, rect.x, rect.y + lift, rect.width, rect.height, 13);
  ctx.strokeStyle = 'rgba(255,240,200,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Lantern glyphs flanking the label.
  ctx.fillStyle = '#5a3410';
  ctx.font = `800 19px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2 + lift + 1);
  const pulse = 0.6 + Math.sin(animTime * 3.2) * 0.4;
  ctx.fillStyle = `rgba(90,52,16,${pulse})`;
  ctx.font = `700 15px ${FONTS.ui}`;
  ctx.fillText('✦', rect.x + 26, rect.y + rect.height / 2 + lift);
  ctx.fillText('✦', rect.x + rect.width - 26, rect.y + rect.height / 2 + lift);
  ctx.textBaseline = 'alphabetic';
}

/** Translucent storybook card used by title / pause / end screens. */
function drawCard(ctx, x, y, width, height) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 10;
  roundedRect(ctx, x, y, width, height, 18);
  const gradient = ctx.createLinearGradient(0, y, 0, y + height);
  gradient.addColorStop(0, 'rgba(20,30,66,0.94)');
  gradient.addColorStop(1, 'rgba(10,16,40,0.96)');
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, x, y, width, height, 18);
  ctx.strokeStyle = 'rgba(255,190,90,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  roundedRect(ctx, x + 6, y + 6, width - 12, height - 12, 13);
  ctx.strokeStyle = 'rgba(255,190,90,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Title screen over the live maze: name, story, how to play, start button. */
function drawTitleScreen(ctx, run, meta, animTime, hover) {
  const shade = ctx.createLinearGradient(0, 0, VIEW.width, 0);
  shade.addColorStop(0, 'rgba(5,8,24,0.58)');
  shade.addColorStop(0.62, 'rgba(5,8,24,0.34)');
  shade.addColorStop(1, 'rgba(5,8,24,0.18)');
  ctx.fillStyle = shade;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);

  ctx.textAlign = 'center';
  // Eyebrow.
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = `700 14px ${FONTS.ui}`;
  ctx.fillText('✦  A  M A Z E  O F  D U S K  &  F I R E F L I E S  ✦', VIEW.width / 2, 148);
  // Title with warm glow.
  ctx.save();
  ctx.shadowColor = 'rgba(255,170,60,0.75)';
  ctx.shadowBlur = 30;
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = `700 84px ${FONTS.display}`;
  ctx.fillText('Lantern Labyrinth', VIEW.width / 2, 238);
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(VIEW.width / 2 - 210, 272, 420, 2);
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = `700 16px ${FONTS.ui}`;
  ctx.fillText('✦', VIEW.width / 2, 279);

  ctx.fillStyle = '#dbe6ff';
  ctx.font = `500 19px ${FONTS.ui}`;
  ctx.fillText('Carry your lantern through the hedge-maze at dusk.', VIEW.width / 2, 316);
  ctx.fillText('Find the glowing exit gate before your oil runs out —', VIEW.width / 2, 346);
  ctx.fillText('gather fireflies, dodge the wisps, and chart the map as you go.', VIEW.width / 2, 376);

  // How-to chips.
  const chips = [
    { icon: 'W A S D', text: 'or arrow keys to walk' },
    { icon: '➤', text: 'Click to pathfind' },
    { icon: '◆', text: 'Map fills as you explore' },
    { icon: '◷', text: 'Timed & counted run' },
  ];
  const chipWidth = 196;
  const chipGap = 12;
  const chipsX = VIEW.width / 2 - (chipWidth * 4 + chipGap * 3) / 2;
  chips.forEach((chip, index) => {
    const cx = chipsX + index * (chipWidth + chipGap);
    roundedRect(ctx, cx, 406, chipWidth, 62, 11);
    ctx.fillStyle = 'rgba(12,20,48,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,90,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `400 22px ${FONTS.ui}`;
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(chip.icon, cx + chipWidth / 2, 436);
    ctx.font = `600 13px ${FONTS.ui}`;
    ctx.fillStyle = '#c7d4f5';
    ctx.fillText(chip.text, cx + chipWidth / 2, 458);
  });

  drawButton(ctx, BUTTONS.start, '▶  Light the lantern', hover === 'start', animTime);
  ctx.fillStyle = 'rgba(219,230,255,0.85)';
  ctx.font = `500 14px ${FONTS.ui}`;
  ctx.fillText('or press Enter · 5 hand-tuned levels, then endless · a new labyrinth every run', VIEW.width / 2, 618);
}

/** Star rating for a completed level, from oil left and fireflies found. */
export function starRating(run) {
  const oilFraction = run.oilSeconds / run.definition.oilSeconds;
  const fireflyFraction = run.fireflies.length ? run.firefliesCollected / run.fireflies.length : 1;
  const score = oilFraction * 0.6 + fireflyFraction * 0.4;
  if (score > 0.62) return 3;
  if (score > 0.36) return 2;
  return 1;
}

/** Level-complete / game-over screen with the run's counted stats. */
function drawEndScreen(ctx, run, meta, animTime, hover) {
  ctx.fillStyle = 'rgba(5,8,24,0.52)';
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  const cardX = 148;
  const cardY = 138;
  const cardWidth = 600;
  const cardHeight = 524;
  drawCard(ctx, cardX, cardY, cardWidth, cardHeight);
  const centreX = cardX + cardWidth / 2;
  ctx.textAlign = 'center';

  if (run.won) {
    ctx.fillStyle = PALETTE.exitGlow;
    ctx.font = `700 14px ${FONTS.ui}`;
    ctx.fillText('✦  T H E  G A T E  O P E N S  ✦', centreX, cardY + 48);
    ctx.save();
    ctx.shadowColor = 'rgba(95,242,192,0.7)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = `700 54px ${FONTS.display}`;
    ctx.fillText(`Level ${run.levelNumber} Complete!`, centreX, cardY + 108);
    ctx.restore();
    // Stars.
    const stars = starRating(run);
    ctx.font = `400 48px ${FONTS.ui}`;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < stars ? PALETTE.amberBright : 'rgba(147,165,204,0.35)';
      if (i < stars) {
        ctx.shadowColor = 'rgba(255,190,90,0.8)';
        ctx.shadowBlur = 16;
      }
      ctx.fillText('★', centreX + (i - 1) * 60, cardY + 168);
      ctx.shadowBlur = 0;
    }
  } else {
    ctx.fillStyle = PALETTE.danger;
    ctx.font = `700 14px ${FONTS.ui}`;
    ctx.fillText('✦  T H E  L I G H T  F A D E S  ✦', centreX, cardY + 48);
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = `700 54px ${FONTS.display}`;
    ctx.fillText('The oil ran out…', centreX, cardY + 108);
    ctx.fillStyle = '#c7d4f5';
    ctx.font = `500 17px ${FONTS.ui}`;
    ctx.fillText('The labyrinth keeps its secrets — this time.', centreX, cardY + 150);
  }

  // Counted run stats grid.
  const stats = [
    { label: 'Time', value: formatClock(run.elapsedSeconds) },
    { label: 'Steps', value: String(run.steps) },
    { label: 'Fireflies', value: `${run.firefliesCollected}/${run.fireflies.length}` },
    { label: 'Map charted', value: `${Math.round(exploredFraction(run) * 100)}%` },
    { label: 'Oil left', value: `${Math.max(0, Math.ceil(run.oilSeconds))}s` },
    { label: 'Score', value: String(meta.totalScore + run.score) },
  ];
  const cellWidth = 172;
  const cellHeight = 76;
  const gridX = centreX - (cellWidth * 3 + 16) / 2;
  const gridY = cardY + 198;
  stats.forEach((stat, index) => {
    const sx = gridX + (index % 3) * (cellWidth + 8);
    const sy = gridY + Math.floor(index / 3) * (cellHeight + 8);
    roundedRect(ctx, sx, sy, cellWidth, cellHeight, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,90,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = PALETTE.parchmentDim;
    ctx.font = `700 11px ${FONTS.ui}`;
    ctx.fillText(stat.label.toUpperCase(), sx + cellWidth / 2, sy + 24);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `800 30px ${FONTS.ui}`;
    ctx.fillText(stat.value, sx + cellWidth / 2, sy + 60);
  });

  if (run.won && run.completionBonus) {
    ctx.fillStyle = PALETTE.amberBright;
    ctx.font = `700 15px ${FONTS.ui}`;
    ctx.fillText(`Completion bonus +${run.completionBonus}  ·  next: ${meta.nextLevelName}`, centreX, gridY + cellHeight * 2 + 36);
  }

  if (run.won) {
    drawButton(ctx, BUTTONS.nextLevel, `▶  Level ${run.levelNumber + 1}`, hover === 'nextLevel', animTime);
  } else {
    drawButton(ctx, BUTTONS.retry, '↻  Try again', hover === 'retry', animTime);
  }
  ctx.fillStyle = 'rgba(219,230,255,0.7)';
  ctx.font = `500 12px ${FONTS.ui}`;
  ctx.fillText('or press Enter', centreX, BUTTONS.nextLevel.y + BUTTONS.nextLevel.height + 24);
}

/** Pause overlay. */
function drawPauseScreen(ctx, animTime, hover) {
  ctx.fillStyle = 'rgba(5,8,24,0.62)';
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  drawCard(ctx, 228, 262, 440, 276);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = `700 46px ${FONTS.display}`;
  ctx.fillText('Paused', VIEW.width / 2, 340);
  ctx.fillStyle = '#c7d4f5';
  ctx.font = `500 16px ${FONTS.ui}`;
  ctx.fillText('The lantern waits, patient as ever.', VIEW.width / 2, 378);
  ctx.fillText('P / Esc resume · R restart · M mute · Tab map', VIEW.width / 2, 406);
  drawButton(ctx, BUTTONS.resume, '▶  Keep exploring', hover === 'resume', animTime);
}

/** Full-screen chart: the explored map, large, with its legend. */
function drawMapScreen(ctx, run) {
  ctx.fillStyle = 'rgba(5,8,24,0.78)';
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.width, VIEW.height);
  drawCard(ctx, 48, 56, 800, 688);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = `700 36px ${FONTS.display}`;
  ctx.fillText(`Chart of ${run.definition.name}`, VIEW.width / 2, 116);
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 14px ${FONTS.ui}`;
  ctx.fillText(
    `${Math.round(exploredFraction(run) * 100)}% explored · amber dot is you · gold trail is your route · ◆ is the exit gate`,
    VIEW.width / 2, 146,
  );
  drawMinimap(ctx, run, 88, 170, 720, 530, { large: true });
}

/**
 * Draw one whole frame.
 * state: { screen: 'title'|'playing'|'paused'|'map'|'end', run, totalScore,
 *          seed, muted, hover, nextLevelName }
 */
export function drawFrame(ctx, state, animTime) {
  ctx.fillStyle = PALETTE.night;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  drawWorld(ctx, state.run, animTime);
  drawPanel(ctx, state.run, state, animTime);

  if (state.screen === 'title') drawTitleScreen(ctx, state.run, state, animTime, state.hover);
  else if (state.screen === 'paused') drawPauseScreen(ctx, animTime, state.hover);
  else if (state.screen === 'map') drawMapScreen(ctx, state.run);
  else if (state.screen === 'end') drawEndScreen(ctx, state.run, state, animTime, state.hover);
}
