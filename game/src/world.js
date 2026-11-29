// The sandbox itself: what the player builds, the demo scenes, the goal ring, the
// score and the little effects (dust, sparks, explosions) that make a collapse fun.
// The physics lives in physics.js; this file only knows how to put parts together.

import { FIELD, GOAL, LEDGES } from './config.js';
import { createPhysics, makeConstraint, makeParticle } from './physics.js';

export const EVENT_GOAL = 1;
export const EVENT_BREAK = 2;
export const EVENT_BOMB = 4;
export const EVENT_POP = 8;

/** A body is one thing the player placed: a block, a beam, a wheel, a ball, a balloon... */
function bodyKind(body) {
  return body.kind;
}

export function createWorld(random) {
  const phys = createPhysics();
  const state = {
    score: 0,
    parts: 0,
    goals: 0,
    best: 0,
    elapsed: 0,
    gravityFlipped: false,
    paused: false,
    banner: '',
    bannerUntil: 0,
    goalLitUntil: 0,
  };
  // Render-only sparks: {x, y, vx, vy, life, maxLife, color, size}.
  const sparks = [];
  // Bombs waiting to go off: {bodyId, fuse}.
  const bombs = [];
  // The wrecking ball's rope constraint, when the demo crane is up.
  let wreckRope = -1;
  let wreckBall = -1;

  function addSparks(x, y, count, color, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const v = (0.3 + random() * 0.7) * speed;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0.5 + random() * 0.5, maxLife: 1, color, size: 2 + random() * 3 });
    }
    if (sparks.length > 400) sparks.splice(0, sparks.length - 400);
  }

  function dust(x, y, count) {
    addSparks(x, y, count, '#cbb98f', 60);
  }

  function bodyCenter(body) {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const pid of body.particles) {
      const p = phys.particles[pid];
      if (p.invMass === 0 && p.x < -100) continue;
      x += p.x;
      y += p.y;
      n += 1;
    }
    return n === 0 ? { x: 0, y: 0 } : { x: x / n, y: y / n };
  }

  function bodySpeed(body) {
    let s = 0;
    for (const pid of body.particles) s = Math.max(s, phys.speedOf(phys.particles[pid]));
    return s;
  }

  function spawnBlock(x, y, w, h) {
    const hw = w / 2;
    const hh = h / 2;
    const r = 7;
    const ids = [
      phys.addParticle(makeParticle(x - hw, y - hh, r, 1, 'block')),
      phys.addParticle(makeParticle(x + hw, y - hh, r, 1, 'block')),
      phys.addParticle(makeParticle(x + hw, y + hh, r, 1, 'block')),
      phys.addParticle(makeParticle(x - hw, y + hh, r, 1, 'block')),
    ];
    const d = (a, b) => Math.hypot(phys.particles[b].x - phys.particles[a].x, phys.particles[b].y - phys.particles[a].y);
    const cids = [
      phys.addConstraint(makeConstraint(ids[0], ids[1], d(ids[0], ids[1]), 'rod', 0.35)),
      phys.addConstraint(makeConstraint(ids[1], ids[2], d(ids[1], ids[2]), 'rod', 0.35)),
      phys.addConstraint(makeConstraint(ids[2], ids[3], d(ids[2], ids[3]), 'rod', 0.35)),
      phys.addConstraint(makeConstraint(ids[3], ids[0], d(ids[3], ids[0]), 'rod', 0.35)),
      phys.addConstraint(makeConstraint(ids[0], ids[2], d(ids[0], ids[2]), 'rod', 0.35)),
      phys.addConstraint(makeConstraint(ids[1], ids[3], d(ids[1], ids[3]), 'rod', 0.35)),
    ];
    const body = phys.addBody('block', '#b07a45', ids, cids, { w, h });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function spawnBeam(ax, ay, bx, by) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 24) return null;
    const a = phys.addParticle(makeParticle(ax, ay, 6, 1, 'beam'));
    const b = phys.addParticle(makeParticle(bx, by, 6, 1, 'beam'));
    const cid = phys.addConstraint(makeConstraint(a, b, len, 'rod', 0.25));
    const body = phys.addBody('beam', '#b07a45', [a, b], [cid], { len });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function spawnWheel(x, y, r) {
    const hub = phys.addParticle(makeParticle(x, y, 6, 1, 'wheel'));
    const rim = [];
    const N = 8;
    for (let i = 0; i < N; i += 1) {
      const a = (i / N) * Math.PI * 2;
      rim.push(phys.addParticle(makeParticle(x + Math.cos(a) * r, y + Math.sin(a) * r, 5, 1, 'wheel')));
    }
    const cids = [];
    for (let i = 0; i < N; i += 1) {
      cids.push(phys.addConstraint(makeConstraint(hub, rim[i], r, 'rod', 0.4)));
      cids.push(phys.addConstraint(makeConstraint(rim[i], rim[(i + 1) % N], 2 * r * Math.sin(Math.PI / N), 'rod', 0.4)));
    }
    const body = phys.addBody('wheel', '#23262b', [hub, ...rim], cids, { r });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function spawnBall(x, y, r) {
    const id = phys.addParticle(makeParticle(x, y, r, 1, 'ball'));
    const body = phys.addBody('ball', random() < 0.5 ? '#e5534b' : '#4fc3f7', [id], [], { r });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  /** A balloon lifts whatever it is tied to; tied to nothing, it just floats away. */
  function spawnBalloon(x, y) {
    // A low inverse mass (heavy in the solver's eyes) so the rope hauls the
    // load up instead of dragging the balloon down onto it.
    const id = phys.addParticle(makeParticle(x, y, 16, 0.1, 'balloon'));
    const p = phys.particles[id];
    p.lift = 12000;
    const cids = [];
    // Tie to the nearest body particle within reach, so a balloon lifts a real part.
    let best = -1;
    let bestD = 170;
    for (let i = 0; i < phys.particles.length; i += 1) {
      const q = phys.particles[i];
      if (q.body === -1 || q.invMass === 0 || i === id) continue;
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      const d = Math.hypot(phys.particles[best].x - x, phys.particles[best].y - y);
      cids.push(phys.addConstraint(makeConstraint(id, best, Math.max(d, 40), 'rope', 0)));
    }
    const body = phys.addBody('balloon', random() < 0.5 ? '#f2c94c' : '#ef6c9e', [id], cids, {});
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function spawnRocket(x, y) {
    const a = phys.addParticle(makeParticle(x - 10, y + 14, 6, 1, 'rocket'));
    const b = phys.addParticle(makeParticle(x + 10, y + 14, 6, 1, 'rocket'));
    const c = phys.addParticle(makeParticle(x, y - 18, 6, 1, 'rocket'));
    for (const pid of [a, b, c]) {
      const p = phys.particles[pid];
      p.thrust = 2600;
      p.thrustX = 0;
      p.thrustY = -1;
    }
    const d = (u, v) => Math.hypot(phys.particles[v].x - phys.particles[u].x, phys.particles[v].y - phys.particles[u].y);
    const cids = [
      phys.addConstraint(makeConstraint(a, b, d(a, b), 'rod', 0.4)),
      phys.addConstraint(makeConstraint(b, c, d(b, c), 'rod', 0.4)),
      phys.addConstraint(makeConstraint(c, a, d(c, a), 'rod', 0.4)),
    ];
    const body = phys.addBody('rocket', '#c8ccd4', [a, b, c], cids, { lit: true });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function spawnBomb(x, y) {
    const id = phys.addParticle(makeParticle(x, y, 14, 1, 'bomb'));
    const body = phys.addBody('bomb', '#1a1c20', [id], [], { fuse: 1.2 });
    bombs.push({ bodyId: body.id, fuse: 1.2 });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function explode(body, events) {
    const c = bodyCenter(body);
    const R = 260;
    for (const p of phys.particles) {
      if (p.invMass === 0) continue;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < R) {
        const kick = (1 - d / R) * 900;
        p.px -= (dx / d) * kick * (1 / 60);
        p.py -= (dy / d) * kick * (1 / 60);
      }
    }
    addSparks(c.x, c.y, 60, '#ff9d2e', 420);
    addSparks(c.x, c.y, 30, '#5a5f6b', 240);
    events |= EVENT_BOMB;
    removeBody(body);
    return events;
  }

  function removeBody(body) {
    phys.removeBody(body);
    state.parts = Math.max(0, state.parts - 1);
  }

  function pinParticle(pid) {
    const p = phys.particles[pid];
    if (!p) return false;
    p.fixed = !p.fixed;
    p.invMass = p.fixed ? 0 : 1;
    return p.fixed;
  }

  function nearestParticle(x, y, maxD) {
    let best = -1;
    let bestD = maxD;
    for (let i = 0; i < phys.particles.length; i += 1) {
      const p = phys.particles[i];
      if (p.invMass === 0 && p.x < -100) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function bodyAt(x, y, maxD) {
    const pid = nearestParticle(x, y, maxD);
    if (pid < 0) return null;
    const p = phys.particles[pid];
    if (p.body < 0) return null;
    return phys.bodies.find((b) => b.id === p.body && b.alive) ?? null;
  }

  /** The tallest thing standing, in metres above the floor (1 m = 100 px). */
  function maxHeight() {
    let top = FIELD.groundY;
    for (const p of phys.particles) {
      if (p.invMass === 0 && p.x < -100) continue;
      if (p.y < top) top = p.y;
    }
    return Math.max(0, (FIELD.groundY - top) / 100);
  }

  function clearAll() {
    for (const body of [...phys.bodies]) {
      if (body.alive && body.kind !== 'ledge') removeBody(body);
    }
    bombs.length = 0;
    wreckRope = -1;
    wreckBall = -1;
    state.parts = 0;
    state.score = 0;
    state.goals = 0;
    state.banner = '';
  }

  /** Static ledges, so the bridge challenge has something to stand on. */
  function buildLedges() {
    for (const L of LEDGES) {
      const ids = [
        phys.addParticle(makeParticle(L.x, L.y, 4, 0, 'ledge')),
        phys.addParticle(makeParticle(L.x + L.w, L.y, 4, 0, 'ledge')),
        phys.addParticle(makeParticle(L.x + L.w, L.y + L.h, 4, 0, 'ledge')),
        phys.addParticle(makeParticle(L.x, L.y + L.h, 4, 0, 'ledge')),
      ];
      const d = (a, b) => Math.hypot(phys.particles[b].x - phys.particles[a].x, phys.particles[b].y - phys.particles[a].y);
      const cids = [
        phys.addConstraint(makeConstraint(ids[0], ids[1], d(ids[0], ids[1]), 'rod', 0)),
        phys.addConstraint(makeConstraint(ids[1], ids[2], d(ids[1], ids[2]), 'rod', 0)),
        phys.addConstraint(makeConstraint(ids[2], ids[3], d(ids[2], ids[3]), 'rod', 0)),
        phys.addConstraint(makeConstraint(ids[3], ids[0], d(ids[3], ids[0]), 'rod', 0)),
        phys.addConstraint(makeConstraint(ids[0], ids[2], d(ids[0], ids[2]), 'rod', 0)),
      ];
      phys.addBody('ledge', '#6b7280', ids, cids, { w: L.w, h: L.h });
    }
  }

  /** A starter scene, so the sandbox is alive the moment it opens. */
  function buildDemo() {
    clearAll();
    // A tower of blocks, centre-left: three straight columns, so every block
    // rests squarely on the one below it. An interlocked offset stack tips its
    // outer blocks off, because their outer corners hang in the air. The columns
    // stand 70 px apart, a hair wider than the blocks, so neighbours do not shove
    // each other sideways while the tower settles. Rows sit at groundY - 31, the
    // block's half-height plus its corner radius, so the bottom row spawns
    // already resting on the floor instead of sinking into it and shoving the
    // row above upward on the rebound.
    const tx = 430;
    for (let row = 0; row < 4; row += 1) {
      const y = FIELD.groundY - 31 - row * 62;
      for (let i = 0; i < 3; i += 1) {
        spawnBlock(tx + (i - 1) * 70, y, 52, 48);
      }
    }
    // A balloon cart on the right: a wheel, a block beside it on the floor, and
    // a balloon tied on. The block stands on the floor, not on the wheel: a block
    // perched on the wheel will not lift off it, the wheel holds it down.
    spawnWheel(1010, FIELD.groundY - 30, 28);
    const cart = spawnBlock(920, FIELD.groundY - 31, 64, 44);
    void cart;
    spawnBalloon(920, FIELD.groundY - 131);
    // A few loose balls to roll around, clear of the tower and the ledges: a ball
    // dropped onto the left ledge rolls off it and into the tower's base.
    spawnBall(600, 250, 22);
    spawnBall(760, 180, 18);
    spawnBall(920, 120, 24);
    state.banner = 'Build something — then knock it down!';
    state.bannerUntil = 6;
  }

  /** A truss bridge: two chords, verticals and diagonals, so joints are shared
   *  particles and the walkway holds a rolling ball. `xs` are the main joint x
   *  positions; each chord is subdivided to about 64 px between joints, so a ball
   *  rolling on the deck always has a joint under it. */
  function spawnTruss(xs, yTop, yBottom) {
    const topPts = [];
    const botPts = [];
    for (let i = 0; i < xs.length - 1; i += 1) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      const n = Math.max(1, Math.round((x1 - x0) / 64));
      for (let j = 0; j < n; j += 1) {
        const x = x0 + ((x1 - x0) * j) / n;
        topPts.push([x, yTop]);
        botPts.push([x, yBottom]);
      }
    }
    topPts.push([xs[xs.length - 1], yTop]);
    botPts.push([xs[xs.length - 1], yBottom]);
    const top = topPts.map(([x, y]) => phys.addParticle(makeParticle(x, y, 2, 1, 'beam')));
    const bottom = botPts.map(([x, y]) => phys.addParticle(makeParticle(x, y, 2, 1, 'beam')));
    const cids = [];
    const rod = (a, b) => {
      const d = Math.hypot(phys.particles[b].x - phys.particles[a].x, phys.particles[b].y - phys.particles[a].y);
      cids.push(phys.addConstraint(makeConstraint(a, b, d, 'rod', 0.3)));
    };
    for (let i = 0; i < top.length - 1; i += 1) {
      rod(top[i], top[i + 1]);
      rod(bottom[i], bottom[i + 1]);
    }
    // Verticals and diagonals only at the main joints, so the deck reads as a truss.
    const mainTop = [];
    const mainBot = [];
    for (let i = 0; i < xs.length; i += 1) {
      mainTop.push(top[topPts.findIndex(([x]) => x === xs[i])]);
      mainBot.push(bottom[botPts.findIndex(([x]) => x === xs[i])]);
    }
    for (let i = 0; i < xs.length; i += 1) rod(mainTop[i], mainBot[i]);
    for (let i = 0; i < xs.length - 1; i += 1) rod(mainTop[i], mainBot[i + 1]);
    const all = [...top, ...bottom];
    const body = phys.addBody('truss', '#b07a45', all, cids, { xs, yTop, yBottom });
    state.parts += 1;
    state.score += 2;
    return body;
  }

  function pinTrussEnds(body) {
    for (const pid of body.particles) {
      const p = phys.particles[pid];
      if (p.x <= 305 || p.x >= 975) { p.fixed = true; p.invMass = 0; }
    }
  }

  /** A tall tower plus a wrecking ball on a rope, ready to swing. */
  function buildWreckDemo() {
    clearAll();
    const tx = 760;
    for (let row = 0; row < 6; row += 1) {
      const y = FIELD.groundY - 31 - row * 62;
      for (let i = 0; i < 3; i += 1) {
        spawnBlock(tx + (i - 1) * 70, y, 52, 48);
      }
    }
    // The crane: a beam with both ends pinned as a fixed arm at y = 260, the rope
    // hanging from its tip at (560, 260) down to the heavy ball at (560, 498).
    // The ball's arc crosses the tower's left face at about y = 450.
    const beam = spawnBeam(300, 260, 560, 260);
    for (const pid of beam.particles) {
      const p = phys.particles[pid];
      p.fixed = true;
      p.invMass = 0;
    }
    const ball = spawnBall(560, 498, 34);
    const bp = phys.particles[ball.particles[0]];
    bp.invMass = 0.6;
    wreckRope = phys.addConstraint(makeConstraint(beam.particles[1], ball.particles[0], 238, 'rope', 0));
    wreckBall = ball.particles[0];
    // A gentle shove toward the tower (px behind x = velocity to the right).
    bp.px = bp.x - 8;
    state.banner = 'Wrecking ball incoming!';
    state.bannerUntil = 4;
  }

  /** A finished bridge across the gap, with a ball rolling over it toward the goal ring. */
  function buildBridgeResult() {
    clearAll();
    const truss = spawnTruss([300, 560, 820, 980], LEDGES[0].y - 8, LEDGES[0].y + 18);
    pinTrussEnds(truss);
    // The ball, already rolling across the top chord.
    const ball = spawnBall(420, LEDGES[0].y - 48, 20);
    const bp = phys.particles[ball.particles[0]];
    bp.px = bp.x - 9;
    state.banner = 'The bridge held!';
    state.bannerUntil = 999;
  }

  /** Half a bridge, for the toolbar scene: the next beam is about to be placed. */
  function buildHalfBridge() {
    clearAll();
    const truss = spawnTruss([300, 560], LEDGES[0].y - 8, LEDGES[0].y + 18);
    pinTrussEnds(truss);
    // The free end is pinned too: a half-built span is held while the next beam
    // goes on, instead of drooping to the ground like a cantilever.
    for (const pid of truss.particles) {
      const p = phys.particles[pid];
      if (p.x >= 555) { p.fixed = true; p.invMass = 0; }
    }
    return truss;
  }

  function step(dt) {
    state.elapsed += dt;
    let events = 0;
    const ev = { impact: 0, onBreak: (c) => { events |= EVENT_BREAK; } };
    phys.step(dt, ev, mouseJoint);
    state.lastImpact = ev.impact;
    // Bombs tick down, then go off.
    for (let i = bombs.length - 1; i >= 0; i -= 1) {
      const bomb = bombs[i];
      bomb.fuse -= dt;
      if (bomb.fuse <= 0) {
        const body = phys.bodies.find((b) => b.id === bomb.bodyId && b.alive);
        if (body) events = explode(body, events);
        bombs.splice(i, 1);
      }
    }
    // Balloons pop if they are dragged hard into something, or leave the top.
    for (const body of phys.bodies) {
      if (!body.alive || body.kind !== 'balloon') continue;
      const p = phys.particles[body.particles[0]];
      if (p.y < 30) {
        addSparks(p.x, p.y, 14, '#ef6c9e', 160);
        events |= EVENT_POP;
        removeBody(body);
      }
    }
    // A ball in the goal ring scores.
    if (state.elapsed > state.goalLitUntil + 1.5) {
      for (const body of phys.bodies) {
        if (!body.alive || body.kind !== 'ball') continue;
        const c = bodyCenter(body);
        if (Math.hypot(c.x - GOAL.x, c.y - GOAL.y) < GOAL.r) {
          state.goals += 1;
          state.score += 100;
          state.goalLitUntil = state.elapsed;
          state.banner = 'Goal! +100';
          state.bannerUntil = state.elapsed + 2.5;
          events |= EVENT_GOAL;
          break;
        }
      }
    }
    // Dust where things hit hard (impacts are px per step; a long fall is ~20).
    if (ev.impact > 12) {
      for (const p of phys.particles) {
        if (p.invMass !== 0 && Math.abs(p.y + p.r - FIELD.groundY) < 4 && phys.speedOf(p) > 60) {
          dust(p.x, FIELD.groundY - 4, 3);
          break;
        }
      }
    }
    // Sparks age out.
    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const s = sparks[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 300 * dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }
    if (state.banner && state.elapsed > state.bannerUntil) state.banner = '';
    return events;
  }

  const mouseJoint = { particle: -1, x: 0, y: 0 };

  function reset() {
    for (const body of [...phys.bodies]) {
      if (body.alive) phys.removeBody(body);
    }
    sparks.length = 0;
    bombs.length = 0;
    wreckRope = -1;
    wreckBall = -1;
    state.score = 0;
    state.parts = 0;
    state.goals = 0;
    state.elapsed = 0;
    state.banner = '';
    state.bannerUntil = 0;
    state.goalLitUntil = 0;
    buildLedges();
    buildDemo();
  }

  buildLedges();
  buildDemo();

  return {
    phys, state, sparks, mouseJoint,
    spawnBlock, spawnBeam, spawnWheel, spawnBall, spawnBalloon, spawnRocket, spawnBomb,
    spawnTruss, pinTrussEnds,
    removeBody, pinParticle, nearestParticle, bodyAt, bodyCenter, bodySpeed, bodyKind,
    maxHeight, clearAll, buildDemo, buildWreckDemo, buildBridgeResult, buildHalfBridge, explode,
    step, reset,
    get wreckRope() { return wreckRope; },
    get wreckBall() { return wreckBall; },
  };
}
