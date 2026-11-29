// A tiny Verlet physics engine: particles and distance constraints. Boxes are four
// particles with six constraints (edges + diagonals), wheels are a hub with rim particles,
// beams are two particles with one rod. That is all it takes for stacking, joints,
// swinging, collapse and flight — and for a structure to fail convincingly when a beam
// is overloaded. Nothing here allocates in the hot loop.

import { FIELD, GRAVITY, ITERATIONS, LEDGES, SUBSTEPS } from './config.js';

/**
 * A particle. `invMass` 0 means fixed (a pin or a ledge corner). `lift` is an upward
 * acceleration (balloons); `thrust` is a per-second velocity kick along `thrustDir`
 * (rockets). `kind` names what it belongs to, for the renderer and for collisions.
 */
export function makeParticle(x, y, radius, invMass, kind) {
  return {
    x, y, px: x, py: y, r: radius, invMass,
    kind, lift: 0, thrust: 0, thrustX: 0, thrustY: -1,
    body: -1, fixed: invMass === 0,
  };
}

export function makeConstraint(a, b, rest, type, breakAt) {
  return { a, b, rest, type, breakAt: breakAt ?? 0, broken: false, strain: 0, body: -1 };
}

/** The world the engine steps: particles, constraints and bodies in flat arrays. */
export function createPhysics() {
  const particles = [];
  const constraints = [];
  const bodies = [];
  let nextBody = 0;
  let gravity = GRAVITY;
  let time = 0;

  function addParticle(p) {
    particles.push(p);
    return particles.length - 1;
  }

  function addConstraint(c) {
    constraints.push(c);
    return constraints.length - 1;
  }

  function addBody(kind, color, particleIds, constraintIds, data) {
    const id = nextBody++;
    const body = { id, kind, color, particles: particleIds, constraints: constraintIds, data: data ?? {}, alive: true };
    bodies.push(body);
    for (const pid of particleIds) particles[pid].body = id;
    for (const cid of constraintIds) constraints[cid].body = id;
    return body;
  }

  function removeBody(body) {
    body.alive = false;
    for (const pid of body.particles) {
      const p = particles[pid];
      if (p) { p.body = -1; p.invMass = 0; p.fixed = true; p.x = -9999; p.y = -9999; p.px = -9999; p.py = -9999; }
    }
    for (const cid of body.constraints) constraints[cid].broken = true;
  }

  function integrate(dt) {
    const g = gravity * dt * dt;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (p.invMass === 0) continue;
      const vx = (p.x - p.px) * 0.999;
      const vy = (p.y - p.py) * 0.999;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + g - p.lift * dt * dt;
      if (p.thrust !== 0) {
        p.x += p.thrustX * p.thrust * dt * dt;
        p.y += p.thrustY * p.thrust * dt * dt;
      }
      // A balloon rises gently no matter what it lifts: cap its upward speed so a
      // heavy load rises slowly instead of the balloon dragging it nowhere. The
      // cap is a speed (px per second), so it holds whatever the substep count is.
      if (p.lift > 0) {
        const rise = p.py - p.y;
        const cap = 180 * dt;
        if (rise > cap) p.y = p.py - cap;
      }
    }
  }

  function collideGround(p) {
    if (p.invMass === 0) return 0;
    let hit = 0;
    // The floor.
    if (p.y + p.r > FIELD.groundY) {
      p.y = FIELD.groundY - p.r;
      const vy = p.y - p.py;
      p.px += (p.x - p.px) * 0.2;
      // A hard impact bounces, the way a dropped ball should. A resting contact
      // just stops: bouncing a stacked block every substep jiggles the whole
      // column apart, one tiny hop at a time.
      if (Math.abs(vy) > 3) p.py = p.y + vy * 0.25;
      else p.py = p.y;
      hit = Math.abs(vy);
    }
    // The ledges are solid tops and sides.
    for (let i = 0; i < LEDGES.length; i += 1) {
      const L = LEDGES[i];
      const cx = Math.max(L.x, Math.min(p.x, L.x + L.w));
      const cy = Math.max(L.y, Math.min(p.y, L.y + L.h));
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < p.r * p.r && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (p.r - d) / d;
        p.x += dx * push;
        p.y += dy * push;
        hit = Math.max(hit, Math.abs(p.x - p.px) + Math.abs(p.y - p.py));
      } else if (d2 === 0 && p.y < L.y) {
        p.y = L.y - p.r;
        hit = Math.max(hit, 1);
      }
    }
    // The walls and the ceiling.
    if (p.x - p.r < 0) { p.x = p.r; hit = Math.max(hit, 1); }
    if (p.x + p.r > FIELD.width) { p.x = FIELD.width - p.r; hit = Math.max(hit, 1); }
    if (p.y - p.r < 0) { p.y = p.r; hit = Math.max(hit, 1); }
    return hit;
  }

  function collideParticles() {
    const n = particles.length;
    for (let i = 0; i < n; i += 1) {
      const a = particles[i];
      if (a.invMass === 0 && a.x < -100) continue;
      for (let j = i + 1; j < n; j += 1) {
        const b = particles[j];
        if (b.invMass === 0 && b.x < -100) continue;
        if (a.body !== -1 && a.body === b.body) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = (min - d) / d;
        const total = a.invMass + b.invMass;
        if (total === 0) continue;
        // Split the separation by inverse mass, except for a stacked contact
        // (one particle almost directly above the other): there the upper one
        // takes all of it, as if the lower one were the floor. Splitting a stack
        // shoves the lower block's top corners down every substep, the block
        // squeezes, and its diagonal rods turn that squeeze into a sideways
        // push that walks the stack apart. The lower block still feels the
        // weight through its own constraints; it just is not squashed by the
        // contact itself.
        let wa = a.invMass / total;
        let wb = b.invMass / total;
        if (a.invMass > 0 && b.invMass > 0 && Math.abs(dx) < Math.abs(dy) * 0.4) {
          if (a.y < b.y) { wa = 1; wb = 0; }
          else { wb = 1; wa = 0; }
        }
        a.x -= dx * overlap * wa;
        a.y -= dy * overlap * wa;
        b.x += dx * overlap * wb;
        b.y += dy * overlap * wb;
        // A touch of tangential friction, so a stack of blocks settles instead of
        // squirting sideways and wheels grip the ground: damp the relative sideways
        // velocity by nudging each particle's previous position toward the other.
        // Single-particle bodies (balls, bombs, balloons) roll, they do not grip:
        // friction on them would bleed a rolling ball to a stop, so they are skipped.
        const ka = a.body >= 0 ? bodies[a.body].kind : '';
        const kb = b.body >= 0 ? bodies[b.body].kind : '';
        if (ka !== 'ball' && ka !== 'bomb' && ka !== 'balloon' && kb !== 'ball' && kb !== 'bomb' && kb !== 'balloon') {
          const nx = dx / d;
          const ny = dy / d;
          const rvx = (a.x - a.px) - (b.x - b.px);
          const rvy = (a.y - a.py) - (b.y - b.py);
          const vn = rvx * nx + rvy * ny;
          const tvx = rvx - vn * nx;
          const tvy = rvy - vn * ny;
          const mu = 0.25;
          a.px += tvx * mu * wa;
          a.py += tvy * mu * wa;
          b.px -= tvx * mu * wb;
          b.py -= tvy * mu * wb;
        }
      }
    }
  }

  /**
   * A rod is a solid edge, not just a distance rule: a ball rolling along a beam or a
   * truss deck rests on the member itself, not only on its joints. A particle of
   * another body is pushed out of the capsule around each rod, and the member feels
   * the push in return, so a bridge sags and can snap under a heavy load.
   */
  const SEG_R = 4;
  function collideSegments() {
    for (let ci = 0; ci < constraints.length; ci += 1) {
      const c = constraints[ci];
      if (c.broken || c.type !== 'rod') continue;
      const a = particles[c.a];
      const b = particles[c.b];
      const minX = Math.min(a.x, b.x) - SEG_R;
      const maxX = Math.max(a.x, b.x) + SEG_R;
      const minY = Math.min(a.y, b.y) - SEG_R;
      const maxY = Math.max(a.y, b.y) + SEG_R;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.invMass === 0 && p.x < -100) continue;
        if (i === c.a || i === c.b) continue;
        if (c.body !== -1 && p.body === c.body) continue;
        // A block resting on another block is held by its corner particles alone:
        // the member push would squeeze the lower block, and its diagonal rods
        // would turn that squeeze into a sideways shove that launches blocks off
        // the stack. Beams and trusses still take the push, so a bridge sags.
        if (c.body !== -1 && p.body !== -1 && bodies[c.body].kind === 'block' && bodies[p.body].kind === 'block') continue;
        if (p.x < minX - p.r || p.x > maxX + p.r || p.y < minY - p.r || p.y > maxY + p.r) continue;
        let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = a.x + dx * t;
        const cy = a.y + dy * t;
        const ox = p.x - cx;
        const oy = p.y - cy;
        const d2 = ox * ox + oy * oy;
        const min = p.r + SEG_R;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = min - d;
        const nx = ox / d;
        const ny = oy / d;
        // Share the push between the particle and the member's ends by inverse mass.
        const wa = a.invMass * (1 - t);
        const wb = b.invMass * t;
        const total = p.invMass + wa + wb;
        if (total === 0) continue;
        p.x += nx * overlap * (p.invMass / total);
        p.y += ny * overlap * (p.invMass / total);
        a.x -= nx * overlap * (wa / total);
        a.y -= ny * overlap * (wa / total);
        b.x -= nx * overlap * (wb / total);
        b.y -= ny * overlap * (wb / total);
        // Tangential friction with the member, so a block resting on a beam or a
        // truss deck stays put instead of creeping along it. Balls roll, so they
        // are skipped: friction on a rolling ball would bleed it to a stop.
        const kp = p.body >= 0 ? bodies[p.body].kind : '';
        if (kp !== 'ball' && kp !== 'bomb' && kp !== 'balloon') {
          const vax = a.x - a.px;
          const vay = a.y - a.py;
          const vbx = b.x - b.px;
          const vby = b.y - b.py;
          const vsx = vax * (1 - t) + vbx * t;
          const vsy = vay * (1 - t) + vby * t;
          const rvx = (p.x - p.px) - vsx;
          const rvy = (p.y - p.py) - vsy;
          const vn = rvx * nx + rvy * ny;
          const tvx = rvx - vn * nx;
          const tvy = rvy - vn * ny;
          const mu = 0.2;
          const share = p.invMass / total;
          p.px += tvx * mu * share;
          p.py += tvy * mu * share;
          a.px -= tvx * mu * (wa / total) * (1 - t);
          a.py -= tvy * mu * (wa / total) * (1 - t);
          b.px -= tvx * mu * (wb / total) * t;
          b.py -= tvy * mu * (wb / total) * t;
        }
      }
    }
  }

  /** Solve every constraint once; returns the ids of constraints that snapped. */
  function solveConstraints(onBreak) {
    const snapped = [];
    for (let i = 0; i < constraints.length; i += 1) {
      const c = constraints[i];
      if (c.broken) continue;
      const a = particles[c.a];
      const b = particles[c.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      if (c.type === 'rope' && d <= c.rest) continue;
      const diff = (d - c.rest) / d;
      const total = a.invMass + b.invMass;
      if (total === 0) continue;
      const wa = a.invMass / total;
      const wb = b.invMass / total;
      a.x += dx * diff * wa;
      a.y += dy * diff * wa;
      b.x -= dx * diff * wb;
      b.y -= dy * diff * wb;
      const strain = Math.abs(d - c.rest) / c.rest;
      c.strain = strain;
      if (c.breakAt > 0 && strain > c.breakAt) {
        c.broken = true;
        snapped.push(i);
        if (onBreak) onBreak(c);
      }
    }
    return snapped;
  }

  /**
   * One fixed step. `events` collects what the caller turns into sound: the hardest
   * impact this step and any constraints that snapped. The mouse joint, when set, pulls
   * its particle toward the cursor.
   */
  function step(dt, events, mouse) {
    time += dt;
    const sub = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s += 1) {
      integrate(sub);
      if (mouse && mouse.particle >= 0) {
        const p = particles[mouse.particle];
        if (p && p.invMass !== 0) {
          p.x += (mouse.x - p.x) * 0.35;
          p.y += (mouse.y - p.y) * 0.35;
        }
      }
      for (let i = 0; i < particles.length; i += 1) {
        const hit = collideGround(particles[i]);
        if (hit > events.impact) events.impact = hit;
      }
      collideParticles();
      collideSegments();
      for (let i = 0; i < ITERATIONS; i += 1) solveConstraints(events.onBreak);
    }
  }

  function speedOf(p) {
    return Math.hypot(p.x - p.px, p.y - p.py);
  }

  return {
    particles, constraints, bodies,
    addParticle, addConstraint, addBody, removeBody,
    step, speedOf,
    get gravity() { return gravity; },
    setGravity(v) { gravity = v; },
    get time() { return time; },
  };
}
