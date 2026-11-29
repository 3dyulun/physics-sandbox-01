// The screenshot scenes behind ?shot=motion|collapse|toolbar|result. Each one plays
// the real rules forward from a fresh world for a fixed time (or until a condition is
// met), so the frame is what a short game really looks like and the same seed always
// gives the same frame. The toolbar is DOM, so it is visible in every shot; the scene
// also picks the tool the toolbar shows as active.

import { LEDGES, STEP } from './config.js';
import { SCREEN_PLAY } from './render.js';

/** Step the world forward for `seconds`, or until `until()` is true. */
function playFor(world, seconds, until) {
  const limit = Math.round(seconds / STEP);
  for (let i = 0; i < limit; i += 1) {
    world.step(STEP);
    if (until && until()) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw, the tool the toolbar
 * should show, and the placement ghost to draw (a beam being placed, in the toolbar
 * scene). Any other name stages the motion scene.
 */
export function stageShot(name, world) {
  if (name === 'collapse') {
    world.reset();
    world.buildWreckDemo();
    const ball = () => world.phys.particles[world.wreckBall];
    playFor(world, 3.5, () => ball() && ball().x > 660);
    playFor(world, 0.2);
    return { screen: SCREEN_PLAY, tool: 'grab', ghost: null, best: 0 };
  }
  if (name === 'toolbar') {
    world.reset();
    world.clearAll();
    world.buildHalfBridge();
    playFor(world, 0.5);
    return {
      screen: SCREEN_PLAY,
      tool: 'beam',
      ghost: { type: 'beam', ax: 560, ay: LEDGES[0].y - 8, bx: 820, by: LEDGES[0].y - 8 },
      best: 0,
    };
  }
  if (name === 'result') {
    world.reset();
    world.buildBridgeResult();
    const ball = () => {
      for (const body of world.phys.bodies) {
        if (body.alive && body.kind === 'ball') return world.bodyCenter(body);
      }
      return { x: 0, y: 0 };
    };
    playFor(world, 3, () => ball().x > 650);
    return { screen: SCREEN_PLAY, tool: 'grab', ghost: null, best: 0 };
  }
  // motion: the demo scene, with a few balls dropped from the sky for good measure.
  // They fall clear of the tower, so the tower stands while the balls roll around it.
  world.reset();
  world.spawnBall(150, 200, 22);
  world.spawnBall(700, 250, 18);
  world.spawnBall(1100, 150, 24);
  playFor(world, 5);
  return { screen: SCREEN_PLAY, tool: 'grab', ghost: null, best: 0 };
}
