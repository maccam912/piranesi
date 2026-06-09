/**
 * Pure walking/collision model against the HousePlan — no engine involved.
 * The renderer's camera follows this; tests can walk the House headlessly.
 *
 * The world is a grid: collision = clamping movement at non-passable cell
 * edges (with a body radius), ground = floor slabs and stair ramps.
 */

import {
  HousePlan, Stair, cellIndex, inBounds, getEdge, openingHalfWidth, PASSABLE, StairDir,
} from "./types";

export const PLAYER_RADIUS = 0.4;
export const EYE_HEIGHT = 1.7;
const STEP_UP = 0.55; // max ledge the walker can step onto without jumping

export interface Walker {
  x: number;
  y: number; // feet height
  z: number;
  vy: number;
  grounded: boolean;
}

/** Which level the given feet-height is on (closest floor at or below y, by slab top). */
export function levelAt(plan: HousePlan, y: number): number {
  let lvl = 0;
  for (let i = 0; i < plan.levels.length; i++) {
    if (y >= plan.levels[i].floorY - 0.01) lvl = i;
  }
  return lvl;
}

/** Ramp surface height of a stair at world (x,z), or null if outside its run. */
export function stairHeightAt(plan: HousePlan, s: Stair, x: number, z: number): number | null {
  const { cell } = plan;
  const lo = plan.levels[s.level];
  const hi = plan.levels[s.level + 1];
  const rise = hi.floorY - lo.floorY;
  const runLen = 2 * cell;

  // Distance along the climb direction from the start edge of run1.
  const r1 = s.run[0];
  let along: number, lateral: number;
  switch (s.dir) {
    case 0: along = x - r1.x * cell; lateral = z - (r1.z + 0.5) * cell; break;
    case 2: along = (r1.x + 1) * cell - x; lateral = z - (r1.z + 0.5) * cell; break;
    case 1: along = z - r1.z * cell; lateral = x - (r1.x + 0.5) * cell; break;
    case 3: along = (r1.z + 1) * cell - z; lateral = x - (r1.x + 0.5) * cell; break;
  }
  if (along < 0 || along > runLen) return null;
  if (Math.abs(lateral) > cell / 2) return null;
  return lo.floorY + (along / runLen) * rise;
}

/**
 * Highest walkable ground at (x,z) that is at or below yRef + STEP_UP.
 * Considers every level's floor (skipping holes) and every stair ramp.
 */
export function groundHeight(plan: HousePlan, x: number, z: number, yRef: number): number {
  const cx = Math.floor(x / plan.cell);
  const cz = Math.floor(z / plan.cell);
  let best = -Infinity;
  if (inBounds(plan, cx, cz)) {
    const ci = cellIndex(plan, cx, cz);
    for (const lvl of plan.levels) {
      if (!lvl.floorHole[ci] && lvl.floorY <= yRef + STEP_UP && lvl.floorY > best) {
        best = lvl.floorY;
      }
    }
  }
  for (const s of plan.stairs) {
    const h = stairHeightAt(plan, s, x, z);
    if (h !== null && h <= yRef + STEP_UP && h > best) best = h;
  }
  return best;
}

/** Can the walker's body cross the edge of cell (cx,cz) in direction dir at the given perpendicular world coord? */
function edgeOpenAt(plan: HousePlan, levelIdx: number, cx: number, cz: number, dir: StairDir, perp: number): boolean {
  const nx = cx + [1, 0, -1, 0][dir];
  const nz = cz + [0, 1, 0, -1][dir];
  if (!inBounds(plan, nx, nz)) return false;
  const t = getEdge(plan.levels[levelIdx], cx, cz, dir);
  if (!PASSABLE[t]) return false;
  const half = openingHalfWidth(t, plan.cell);
  if (half === Infinity) return true;
  const centre = (dir === 0 || dir === 2 ? cz + 0.5 : cx + 0.5) * plan.cell;
  return Math.abs(perp - centre) <= half - PLAYER_RADIUS;
}

/**
 * Advance the walker by (dx, dz) horizontal intent and dt of gravity.
 * Axis-separated movement with wall clamping, then ground snap / fall.
 */
export function step(plan: HousePlan, w: Walker, dx: number, dz: number, dt: number): void {
  const { cell } = plan;
  // While climbing a ramp the body can be slightly below the "current" level's
  // floor; collide against the walls of the level whose floor is nearest below eye level.
  const lvl = levelAt(plan, w.y + 0.5);

  // --- X axis
  if (dx !== 0) {
    let nx = w.x + dx;
    const cz = Math.floor(w.z / cell);
    const cx = Math.floor(w.x / cell);
    const dir: StairDir = dx > 0 ? 0 : 2;
    const boundary = dx > 0 ? (cx + 1) * cell : cx * cell;
    const probe = dx > 0 ? nx + PLAYER_RADIUS : nx - PLAYER_RADIUS;
    const crosses = dx > 0 ? probe > boundary : probe < boundary;
    if (crosses && !edgeOpenAt(plan, lvl, cx, cz, dir, w.z)) {
      nx = dx > 0 ? boundary - PLAYER_RADIUS - 1e-4 : boundary + PLAYER_RADIUS + 1e-4;
    }
    w.x = nx;
  }
  // --- Z axis
  if (dz !== 0) {
    let nz = w.z + dz;
    const cx = Math.floor(w.x / cell);
    const cz = Math.floor(w.z / cell);
    const dir: StairDir = dz > 0 ? 1 : 3;
    const boundary = dz > 0 ? (cz + 1) * cell : cz * cell;
    const probe = dz > 0 ? nz + PLAYER_RADIUS : nz - PLAYER_RADIUS;
    const crosses = dz > 0 ? probe > boundary : probe < boundary;
    if (crosses && !edgeOpenAt(plan, lvl, cx, cz, dir, w.x)) {
      nz = dz > 0 ? boundary - PLAYER_RADIUS - 1e-4 : boundary + PLAYER_RADIUS + 1e-4;
    }
    w.z = nz;
  }

  // --- vertical
  const ground = groundHeight(plan, w.x, w.z, w.y);
  if (w.grounded) {
    if (ground > -Infinity && ground >= w.y - STEP_UP) {
      w.y = ground; // snap up/down ramps and steps
      w.vy = 0;
    } else {
      w.grounded = false; // walked off an edge
    }
  }
  if (!w.grounded) {
    w.vy -= 22 * dt;
    w.y += w.vy * dt;
    if (ground > -Infinity && w.y <= ground) {
      w.y = ground;
      w.vy = 0;
      w.grounded = true;
    }
  }
}

/** Spawn position: centre of the foot cell of the first stair on level 1 (statue hall). */
export function spawnPoint(plan: HousePlan): { x: number; y: number; z: number } {
  const s = plan.stairs.find((st) => st.level === 1) ?? plan.stairs[0];
  const lvl = plan.levels[s.level];
  return {
    x: (s.foot.x + 0.5) * plan.cell,
    y: lvl.floorY,
    z: (s.foot.z + 0.5) * plan.cell,
  };
}
