// Keyboard and pointer input for the sandbox. Keys 1-9 pick tools; Space starts and
// pauses; G flips gravity; C clears; D builds the demo; W wrecks it; H shows help;
// M mutes. Pointer presses are queued as events the loop drains once a frame, so a
// click that starts the game never also places a part, and a press between two frames
// is never lost. The toolbar's own buttons pick tools; the canvas handles the rest.

import { TOOLS } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CLEAR = 4;
export const ACTION_DEMO = 8;
export const ACTION_WRECK = 16;
export const ACTION_GRAVITY = 32;
export const ACTION_HELP = 64;
export const ACTION_MUTE = 128;

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas, toolbar) {
  let tool = 'grab';
  let actions = 0;
  const pointerQueue = [];
  let pointerX = 0;
  let pointerY = 0;
  let pointerIn = false;
  let mouseHeld = false;

  function setTool(next) {
    if (!TOOLS.some((t) => t.id === next)) return;
    tool = next;
    for (const button of toolbar.querySelectorAll('button[data-tool]')) {
      button.classList.toggle('active', button.dataset.tool === next);
    }
    const def = TOOLS.find((t) => t.id === next);
    const hint = document.getElementById('tool-hint');
    if (def && hint) hint.textContent = `${def.label} — ${def.hint}`;
  }

  window.addEventListener('keydown', (event) => {
    const toolDef = TOOLS.find((t) => t.key === event.key);
    if (toolDef) {
      setTool(toolDef.id);
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyC') actions |= ACTION_CLEAR;
    else if (event.code === 'KeyD') actions |= ACTION_DEMO;
    else if (event.code === 'KeyW') actions |= ACTION_WRECK;
    else if (event.code === 'KeyG') actions |= ACTION_GRAVITY;
    else if (event.code === 'KeyH') actions |= ACTION_HELP;
    else if (event.code === 'KeyM') actions |= ACTION_MUTE;
    else return;
    event.preventDefault();
  });
  window.addEventListener('blur', () => {
    mouseHeld = false;
  });

  toolbar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tool]');
    if (button) setTool(button.dataset.tool);
  });

  function pos(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const p = pos(event);
    pointerX = p.x;
    pointerY = p.y;
    pointerIn = true;
    mouseHeld = true;
    pointerQueue.push({ type: 'down', x: p.x, y: p.y, button: event.button, shift: event.shiftKey });
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = pos(event);
    pointerX = p.x;
    pointerY = p.y;
    pointerIn = true;
    pointerQueue.push({ type: 'move', x: p.x, y: p.y, button: -1, shift: event.shiftKey });
  });
  canvas.addEventListener('pointerup', (event) => {
    const p = pos(event);
    pointerX = p.x;
    pointerY = p.y;
    mouseHeld = false;
    pointerQueue.push({ type: 'up', x: p.x, y: p.y, button: event.button, shift: event.shiftKey });
  });
  canvas.addEventListener('pointerleave', () => {
    pointerIn = false;
    mouseHeld = false;
    pointerQueue.push({ type: 'leave', x: pointerX, y: pointerY, button: -1, shift: false });
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    get tool() { return tool; },
    setTool,
    get pointerX() { return pointerX; },
    get pointerY() { return pointerY; },
    get pointerIn() { return pointerIn; },
    get mouseHeld() { return mouseHeld; },
    /** The one-shot key presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The pointer events since the last call, in order; drains the queue. */
    takePointerEvents() {
      const taken = pointerQueue.splice(0, pointerQueue.length);
      return taken;
    },
    clearPointerEvents() {
      pointerQueue.length = 0;
    },
  };
}
