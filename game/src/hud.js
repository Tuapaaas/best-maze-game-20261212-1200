// Lantern Labyrinth HUD: the side panel with level, lantern-oil gauge,
// timed-and-counted run stats, the explored-area minimap that fills in as
// you walk, a compass hint toward the exit gate, legend and controls.

import { FONTS, PANEL, PALETTE, formatClock } from './config.js';
import { exploredFraction, isExplored } from './world.js';

/** Rounded-rectangle path helper shared by panel widgets. */
export function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Small caps label used above HUD values. */
function drawLabel(ctx, text, x, y, colour = PALETTE.parchmentDim) {
  ctx.fillStyle = colour;
  ctx.font = `700 11.5px ${FONTS.ui}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text.toUpperCase(), x, y);
}

/**
 * Draw the explored-area map into a box: unexplored cells stay dark,
 * explored floors and walls appear, the player is an amber dot and the
 * exit gate a green diamond once discovered. This is the map that fills
 * as you go — the heart of the game's navigation.
 */
export function drawMinimap(ctx, run, boxX, boxY, boxWidth, boxHeight, { large = false } = {}) {
  const { maze } = run;
  const cell = Math.min(boxWidth / maze.cols, boxHeight / maze.rows);
  const mapWidth = cell * maze.cols;
  const mapHeight = cell * maze.rows;
  const originX = boxX + (boxWidth - mapWidth) / 2;
  const originY = boxY + (boxHeight - mapHeight) / 2;

  // Frame and unexplored parchment-dark ground.
  roundedRect(ctx, boxX - 4, boxY - 4, boxWidth + 8, boxHeight + 8, 8);
  ctx.fillStyle = 'rgba(6,10,26,0.85)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.mapUnexplored;
  ctx.fillRect(originX, originY, mapWidth, mapHeight);

  // Explored floors.
  for (let row = 0; row < maze.rows; row++) {
    for (let col = 0; col < maze.cols; col++) {
      if (!isExplored(run, col, row)) continue;
      ctx.fillStyle = (col + row) % 2 === 0 ? PALETTE.mapFloor : '#243c66';
      ctx.fillRect(originX + col * cell, originY + row * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Explored walls as hedge-green lines.
  ctx.strokeStyle = PALETTE.mapWall;
  ctx.lineWidth = Math.max(1.4, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let row = 0; row < maze.rows; row++) {
    for (let col = 0; col < maze.cols; col++) {
      if (!isExplored(run, col, row)) continue;
      const cellData = maze.cells[row * maze.cols + col];
      const x = originX + col * cell;
      const y = originY + row * cell;
      if (cellData.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
      if (cellData.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
      if (col === maze.cols - 1 && cellData.walls.e) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
      if (row === maze.rows - 1 && cellData.walls.s) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
    }
  }
  ctx.stroke();

  // Uncollected treasures on explored ground sparkle faintly.
  for (const firefly of run.fireflies) {
    if (firefly.collected || !isExplored(run, firefly.col, firefly.row)) continue;
    ctx.fillStyle = 'rgba(255,233,163,0.85)';
    ctx.beginPath();
    ctx.arc(originX + (firefly.col + 0.5) * cell, originY + (firefly.row + 0.5) * cell, Math.max(1.2, cell * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }

  // Entrance marker.
  ctx.fillStyle = PALETTE.parchmentDim;
  ctx.font = `700 ${Math.max(8, cell * 0.62)}px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⌂', originX + (maze.start.col + 0.5) * cell, originY + (maze.start.row + 0.5) * cell + 0.5);

  // Golden breadcrumb trail on the chart, matching the maze view.
  if (run.trail) {
    ctx.fillStyle = 'rgba(255,205,110,0.9)';
    for (const cellData of run.trail) {
      ctx.beginPath();
      ctx.arc(originX + (cellData.col + 0.5) * cell, originY + (cellData.row + 0.5) * cell, Math.max(1.3, cell * 0.13), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Exit gate diamond — the way out is always marked on the chart.
  {
    const ex = originX + (maze.exit.col + 0.5) * cell;
    const ey = originY + (maze.exit.row + 0.5) * cell;
    const r = Math.max(3, cell * 0.34);
    ctx.save();
    ctx.shadowColor = PALETTE.exitGlow;
    ctx.shadowBlur = large ? 14 : 8;
    ctx.fillStyle = PALETTE.exitGlow;
    ctx.beginPath();
    ctx.moveTo(ex, ey - r);
    ctx.lineTo(ex + r, ey);
    ctx.lineTo(ex, ey + r);
    ctx.lineTo(ex - r, ey);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Player: amber lantern dot with a soft halo and facing tick.
  const px = originX + run.player.x * cell;
  const py = originY + run.player.y * cell;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, cell * 1.5);
  halo.addColorStop(0, 'rgba(255,184,77,0.55)');
  halo.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.amberBright;
  ctx.strokeStyle = '#7a4a12';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.4, cell * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  return { originX, originY, cell, mapWidth, mapHeight };
}

/** Compass dial: an arrow hinting the exit gate's direction and distance. */
function drawCompass(ctx, run, centreX, centreY, radius) {
  const dx = run.maze.exit.col + 0.5 - run.player.x;
  const dy = run.maze.exit.row + 0.5 - run.player.y;
  const angle = Math.atan2(dy, dx);
  const distance = Math.round(Math.hypot(dx, dy));

  ctx.save();
  ctx.beginPath();
  ctx.arc(centreX, centreY, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,10,26,0.8)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchmentDim;
  ctx.font = `700 9px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', centreX, centreY - radius + 8);
  // Exit arrow.
  ctx.translate(centreX, centreY);
  ctx.rotate(angle);
  ctx.shadowColor = PALETTE.exitGlow;
  ctx.shadowBlur = 7;
  ctx.fillStyle = PALETTE.exitGlow;
  ctx.beginPath();
  ctx.moveTo(radius - 7, 0);
  ctx.lineTo(-4, -5);
  ctx.lineTo(-1, 0);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 10px ${FONTS.ui}`;
  ctx.textAlign = 'center';
  ctx.fillText(`gate ≈ ${distance} paces`, centreX, centreY + radius + 12);
}

/** One stat box: label on top, big value beneath. */
function drawStatBox(ctx, x, y, width, label, value, valueColour = PALETTE.ink) {
  roundedRect(ctx, x, y, width, 66, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,90,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchmentDim;
  ctx.font = `700 11px ${FONTS.ui}`;
  ctx.textAlign = 'left';
  ctx.fillText(label.toUpperCase(), x + 12, y + 21);
  ctx.fillStyle = valueColour;
  ctx.font = `800 28px ${FONTS.ui}`;
  ctx.textAlign = 'left';
  ctx.fillText(value, x + 12, y + 55);
}

/** The lantern-oil gauge: a flame icon and a draining amber bar. */
function drawOilGauge(ctx, run, x, y, width, animTime) {
  const fraction = Math.max(0, Math.min(1, run.oilSeconds / run.definition.oilSeconds));
  const low = run.oilSeconds <= 15;
  drawLabel(ctx, low ? 'Lantern oil — hurry!' : 'Lantern oil', x + 20, y + 4, low ? PALETTE.danger : PALETTE.parchmentDim);
  ctx.fillStyle = low ? PALETTE.danger : PALETTE.parchment;
  ctx.font = `700 12px ${FONTS.ui}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.ceil(run.oilSeconds)}s`, x + width, y + 4);

  // Flickering flame.
  const flicker = 1 + Math.sin(animTime * 11) * 0.12 + Math.sin(animTime * 23 + 1.7) * 0.07;
  ctx.save();
  ctx.translate(x + 8, y + 12);
  ctx.scale(1, flicker);
  ctx.shadowColor = PALETTE.amber;
  ctx.shadowBlur = 12;
  const flame = ctx.createRadialGradient(0, 2, 0, 0, 0, 11);
  flame.addColorStop(0, '#fff3c4');
  flame.addColorStop(0.45, PALETTE.amber);
  flame.addColorStop(1, 'rgba(224,127,46,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.quadraticCurveTo(6, -2, 4.5, 4);
  ctx.quadraticCurveTo(2.5, 9, 0, 9);
  ctx.quadraticCurveTo(-2.5, 9, -4.5, 4);
  ctx.quadraticCurveTo(-6, -2, 0, -11);
  ctx.fill();
  ctx.restore();

  // Bar track and fill.
  roundedRect(ctx, x + 20, y + 10, width - 20, 11, 5.5);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,90,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (fraction > 0) {
    const fillWidth = Math.max(11, (width - 20) * fraction);
    const gradient = ctx.createLinearGradient(x + 20, 0, x + width, 0);
    if (low) {
      gradient.addColorStop(0, '#e0523d');
      gradient.addColorStop(1, '#ff9a5c');
    } else {
      gradient.addColorStop(0, PALETTE.amberDeep);
      gradient.addColorStop(1, PALETTE.amberBright);
    }
    roundedRect(ctx, x + 20, y + 10, fillWidth, 11, 5.5);
    ctx.fillStyle = gradient;
    ctx.fill();
  }
}

/**
 * Draw the whole side panel for the current run. `meta` carries campaign
 * totals and flags: { totalScore, muted, screen }.
 */
export function drawPanel(ctx, run, meta, animTime) {
  const x = PANEL.x;
  const width = PANEL.width;
  const pad = 22;
  const innerX = x + pad;
  const innerWidth = width - pad * 2;

  // Panel background with a gold hairline on its left edge.
  const bg = ctx.createLinearGradient(x, 0, x + width, PANEL.height);
  bg.addColorStop(0, PALETTE.panelBg);
  bg.addColorStop(1, PALETTE.panelBgDeep);
  ctx.fillStyle = bg;
  ctx.fillRect(x, 0, width, PANEL.height);
  ctx.fillStyle = 'rgba(255,190,90,0.5)';
  ctx.fillRect(x, 0, 2, PANEL.height);
  ctx.fillStyle = 'rgba(255,190,90,0.12)';
  ctx.fillRect(x + 4, 0, 1, PANEL.height);

  // Title block.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = `700 30px ${FONTS.display}`;
  ctx.fillText('Lantern Labyrinth', innerX, 46);
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 13px ${FONTS.ui}`;
  ctx.fillText(`Level ${run.levelNumber} · ${run.definition.name}`, innerX, 72);
  ctx.textAlign = 'right';
  ctx.fillStyle = meta.muted ? PALETTE.danger : PALETTE.inkDim;
  ctx.font = `600 11px ${FONTS.ui}`;
  ctx.fillText(meta.muted ? 'muted (M)' : 'sound on (M)', x + width - pad, 46);
  ctx.textAlign = 'left';

  drawOilGauge(ctx, run, innerX, 92, innerWidth, animTime);

  // Timed and counted: clock, steps, score, fireflies — big and readable.
  const statY = 136;
  const gap = 10;
  const statWidth = (innerWidth - gap) / 2;
  drawStatBox(ctx, innerX, statY, statWidth, '⏱ Time', formatClock(run.elapsedSeconds));
  drawStatBox(ctx, innerX + statWidth + gap, statY, statWidth, 'Steps', String(run.steps));
  drawStatBox(ctx, innerX, statY + 76, statWidth, 'Score', String(meta.totalScore + run.score), PALETTE.amberBright);
  drawStatBox(
    ctx, innerX + statWidth + gap, statY + 76, statWidth, '✦ Fireflies',
    `${run.firefliesCollected}/${run.fireflies.length}`, PALETTE.firefly,
  );

  // The map that fills as you go — full panel width now.
  const mapLabelY = 308;
  drawLabel(ctx, 'Map — fills as you explore', innerX, mapLabelY);
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `600 12px ${FONTS.ui}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(exploredFraction(run) * 100)}% charted`, innerX + innerWidth, mapLabelY);
  ctx.textAlign = 'left';
  drawMinimap(ctx, run, innerX, mapLabelY + 12, innerWidth, 262);

  // Compass + legend row beneath the map.
  drawCompass(ctx, run, innerX + 38, 640, 34);
  const legend = [
    { colour: PALETTE.amberBright, text: 'you + gold trail' },
    { colour: PALETTE.exitGlow, text: 'exit gate ◆' },
    { colour: PALETTE.firefly, text: 'firefly +100' },
    { colour: PALETTE.amber, text: 'oil flask +14s' },
    { colour: PALETTE.wisp, text: 'wisp −7s oil' },
  ];
  ctx.textAlign = 'left';
  ctx.font = `600 12.5px ${FONTS.ui}`;
  legend.forEach((item, index) => {
    const ly = 606 + index * 20;
    ctx.fillStyle = item.colour;
    ctx.beginPath();
    ctx.arc(innerX + 96, ly - 4, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.inkDim;
    ctx.fillText(item.text, innerX + 108, ly);
  });

  // Controls reminder.
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.inkDim;
  ctx.font = `500 12.5px ${FONTS.ui}`;
  const controls = [
    'Move: WASD / arrows, or click a path',
    'Tab: big map · P: pause · R: restart',
    'Reach the glowing gate before the oil dies.',
  ];
  controls.forEach((line, index) => {
    ctx.fillText(line, innerX, 722 + index * 20);
  });

  // Seed footer.
  ctx.fillStyle = 'rgba(147,165,204,0.55)';
  ctx.font = `500 10.5px ${FONTS.ui}`;
  ctx.fillText(`seed ${meta.seed} · a new labyrinth every level`, innerX, 788);
}
