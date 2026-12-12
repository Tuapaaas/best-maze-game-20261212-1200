// Procedural labyrinth generation and pathfinding.
//
// A maze is a grid of cells; each cell records which of its four walls stand.
// Generation is a recursive backtracker (depth-first carving) followed by a
// light "braiding" pass that knocks through a few extra walls so the maze
// has loops to escape wisps through, instead of only dead ends. The exit is
// placed on the cell farthest (by walking distance) from the entrance, so
// every run is a real journey across the whole labyrinth.

/** The four compass directions, with wall keys and opposite keys. */
export const DIRECTIONS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export const DIRECTION_BY_NAME = Object.fromEntries(DIRECTIONS.map((d) => [d.name, d]));

/** Create one maze cell with all four walls standing. */
function createCell(col, row) {
  return { col, row, walls: { n: true, e: true, s: true, w: true }, visited: false };
}

/**
 * Generate a maze of cols × rows cells using the supplied seeded random.
 * Returns { cols, rows, cells, start, exit } where cells is row-major and
 * start/exit are { col, row }.
 */
export function generateMaze(cols, rows, random) {
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) cells.push(createCell(col, row));
  }
  const at = (col, row) => (col < 0 || row < 0 || col >= cols || row >= rows ? null : cells[row * cols + col]);

  // Recursive backtracker: carve a spanning tree of passages.
  const stack = [at(0, rows - 1)];
  stack[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const unvisited = DIRECTIONS
      .map((dir) => ({ dir, cell: at(current.col + dir.dx, current.row + dir.dy) }))
      .filter((option) => option.cell && !option.cell.visited);
    if (unvisited.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, cell: next } = random.pick(unvisited);
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  // Braiding: remove a few interior walls to create loops (~7% of cells).
  const braidCount = Math.floor(cols * rows * 0.07);
  for (let i = 0; i < braidCount; i++) {
    const cell = random.pick(cells);
    const dir = random.pick(DIRECTIONS);
    const neighbour = at(cell.col + dir.dx, cell.row + dir.dy);
    if (neighbour && cell.walls[dir.wall]) {
      cell.walls[dir.wall] = false;
      neighbour.walls[dir.opposite] = false;
    }
  }

  const start = { col: 0, row: rows - 1 };
  const distances = walkingDistances(cells, cols, rows, start);
  let exit = start;
  let farthest = -1;
  for (const cell of cells) {
    const distance = distances[cell.row * cols + cell.col];
    if (distance > farthest) {
      farthest = distance;
      exit = { col: cell.col, row: cell.row };
    }
  }

  return { cols, rows, cells, start, exit, solutionLength: farthest };
}

/** Look up a cell, or null outside the grid. */
export function cellAt(maze, col, row) {
  if (col < 0 || row < 0 || col >= maze.cols || row >= maze.rows) return null;
  return maze.cells[row * maze.cols + col];
}

/** Open neighbours of a cell: [{ dir, col, row }] for each missing wall. */
export function openNeighbours(maze, col, row) {
  const cell = cellAt(maze, col, row);
  if (!cell) return [];
  const result = [];
  for (const dir of DIRECTIONS) {
    if (!cell.walls[dir.wall]) result.push({ dir, col: col + dir.dx, row: row + dir.dy });
  }
  return result;
}

/** Can the player step from (col,row) in the named direction? */
export function canStep(maze, col, row, directionName) {
  const cell = cellAt(maze, col, row);
  const dir = DIRECTION_BY_NAME[directionName];
  return Boolean(cell && dir && !cell.walls[dir.wall]);
}

/** Breadth-first walking distances from a start cell; -1 when unreachable. */
export function walkingDistances(cells, cols, rows, start) {
  const distances = new Array(cols * rows).fill(-1);
  const queue = [start];
  distances[start.row * cols + start.col] = 0;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const cell = cells[current.row * cols + current.col];
    for (const dir of DIRECTIONS) {
      if (cell.walls[dir.wall]) continue;
      const nc = current.col + dir.dx;
      const nr = current.row + dir.dy;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (distances[nr * cols + nc] !== -1) continue;
      distances[nr * cols + nc] = distances[current.row * cols + current.col] + 1;
      queue.push({ col: nc, row: nr });
    }
  }
  return distances;
}

/**
 * Shortest path between two cells as a list of direction names, or null.
 * Powers click-to-move, wisp patrols and the screenshot auto-exploration.
 */
export function findPath(maze, from, to) {
  if (from.col === to.col && from.row === to.row) return [];
  const cameFrom = new Map();
  const key = (col, row) => row * maze.cols + col;
  const queue = [{ col: from.col, row: from.row }];
  cameFrom.set(key(from.col, from.row), null);
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const step of openNeighbours(maze, current.col, current.row)) {
      const k = key(step.col, step.row);
      if (cameFrom.has(k)) continue;
      cameFrom.set(k, { prev: current, dirName: step.dir.name });
      if (step.col === to.col && step.row === to.row) {
        const path = [];
        let cursor = { col: to.col, row: to.row };
        while (cameFrom.get(key(cursor.col, cursor.row))) {
          const link = cameFrom.get(key(cursor.col, cursor.row));
          path.unshift(link.dirName);
          cursor = link.prev;
        }
        return path;
      }
      queue.push({ col: step.col, row: step.row });
    }
  }
  return null;
}
