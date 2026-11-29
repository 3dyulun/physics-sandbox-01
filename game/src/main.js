// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and help. Building
// happens on the canvas: the toolbar picks a tool, a click places a part, a drag draws
// a beam, the grab tool drags parts around, Shift-click pins one, right-click erases.
//
// ?seed=N fixes the random pattern. ?shot=motion|collapse|toolbar|result (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, FIELD, GRAVITY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BOMB, EVENT_BREAK, EVENT_GOAL, EVENT_POP } from './world.js';
import {
  ACTION_CLEAR, ACTION_CONFIRM, ACTION_DEMO, ACTION_GRAVITY, ACTION_HELP,
  ACTION_MUTE, ACTION_PAUSE, ACTION_WRECK, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_HELP, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const toolbar = document.getElementById('toolbar');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const input = createInput(canvas, toolbar);
  input.setTool(scene.tool);
  // The top bar is DOM, so a staged scene has to fill it in itself.
  const partsEl = document.getElementById('stat-parts');
  const heightEl = document.getElementById('stat-height');
  const scoreEl = document.getElementById('stat-score');
  if (partsEl) partsEl.textContent = String(world.state.parts);
  if (heightEl) heightEl.textContent = `${world.maxHeight().toFixed(1)} m`;
  if (scoreEl) scoreEl.textContent = String(world.state.score);
  let painted = 0;
  function paint() {
    renderer.draw({ world, screen: scene.screen, best: 0, ghost: scene.ghost, tool: scene.tool });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, toolbar);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let beamStart = null;
  let lastParts = -1;
  let lastScore = -1;
  let lastHeight = '';

  const partsEl = document.getElementById('stat-parts');
  const heightEl = document.getElementById('stat-height');
  const scoreEl = document.getElementById('stat-score');
  const soundButton = document.getElementById('btn-sound');

  function announce(message) {
    status.textContent = message;
  }

  function refreshStats() {
    const parts = world.state.parts;
    const score = world.state.score;
    const height = world.maxHeight().toFixed(1);
    if (parts !== lastParts) { partsEl.textContent = String(parts); lastParts = parts; }
    if (score !== lastScore) { scoreEl.textContent = String(score); lastScore = score; }
    if (height !== lastHeight) { heightEl.textContent = `${height} m`; lastHeight = height; }
  }

  function startGame() {
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Build something, then knock it down.');
  }

  function endGame() {
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
  }

  /** One pointer event, in field coordinates, while playing. */
  function handlePointer(event) {
    const field = renderer.toField(event.x, event.y);
    const x = field.x;
    const y = field.y;
    if (event.type === 'down' && event.button === 2) {
      const body = world.bodyAt(x, y, 60);
      if (body) { world.removeBody(body); audio.place(); }
      return;
    }
    if (event.type === 'down' && event.button !== 0) return;
    if (event.type === 'down') {
      audio.unlock();
      if (event.shift) {
        const pid = world.nearestParticle(x, y, 50);
        if (pid >= 0) {
          const pinned = world.pinParticle(pid);
          world.state.banner = pinned ? 'Pinned!' : 'Unpinned!';
          world.state.bannerUntil = world.state.elapsed + 1.2;
          audio.place();
        }
        return;
      }
      const tool = input.tool;
      if (tool === 'grab') {
        const pid = world.nearestParticle(x, y, 60);
        if (pid >= 0) {
          world.mouseJoint.particle = pid;
          world.mouseJoint.x = x;
          world.mouseJoint.y = y;
        }
        return;
      }
      if (tool === 'beam') {
        beamStart = { x, y };
        return;
      }
      if (tool === 'erase') {
        const body = world.bodyAt(x, y, 60);
        if (body) { world.removeBody(body); audio.place(); }
        return;
      }
      if (tool === 'block') world.spawnBlock(x, y, 52, 48);
      else if (tool === 'wheel') world.spawnWheel(x, y, 28);
      else if (tool === 'ball') world.spawnBall(x, y, 20);
      else if (tool === 'balloon') world.spawnBalloon(x, y);
      else if (tool === 'rocket') world.spawnRocket(x, y);
      else if (tool === 'bomb') world.spawnBomb(x, y);
      audio.place();
      return;
    }
    if (event.type === 'up') {
      if (beamStart) {
        const beam = world.spawnBeam(beamStart.x, beamStart.y, x, y);
        if (beam) audio.place();
        beamStart = null;
      }
      world.mouseJoint.particle = -1;
      return;
    }
    if (event.type === 'move' && world.mouseJoint.particle >= 0) {
      world.mouseJoint.x = x;
      world.mouseJoint.y = y;
    }
  }

  /** The placement ghost for the current tool and pointer. */
  function ghost() {
    if (screen !== SCREEN_PLAY || !input.pointerIn) return null;
    const field = renderer.toField(input.pointerX, input.pointerY);
    if (field.x < 0 || field.x > FIELD.width || field.y < 0 || field.y > FIELD.height) return null;
    if (beamStart) return { type: 'beam', ax: beamStart.x, ay: beamStart.y, bx: field.x, by: field.y };
    const tool = input.tool;
    if (tool === 'block') return { type: 'block', x: field.x, y: field.y };
    if (tool === 'wheel') return { type: 'wheel', x: field.x, y: field.y };
    if (tool === 'ball') return { type: 'ball', x: field.x, y: field.y };
    if (tool === 'balloon') return { type: 'balloon', x: field.x, y: field.y };
    if (tool === 'rocket') return { type: 'rocket', x: field.x, y: field.y };
    if (tool === 'bomb') return { type: 'bomb', x: field.x, y: field.y };
    return null;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_HELP)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_HELP && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      screen = SCREEN_HELP;
      announce('Help.');
    } else if (actions & ACTION_HELP && screen === SCREEN_HELP) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_CLEAR && screen === SCREEN_PLAY) {
      world.clearAll();
      world.state.banner = 'Cleared — a fresh sandbox.';
      world.state.bannerUntil = world.state.elapsed + 2;
    }
    if (actions & ACTION_DEMO && screen !== SCREEN_TITLE) {
      world.buildDemo();
      announce('Demo built.');
    }
    if (actions & ACTION_WRECK && screen !== SCREEN_TITLE) {
      world.buildWreckDemo();
      announce('Wrecking ball ready.');
    }
    if (actions & ACTION_GRAVITY && screen === SCREEN_PLAY) {
      const flipped = !world.state.gravityFlipped;
      world.state.gravityFlipped = flipped;
      world.phys.setGravity(flipped ? -GRAVITY : GRAVITY);
      world.state.banner = flipped ? 'Gravity flipped!' : 'Gravity normal.';
      world.state.bannerUntil = world.state.elapsed + 2;
    }
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      if (soundButton) soundButton.textContent = muted ? 'Sound off' : 'Sound on';
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP);
      return;
    }
    const events = world.step(STEP);
    if (events & EVENT_BREAK) audio.crack();
    if (events & EVENT_BOMB) audio.boom();
    if (events & EVENT_GOAL) audio.chime();
    if (events & EVENT_POP) audio.pop();
    if (world.state.lastImpact > 6) audio.thud(Math.min(1, world.state.lastImpact / 20));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Pointer events first: a click on the title screen starts the game.
    const pointerEvents = input.takePointerEvents();
    if (screen === SCREEN_TITLE) {
      for (const event of pointerEvents) {
        if (event.type === 'down' && event.button === 0) { startGame(); break; }
      }
      input.clearPointerEvents();
    } else if (screen === SCREEN_PLAY) {
      for (const event of pointerEvents) handlePointer(event);
    } else {
      input.clearPointerEvents();
      world.mouseJoint.particle = -1;
      beamStart = null;
    }
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    refreshStats();
    renderer.draw({ world, screen, best, ghost: ghost(), tool: input.tool });
  }

  function wireButtons() {
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => { audio.unlock(); fn(); });
    };
    on('btn-demo', () => { if (screen !== SCREEN_TITLE) { world.buildDemo(); announce('Demo built.'); } });
    on('btn-wreck', () => { if (screen !== SCREEN_TITLE) { world.buildWreckDemo(); announce('Wrecking ball ready.'); } });
    on('btn-pause', () => {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
    });
    on('btn-sound', () => {
      const muted = audio.toggleMute();
      if (soundButton) soundButton.textContent = muted ? 'Sound off' : 'Sound on';
    });
    on('btn-clear', () => {
      if (screen === SCREEN_PLAY) {
        world.clearAll();
        world.state.banner = 'Cleared — a fresh sandbox.';
        world.state.bannerUntil = world.state.elapsed + 2;
      }
    });
    on('btn-help', () => {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) { screen = SCREEN_HELP; announce('Help.'); }
      else if (screen === SCREEN_HELP) { screen = SCREEN_PLAY; announce('Playing.'); }
    });
  }

  // Leaving the tab pauses a running game rather than letting things fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  wireButtons();
  input.setTool('grab');
  announce('Tumbleworks. Click or press Space to start.');
  // A handle for play-testing: the world and the input, from a console or a driver.
  window.__tumbleworks = { world, input };
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
