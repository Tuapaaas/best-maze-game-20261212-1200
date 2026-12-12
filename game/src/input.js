// Keyboard and mouse input for Lantern Labyrinth. Translates raw browser
// events into game intents: a held movement direction, discrete actions
// (pause, restart, mute, map, confirm) and clicks in logical stage
// coordinates. main.js decides what each intent means per screen.

import { STAGE } from './config.js';

const KEY_DIRECTIONS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

const KEY_ACTIONS = {
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Tab: 'map',
  Enter: 'confirm',
  Space: 'confirm',
  KeyN: 'confirm',
};

/**
 * Attach input listeners to the canvas and window.
 * handlers: { onDirectionPress(dir), onAction(action), onClick(x, y), onHover(x, y), onAnyGesture() }
 * Returns { heldDirection() } — the most recently pressed still-held key.
 */
export function attachInput(canvas, handlers) {
  const heldStack = [];

  const toStageCoords = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * STAGE.width,
      y: ((event.clientY - rect.top) / rect.height) * STAGE.height,
    };
  };

  window.addEventListener('keydown', (event) => {
    handlers.onAnyGesture?.();
    const direction = KEY_DIRECTIONS[event.code];
    if (direction) {
      event.preventDefault();
      if (!heldStack.includes(direction)) heldStack.push(direction);
      if (!event.repeat) handlers.onDirectionPress?.(direction);
      return;
    }
    const action = KEY_ACTIONS[event.code];
    if (action) {
      event.preventDefault();
      if (!event.repeat) handlers.onAction?.(action);
    }
  });

  window.addEventListener('keyup', (event) => {
    const direction = KEY_DIRECTIONS[event.code];
    if (!direction) return;
    const index = heldStack.indexOf(direction);
    if (index >= 0) heldStack.splice(index, 1);
  });

  window.addEventListener('blur', () => {
    heldStack.length = 0;
  });

  canvas.addEventListener('pointerdown', (event) => {
    handlers.onAnyGesture?.();
    const { x, y } = toStageCoords(event);
    handlers.onClick?.(x, y);
  });

  canvas.addEventListener('pointermove', (event) => {
    const { x, y } = toStageCoords(event);
    handlers.onHover?.(x, y);
  });

  return {
    heldDirection() {
      return heldStack.length > 0 ? heldStack[heldStack.length - 1] : null;
    },
  };
}

/** Is a point inside a button rectangle { x, y, width, height }? */
export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}
