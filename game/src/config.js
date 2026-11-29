// Tumbleworks: every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the canvas, so no rule below depends
// on the screen size. Two stone ledges with a gap between them make the bridge challenge:
// left ledge x 70..300, right ledge x 980..1210, both with their tops at y = 520.

export const FIELD = { width: 1280, height: 720, groundY: 640 };
export const LEDGES = [
  { x: 70, y: 520, w: 230, h: 120 },
  { x: 980, y: 520, w: 230, h: 120 },
];
export const GOAL = { x: 1095, y: 468, r: 34 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** Constraint solver passes per substep, and substeps per fixed step. A tall stack
 *  of blocks needs the extra passes: with too few, the diagonal rods do not hold
 *  their length under load and the tower slowly spreads itself apart. Four
 *  substeps keep each step small, so contacts engage gently instead of all at
 *  once. */
export const ITERATIONS = 10;
export const SUBSTEPS = 4;

export const GRAVITY = 1400;
export const AIR_DRAG = 0.999;

export const TOOLS = [
  { id: 'grab', key: '1', label: 'Grab', hint: 'Drag parts, fling to throw' },
  { id: 'block', key: '2', label: 'Block', hint: 'Click to drop a wooden block' },
  { id: 'beam', key: '3', label: 'Beam', hint: 'Drag from one end to the other' },
  { id: 'wheel', key: '4', label: 'Wheel', hint: 'Click to drop a rolling wheel' },
  { id: 'ball', key: '5', label: 'Ball', hint: 'Click to drop a bouncy ball' },
  { id: 'balloon', key: '6', label: 'Balloon', hint: 'Click near a part to lift it' },
  { id: 'rocket', key: '7', label: 'Rocket', hint: 'Click to launch a rocket' },
  { id: 'bomb', key: '8', label: 'Bomb', hint: 'Click to place, it pops in a second' },
  { id: 'erase', key: '9', label: 'Erase', hint: 'Click a part to remove it' },
];

export const PALETTE = {
  backdrop: '#0f1420',
  skyTop: '#1d2b4a',
  skyBottom: '#3a5a7d',
  hillFar: '#233656',
  hillNear: '#1b2c47',
  ground: '#3d2f23',
  groundTop: '#5a7d3c',
  ledge: '#6b7280',
  ledgeTop: '#9aa3b2',
  wood: '#b07a45',
  woodDark: '#8a5c2e',
  woodLight: '#d09a5f',
  tire: '#23262b',
  hub: '#c8ccd4',
  ball: '#e5534b',
  ball2: '#4fc3f7',
  balloon: '#f2c94c',
  balloon2: '#ef6c9e',
  rocket: '#c8ccd4',
  flame: '#ff9d2e',
  bomb: '#1a1c20',
  fuse: '#ffb347',
  rope: '#d8c49a',
  goal: '#f2c94c',
  goalGlow: '#ffe98a',
  text: '#eef1f5',
  muted: '#8b93a3',
  panel: 'rgba(20, 26, 38, 0.92)',
  accent: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';
