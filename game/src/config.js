// Lantern Labyrinth — shared configuration: stage geometry, the dusk palette,
// level definitions and tuning constants every other module reads.

/** Logical stage size. The canvas scales to fit the window, keeping this aspect. */
export const STAGE = { width: 1280, height: 800 };

/** The maze viewport occupies the left of the stage; the HUD panel the right. */
export const VIEW = { x: 0, y: 0, width: 896, height: 800 };
export const PANEL = { x: 896, y: 0, width: 384, height: 800 };

/** World units: one maze cell is one unit; the camera renders TILE px per cell. */
export const TILE = 42;

/** Player glide speed in cells per second, and wisp patrol speed. */
export const PLAYER_SPEED = 5.4;
export const WISP_SPEED = 1.55;

/** How far (in cells) the lantern reveals the map around the player. */
export const REVEAL_RADIUS = 2.35;

/** Seconds of oil an oil flask restores, and seconds a wisp touch burns away. */
export const OIL_FLASK_SECONDS = 14;
export const WISP_OIL_PENALTY = 7;

/** Score values. */
export const SCORE = { firefly: 100, oilFlask: 25, oilSecondBonus: 10, stepParBonus: 5 };

/**
 * The dusk palette: deep indigo night, teal hedge-stone walls, warm amber
 * lantern light, emerald exit glow. Every colour the renderer uses is named
 * here so the whole game stays in one cohesive family.
 */
export const PALETTE = {
  night: '#070b1d',
  nightDeep: '#0a1130',
  floorA: '#2e4d7d',
  floorB: '#27436e',
  floorSpeck: 'rgba(170,200,240,0.14)',
  pathWear: 'rgba(255,205,130,0.07)',
  wallBody: '#27755c',
  wallBodyDark: '#14453a',
  wallTop: '#47a87c',
  wallTopLight: '#74d8a4',
  wallEdge: 'rgba(190,255,215,0.20)',
  moss: 'rgba(140,235,175,0.32)',
  stone: 'rgba(170,200,215,0.16)',
  amber: '#ffb84d',
  amberBright: '#ffd98a',
  amberDeep: '#e07f2e',
  firefly: '#ffe9a3',
  exitGlow: '#5ff2c0',
  exitDeep: '#0f7a5c',
  wisp: '#b79cff',
  wispDeep: '#6a4fd0',
  cloak: '#c94f3d',
  cloakDark: '#8f3226',
  skin: '#f2c79b',
  panelBg: '#101a38',
  panelBgDeep: '#0b1229',
  panelBorder: 'rgba(255,190,90,0.35)',
  parchment: '#f4e3bb',
  parchmentDim: '#c9b48a',
  ink: '#eaf0ff',
  inkDim: '#93a5cc',
  danger: '#ff7a6b',
  mapFloor: '#35598c',
  mapWall: '#6fd3a0',
  mapUnexplored: '#16264c',
};

/** Font stacks — system fonts only, so the game loads nothing from the network. */
export const FONTS = {
  display: 'Georgia, "Times New Roman", serif',
  ui: '"Segoe UI", system-ui, -apple-system, sans-serif',
};

/**
 * Level table: each labyrinth grows, the night deepens (lantern radius
 * shrinks), wisps multiply and the oil budget tightens relative to size.
 * Levels past the table keep scaling from the last row's formula.
 */
export const LEVELS = [
  { name: 'The Hedge Gate', cols: 17, rows: 15, oilSeconds: 90, fireflies: 12, oilFlasks: 3, wisps: 0, lanternRadius: 430 },
  { name: 'Firefly Hollow', cols: 21, rows: 17, oilSeconds: 105, fireflies: 16, oilFlasks: 4, wisps: 1, lanternRadius: 410 },
  { name: 'The Sunken Court', cols: 25, rows: 19, oilSeconds: 120, fireflies: 20, oilFlasks: 4, wisps: 2, lanternRadius: 390 },
  { name: 'Wispwood', cols: 29, rows: 21, oilSeconds: 135, fireflies: 24, oilFlasks: 5, wisps: 3, lanternRadius: 365 },
  { name: 'The Midnight Deep', cols: 33, rows: 23, oilSeconds: 150, fireflies: 28, oilFlasks: 6, wisps: 4, lanternRadius: 345 },
];

/** Level definition for a 1-based level number, scaling past the table. */
export function levelDefinition(levelNumber) {
  if (levelNumber <= LEVELS.length) return LEVELS[levelNumber - 1];
  const extra = levelNumber - LEVELS.length;
  const last = LEVELS[LEVELS.length - 1];
  return {
    name: `The Midnight Deep ${extra + 1}`,
    cols: last.cols + extra * 4,
    rows: last.rows + extra * 2,
    oilSeconds: last.oilSeconds + extra * 15,
    fireflies: last.fireflies + extra * 4,
    oilFlasks: last.oilFlasks + extra,
    wisps: last.wisps + extra,
    lanternRadius: Math.max(240, last.lanternRadius - extra * 10),
  };
}

/** Format a duration in seconds as m:ss.t for the HUD timer. */
export function formatClock(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
}
