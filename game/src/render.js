// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the canvas and centred, the margin filled with the backdrop
// colour. Everything is drawn with canvas paths — no images, no fonts to load. Text
// that holds a number is rebuilt only when the number changes, so a frame allocates
// nothing in the steady state.

import { FIELD, FONT, GOAL, LEDGES, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_HELP = 'help';

const PANEL = { width: 640, top: 150, line: 32, bottom: 64 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, w: 0, h: 0 };
  const heightLabel = cachedLabel('Height ');
  const scoreLabel = cachedLabel('Score ');
  let skyGradient = null;
  let groundGradient = null;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    canvas.width = width;
    canvas.height = height;
    view.w = width;
    view.h = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
    skyGradient = null;
    groundGradient = null;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function toField(cx, cy) {
    return { x: (cx - view.x) / view.scale, y: (cy - view.y) / view.scale };
  }

  function drawSky(time) {
    if (!skyGradient) {
      skyGradient = context.createLinearGradient(0, 0, 0, FIELD.height);
      skyGradient.addColorStop(0, PALETTE.skyTop);
      skyGradient.addColorStop(1, PALETTE.skyBottom);
    }
    context.fillStyle = skyGradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Drifting clouds.
    context.fillStyle = 'rgba(238, 241, 245, 0.10)';
    for (let i = 0; i < 5; i += 1) {
      const cx = ((i * 317 + time * 12) % 1500) - 110;
      const cy = 60 + i * 52;
      context.beginPath();
      context.ellipse(cx, cy, 70, 20, 0, 0, Math.PI * 2);
      context.ellipse(cx + 44, cy + 6, 48, 16, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Far and near hills.
    context.fillStyle = PALETTE.hillFar;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(320, 520, 640, FIELD.groundY);
    context.quadraticCurveTo(960, 540, 1280, FIELD.groundY);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.hillNear;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(420, 590, 860, FIELD.groundY);
    context.quadraticCurveTo(1100, 600, 1280, FIELD.groundY);
    context.closePath();
    context.fill();
  }

  function drawGround() {
    if (!groundGradient) {
      groundGradient = context.createLinearGradient(0, FIELD.groundY, 0, FIELD.height);
      groundGradient.addColorStop(0, PALETTE.ground);
      groundGradient.addColorStop(1, '#2a2016');
    }
    context.fillStyle = groundGradient;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FIELD.groundY, FIELD.width, 10);
    // Grass tufts.
    context.strokeStyle = '#6d9a48';
    context.lineWidth = 2;
    for (let x = 20; x < FIELD.width; x += 46) {
      context.beginPath();
      context.moveTo(x, FIELD.groundY + 10);
      context.lineTo(x + 4, FIELD.groundY - 4);
      context.moveTo(x + 10, FIELD.groundY + 10);
      context.lineTo(x + 8, FIELD.groundY - 6);
      context.stroke();
    }
    // The ledges.
    for (const L of LEDGES) {
      context.fillStyle = PALETTE.ledge;
      context.fillRect(L.x, L.y, L.w, L.h);
      context.fillStyle = PALETTE.ledgeTop;
      context.fillRect(L.x, L.y, L.w, 12);
      context.fillStyle = 'rgba(0,0,0,0.18)';
      for (let y = L.y + 30; y < L.y + L.h; y += 30) context.fillRect(L.x, y, L.w, 3);
    }
  }

  function drawGoal(world, time) {
    const lit = world.state.elapsed < world.state.goalLitUntil + 1.5;
    const pulse = lit ? 1 + 0.15 * Math.sin(time * 8) : 1;
    context.save();
    context.translate(GOAL.x, GOAL.y);
    context.scale(pulse, pulse);
    context.lineWidth = 10;
    context.strokeStyle = lit ? PALETTE.goalGlow : PALETTE.goal;
    context.shadowColor = lit ? PALETTE.goalGlow : 'transparent';
    context.shadowBlur = lit ? 26 : 0;
    context.beginPath();
    context.arc(0, 0, GOAL.r, 0, Math.PI * 2);
    context.stroke();
    context.restore();
    text('GOAL', GOAL.x, GOAL.y - GOAL.r - 12, 20, lit ? PALETTE.goalGlow : PALETTE.muted, 'center');
  }

  function drawBlock(body, phys) {
    // A block's corner particles carry a collision radius of 7, so neighbours rest
    // 14 px apart corner to corner. Draw the body expanded by that radius, so a
    // settled stack reads as flush blocks rather than floating ones.
    const ps = body.particles.map((id) => phys.particles[id]);
    const cx = (ps[0].x + ps[2].x) / 2;
    const cy = (ps[0].y + ps[2].y) / 2;
    const dx = ps[1].x - ps[0].x;
    const dy = ps[1].y - ps[0].y;
    const angle = Math.atan2(dy, dx);
    const w = (body.data.w ?? 52) + 14;
    const h = (body.data.h ?? 48) + 14;
    context.save();
    context.translate(cx, cy);
    context.rotate(angle);
    context.fillStyle = body.color;
    context.beginPath();
    context.roundRect(-w / 2, -h / 2, w, h, 5);
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = PALETTE.woodDark;
    context.stroke();
    // Grain along the long axis.
    context.strokeStyle = 'rgba(138, 92, 46, 0.55)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-w / 2 + 10, -h / 4);
    context.lineTo(w / 2 - 10, -h / 4);
    context.moveTo(-w / 2 + 10, h / 4);
    context.lineTo(w / 2 - 10, h / 4);
    context.stroke();
    context.restore();
    // A pin shows as a nail head.
    for (const p of ps) {
      if (p.fixed) {
        context.fillStyle = '#3a3f4a';
        context.beginPath();
        context.arc(p.x, p.y, 5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawBeam(body, phys) {
    const a = phys.particles[body.particles[0]];
    const b = phys.particles[body.particles[1]];
    context.lineCap = 'round';
    context.strokeStyle = PALETTE.woodDark;
    context.lineWidth = 13;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    context.strokeStyle = body.color;
    context.lineWidth = 9;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    for (const p of [a, b]) {
      if (p.fixed) {
        context.fillStyle = '#3a3f4a';
        context.beginPath();
        context.arc(p.x, p.y, 5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  /** A truss: every constraint drawn as a wooden member, pinned joints as nails. */
  function drawTruss(body, phys) {
    context.lineCap = 'round';
    for (const cid of body.constraints) {
      const c = phys.constraints[cid];
      if (c.broken) continue;
      const a = phys.particles[c.a];
      const b = phys.particles[c.b];
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 11;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
      context.strokeStyle = body.color;
      context.lineWidth = 7;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    for (const pid of body.particles) {
      const p = phys.particles[pid];
      context.fillStyle = p.fixed ? '#3a3f4a' : PALETTE.woodDark;
      context.beginPath();
      context.arc(p.x, p.y, p.fixed ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawWheel(body, phys) {
    const hub = phys.particles[body.particles[0]];
    const rim = body.particles.slice(1).map((id) => phys.particles[id]);
    const r = body.data.r;
    context.fillStyle = PALETTE.tire;
    context.beginPath();
    context.arc(hub.x, hub.y, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#3a3f4a';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(hub.x, hub.y, r - 4, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = PALETTE.hub;
    context.lineWidth = 4;
    for (const p of rim) {
      context.beginPath();
      context.moveTo(hub.x, hub.y);
      context.lineTo(p.x, p.y);
      context.stroke();
    }
    context.fillStyle = PALETTE.hub;
    context.beginPath();
    context.arc(hub.x, hub.y, 8, 0, Math.PI * 2);
    context.fill();
  }

  function drawBall(body, phys) {
    const p = phys.particles[body.particles[0]];
    const r = body.data.r;
    const grad = context.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, body.color);
    grad.addColorStop(1, '#7a1f1a');
    context.fillStyle = grad;
    context.beginPath();
    context.arc(p.x, p.y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawBalloon(body, phys, time) {
    const p = phys.particles[body.particles[0]];
    const wobble = Math.sin(time * 2 + p.x * 0.01) * 3;
    context.fillStyle = body.color;
    context.beginPath();
    context.ellipse(p.x + wobble, p.y, 20, 24, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.35)';
    context.beginPath();
    context.ellipse(p.x + wobble - 6, p.y - 8, 6, 9, -0.4, 0, Math.PI * 2);
    context.fill();
    // The string, to whatever it is tied to.
    for (const cid of body.constraints) {
      const c = phys.constraints[cid];
      if (c.broken) continue;
      const other = phys.particles[c.a === body.particles[0] ? c.b : c.a];
      context.strokeStyle = PALETTE.rope;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(p.x + wobble, p.y + 24);
      context.lineTo(other.x, other.y);
      context.stroke();
    }
  }

  function drawRocket(body, phys, time) {
    const ps = body.particles.map((id) => phys.particles[id]);
    context.beginPath();
    context.moveTo(ps[0].x, ps[0].y);
    context.lineTo(ps[1].x, ps[1].y);
    context.lineTo(ps[2].x, ps[2].y);
    context.closePath();
    context.fillStyle = body.color;
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = '#5a5f6b';
    context.stroke();
    // Flame: it flickers while the rocket is lit.
    const flame = 26 + Math.sin(time * 40) * 8 + Math.random() * 6;
    const mx = (ps[0].x + ps[1].x) / 2;
    const my = (ps[0].y + ps[1].y) / 2;
    context.fillStyle = PALETTE.flame;
    context.beginPath();
    context.moveTo(ps[0].x, ps[0].y);
    context.lineTo(mx, my + flame);
    context.lineTo(ps[1].x, ps[1].y);
    context.closePath();
    context.fill();
    context.fillStyle = '#ffe98a';
    context.beginPath();
    context.moveTo(ps[0].x + 4, ps[0].y);
    context.lineTo(mx, my + flame * 0.55);
    context.lineTo(ps[1].x - 4, ps[1].y);
    context.closePath();
    context.fill();
  }

  function drawBomb(body, phys, time) {
    const p = phys.particles[body.particles[0]];
    context.fillStyle = body.color;
    context.beginPath();
    context.arc(p.x, p.y, 14, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#3a3f4a';
    context.lineWidth = 2;
    context.stroke();
    // The fuse, sparking while the fuse burns.
    const fuse = body.data.fuse ?? 0;
    const fx = p.x + 10;
    const fy = p.y - 12;
    context.strokeStyle = PALETTE.fuse;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(p.x + 6, p.y - 8);
    context.lineTo(fx, fy);
    context.stroke();
    if (fuse > 0) {
      const spark = 3 + Math.sin(time * 50) * 2;
      context.fillStyle = '#ffe98a';
      context.beginPath();
      context.arc(fx, fy, spark, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawSparks(sparks) {
    for (const s of sparks) {
      context.globalAlpha = Math.max(0, s.life / s.maxLife);
      context.fillStyle = s.color;
      context.beginPath();
      context.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawGhost(ghost, tool) {
    if (!ghost) return;
    context.save();
    context.globalAlpha = 0.55;
    if (ghost.type === 'beam') {
      context.lineCap = 'round';
      context.strokeStyle = PALETTE.wood;
      context.lineWidth = 9;
      context.beginPath();
      context.moveTo(ghost.ax, ghost.ay);
      context.lineTo(ghost.bx, ghost.by);
      context.stroke();
    } else if (ghost.type === 'block') {
      context.fillStyle = PALETTE.wood;
      context.fillRect(ghost.x - 33, ghost.y - 31, 66, 62);
    } else if (ghost.type === 'wheel') {
      context.fillStyle = PALETTE.tire;
      context.beginPath();
      context.arc(ghost.x, ghost.y, 28, 0, Math.PI * 2);
      context.fill();
    } else if (ghost.type === 'ball') {
      context.fillStyle = PALETTE.ball;
      context.beginPath();
      context.arc(ghost.x, ghost.y, 20, 0, Math.PI * 2);
      context.fill();
    } else if (ghost.type === 'balloon') {
      context.fillStyle = PALETTE.balloon;
      context.beginPath();
      context.ellipse(ghost.x, ghost.y, 20, 24, 0, 0, Math.PI * 2);
      context.fill();
    } else if (ghost.type === 'rocket') {
      context.fillStyle = PALETTE.rocket;
      context.beginPath();
      context.moveTo(ghost.x - 10, ghost.y + 14);
      context.lineTo(ghost.x + 10, ghost.y + 14);
      context.lineTo(ghost.x, ghost.y - 18);
      context.closePath();
      context.fill();
    } else if (ghost.type === 'bomb') {
      context.fillStyle = PALETTE.bomb;
      context.beginPath();
      context.arc(ghost.x, ghost.y, 14, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    void tool;
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = 'rgba(242, 201, 76, 0.5)';
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.accent, 'center');
  }

  const TITLE_LINES = [
    'A physics sandbox: build with blocks, beams, wheels and balloons,',
    'then knock it all down with a wrecking ball or a bomb.',
    'Bridge the gap between the ledges and roll a ball into the goal ring.',
    'Keys 1-9 pick tools. Space pauses. G flips gravity. H shows help.',
    '',
  ];

  /** Paint one frame: the field, the parts, the ghost, then a panel for the screen. */
  function draw(view_state) {
    const { world, screen, best, ghost, tool } = view_state;
    const phys = world.phys;
    const time = phys.time;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, view.w, view.h);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(time);
    drawGround();
    drawGoal(world, time);
    for (const body of phys.bodies) {
      if (!body.alive || body.kind === 'ledge') continue;
      if (body.kind === 'block') drawBlock(body, phys);
      else if (body.kind === 'beam') drawBeam(body, phys);
      else if (body.kind === 'truss') drawTruss(body, phys);
      else if (body.kind === 'wheel') drawWheel(body, phys);
      else if (body.kind === 'ball') drawBall(body, phys);
      else if (body.kind === 'balloon') drawBalloon(body, phys, time);
      else if (body.kind === 'rocket') drawRocket(body, phys, time);
      else if (body.kind === 'bomb') drawBomb(body, phys, time);
    }
    drawSparks(world.sparks);
    if (screen === SCREEN_PLAY) drawGhost(ghost, tool);
    // The banner, when the world has one.
    if (world.state.banner) {
      text(world.state.banner, FIELD.width / 2, 56, 30, PALETTE.accent, 'center', 'top');
    }
    // The height and score, top corners of the field.
    text(heightLabel(world.maxHeight().toFixed(1)) + ' m', 24, 20, 24, PALETTE.text, 'left', 'top');
    text(scoreLabel(world.state.score), FIELD.width - 24, 20, 24, PALETTE.text, 'right', 'top');
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = `Best score ${best}`;
      drawPanel('Tumbleworks', TITLE_LINES, 'Click or press Space to start');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The parts will wait for you.'], 'Press P or Space to resume');
    } else if (screen === SCREEN_HELP) {
      drawPanel('How to play', [
        '1 Grab — drag parts, fling to throw. Shift-click pins a part.',
        '2 Block  3 Beam (drag)  4 Wheel  5 Ball  6 Balloon  7 Rocket  8 Bomb',
        '9 Erase — or right-click any part to remove it.',
        'G flips gravity. C clears. D builds the demo. W wrecks it. M mutes.',
        'Bridge the gap, roll a ball into the gold ring, score +100.',
      ], 'Press H or Esc to go back');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField, resize };
}
