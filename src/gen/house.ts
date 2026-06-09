/**
 * Procedural generator for the House.
 *
 * Order of operations is the whole trick — stairs are planned FIRST and
 * reserve cells on both their lower and upper levels. Room partitioning and
 * wall placement happen afterwards and must respect those reservations, and
 * the exact edges a climbing player crosses are force-opened at the end.
 * This guarantees every staircase has a clear run and a real landing.
 */

import { Rng } from "./rng";
import {
  HousePlan, LevelPlan, Room, StairDir, Theme, WallType, Feature,
  DIR_DX, DIR_DZ, cellIndex, inBounds, setEdge, getEdge, PASSABLE,
} from "./types";

export interface HouseOptions {
  seed?: number;
  gridW?: number;
  gridD?: number;
  cell?: number;
  stairsPerGap?: number;
}

const THEMES: Theme[] = ["drowned", "statues", "aviary", "clouds"];
/** Clear interior heights per theme (drowned, statues, aviary tall, clouds taller). */
const HEIGHTS: Record<Theme, number> = {
  drowned: 9,
  statues: 10,
  aviary: 15,
  clouds: 18,
};

type Reservation = "foot" | "run" | "landing" | "hole";

export function generateHouse(opts: HouseOptions = {}): HousePlan {
  const seed = opts.seed ?? ((Math.random() * 0xffffffff) >>> 0);
  const rng = new Rng(seed);
  const gridW = opts.gridW ?? 13;
  const gridD = opts.gridD ?? 13;
  const cell = opts.cell ?? 8;
  const slab = 0.6;
  const stairsPerGap = opts.stairsPerGap ?? 3;
  const nLevels = THEMES.length;

  // Floor elevations.
  const floorY: number[] = [];
  let y = 0;
  for (let i = 0; i < nLevels; i++) {
    floorY.push(y);
    y += HEIGHTS[THEMES[i]] + slab;
  }

  const plan: HousePlan = {
    seed, gridW, gridD, cell, slab,
    levels: [],
    stairs: [],
    waterBaseY: floorY[0] + 1.1,
    tideAmplitude: 0.85,
  };

  // ---------------------------------------------------------------- stairs
  // Reservations per level, keyed by cell index.
  const reserved: Map<number, Reservation>[] = Array.from({ length: nLevels }, () => new Map());

  for (let L = 0; L < nLevels - 1; L++) {
    let placed = 0;
    let attempts = 0;
    while (placed < stairsPerGap && attempts < 400) {
      attempts++;
      const dir = rng.int(0, 3) as StairDir;
      const dx = DIR_DX[dir], dz = DIR_DZ[dir];
      // Stair spans 4 cells in a straight line: foot, run1, run2, landing.
      const fx = rng.int(0, gridW - 1);
      const fz = rng.int(0, gridD - 1);
      const cells = [0, 1, 2, 3].map((k) => ({ x: fx + dx * k, z: fz + dz * k }));
      if (!cells.every((c) => inBounds(plan, c.x, c.z))) continue;
      const [foot, run1, run2, landing] = cells;

      // Lower level: foot + run cells must be free of any reservation
      // (a hole there would leave the ramp floating; another stair would collide).
      const lo = reserved[L];
      if ([foot, run1, run2].some((c) => lo.has(cellIndex(plan, c.x, c.z)))) continue;
      // Upper level: run cells become floor holes; landing must keep solid floor.
      const hi = reserved[L + 1];
      if ([run1, run2, landing].some((c) => hi.has(cellIndex(plan, c.x, c.z)))) continue;
      // Keep the foot cell's ceiling intact too (no other stair punching it).
      if (hi.has(cellIndex(plan, foot.x, foot.z))) continue;

      lo.set(cellIndex(plan, foot.x, foot.z), "foot");
      lo.set(cellIndex(plan, run1.x, run1.z), "run");
      lo.set(cellIndex(plan, run2.x, run2.z), "run");
      hi.set(cellIndex(plan, run1.x, run1.z), "hole");
      hi.set(cellIndex(plan, run2.x, run2.z), "hole");
      hi.set(cellIndex(plan, landing.x, landing.z), "landing");

      plan.stairs.push({ level: L, dir, foot, run: [run1, run2], landing });
      placed++;
    }
    if (placed === 0) {
      throw new Error(`could not place any stair between levels ${L} and ${L + 1} (seed ${seed})`);
    }
  }

  // ---------------------------------------------------------------- levels
  for (let L = 0; L < nLevels; L++) {
    const theme = THEMES[L];
    const level = makeLevel(plan, rng, L, theme, floorY[L], HEIGHTS[theme]);

    // Floor holes from the stairs below this level.
    for (const s of plan.stairs) {
      if (s.level === L - 1) {
        for (const c of s.run) level.floorHole[cellIndex(plan, c.x, c.z)] = true;
      }
    }

    // Oculi: open ceiling patches on the top level so sky and cloud light pour in.
    if (L === nLevels - 1) {
      let oculi = 0, tries = 0;
      while (oculi < 7 && tries < 200) {
        tries++;
        const x = rng.int(1, gridW - 2), z = rng.int(1, gridD - 2);
        const ci = cellIndex(plan, x, z);
        if (level.ceilingHole[ci]) continue;
        level.ceilingHole[ci] = true;
        oculi++;
      }
    }

    plan.levels.push(level);
  }

  // Force-open every edge a climbing player crosses, AFTER walls exist.
  for (const s of plan.stairs) {
    const lo = plan.levels[s.level];
    const hi = plan.levels[s.level + 1];
    // Lower level: foot -> run1 -> run2 must be clear.
    setEdge(lo, s.foot.x, s.foot.z, s.dir, "arch"); // grand arch at the stair base
    setEdge(lo, s.run[0].x, s.run[0].z, s.dir, "open");
    // Upper level: the open stairwell shaft (run1<->run2) and the exit onto the landing.
    setEdge(hi, s.run[0].x, s.run[0].z, s.dir, "open");
    setEdge(hi, s.run[1].x, s.run[1].z, s.dir, "open");
    // No clerestory/solid wall may sit over the shaft rim facing the climb on the lower
    // level top edge — the ramp top meets the upper floor at the run2/landing boundary.
    // (Lower-level wall there tops out exactly at the upper floor: harmless, keep it.)
  }

  // Balustrades around stairwell shafts: rail any open edge between a hole cell
  // and solid upper floor, except the landing exit. Doors/arches stay (a doorway
  // onto the shaft drops you onto the ramp — that is allowed, and very House).
  for (const s of plan.stairs) {
    const hi = plan.levels[s.level + 1];
    for (const c of s.run) {
      for (let dir = 0 as StairDir; dir < 4; dir++) {
        const d = dir as StairDir;
        const nx = c.x + DIR_DX[d], nz = c.z + DIR_DZ[d];
        if (!inBounds(plan, nx, nz)) continue;
        if (hi.floorHole[cellIndex(plan, nx, nz)]) continue;
        const exitEdge = c.x === s.run[1].x && c.z === s.run[1].z &&
          nx === s.landing.x && nz === s.landing.z;
        if (exitEdge) continue;
        const t = getEdge(hi, c.x, c.z, d);
        if (t === "open" || t === "colonnade") {
          setEdge(hi, c.x, c.z, d, "rail");
          // A rail must never orphan a cell — revert if it cuts the house.
          if (!fullyConnected(plan)) setEdge(hi, c.x, c.z, d, t);
        }
      }
    }
  }

  // Strip features from stair cells and from under low headroom, then re-validate doors.
  for (const s of plan.stairs) {
    const lo = plan.levels[s.level];
    const hi = plan.levels[s.level + 1];
    const noGo = new Set([s.foot, s.run[0], s.run[1]].map((c) => cellIndex(plan, c.x, c.z)));
    lo.features = lo.features.filter((f) => !noGo.has(featureCell(plan, f)));
    const noGoHi = new Set([s.run[0], s.run[1], s.landing].map((c) => cellIndex(plan, c.x, c.z)));
    hi.features = hi.features.filter((f) => !noGoHi.has(featureCell(plan, f)));
  }

  return plan;
}

/** BFS over (level, cell) through passable edges and stairs: is every cell reachable? */
function fullyConnected(plan: HousePlan): boolean {
  const { gridW, gridD } = plan;
  const n = plan.levels.length * gridW * gridD;
  const key = (L: number, x: number, z: number) => (L * gridD + z) * gridW + x;
  const seen = new Uint8Array(n);
  const queue: number[] = [key(0, 0, 0)];
  seen[queue[0]] = 1;
  let count = 1;
  // Index stairs by their endpoints for O(1) lookup.
  const stairAt = new Map<number, number>();
  plan.stairs.forEach((s) => {
    stairAt.set(key(s.level, s.foot.x, s.foot.z), key(s.level + 1, s.landing.x, s.landing.z));
    stairAt.set(key(s.level + 1, s.landing.x, s.landing.z), key(s.level, s.foot.x, s.foot.z));
  });
  while (queue.length) {
    const k = queue.pop()!;
    const L = Math.floor(k / (gridW * gridD));
    const rem = k - L * gridW * gridD;
    const z = Math.floor(rem / gridW);
    const x = rem - z * gridW;
    const lvl = plan.levels[L];
    for (let d = 0; d < 4; d++) {
      const nx = x + DIR_DX[d], nz = z + DIR_DZ[d];
      if (!inBounds(plan, nx, nz)) continue;
      if (!PASSABLE[getEdge(lvl, x, z, d as StairDir)]) continue;
      const nk = key(L, nx, nz);
      if (!seen[nk]) { seen[nk] = 1; count++; queue.push(nk); }
    }
    const via = stairAt.get(k);
    if (via !== undefined && !seen[via]) { seen[via] = 1; count++; queue.push(via); }
  }
  return count === n;
}

function featureCell(plan: HousePlan, f: Feature): number {
  const x = Math.min(plan.gridW - 1, Math.max(0, Math.floor(f.x / plan.cell)));
  const z = Math.min(plan.gridD - 1, Math.max(0, Math.floor(f.z / plan.cell)));
  return cellIndex(plan, x, z);
}

// ------------------------------------------------------------------ level
function makeLevel(
  plan: HousePlan, rng: Rng, index: number, theme: Theme, floorY: number, height: number
): LevelPlan {
  const { gridW, gridD } = plan;
  const level: LevelPlan = {
    index, theme, floorY, height,
    rooms: [],
    roomOf: new Int32Array(gridW * gridD).fill(-1),
    wallsX: Array.from({ length: gridW + 1 }, () => new Array<WallType>(gridD).fill("open")),
    wallsZ: Array.from({ length: gridW }, () => new Array<WallType>(gridD + 1).fill("open")),
    floorHole: new Array(gridW * gridD).fill(false),
    ceilingHole: new Array(gridW * gridD).fill(false),
    features: [],
  };

  // BSP partition into rooms. Bigger rooms on statue/cloud levels.
  const minSize = theme === "statues" || theme === "clouds" ? 3 : 2;
  const maxSize = theme === "statues" ? 7 : 6;
  bsp(rng, level, 0, 0, gridW, gridD, minSize, maxSize);

  // Outer shell: solid, with clerestory windows scattered on upper levels.
  for (let z = 0; z < gridD; z++) {
    level.wallsX[0][z] = "solid";
    level.wallsX[gridW][z] = "solid";
  }
  for (let x = 0; x < gridW; x++) {
    level.wallsZ[x][0] = "solid";
    level.wallsZ[x][gridD] = "solid";
  }
  if (theme === "aviary" || theme === "clouds") {
    for (let z = 0; z < gridD; z++) {
      if (rng.chance(0.5)) level.wallsX[0][z] = "window";
      if (rng.chance(0.5)) level.wallsX[gridW][z] = "window";
    }
    for (let x = 0; x < gridW; x++) {
      if (rng.chance(0.5)) level.wallsZ[x][0] = "window";
      if (rng.chance(0.5)) level.wallsZ[x][gridD] = "window";
    }
  }

  // Interior walls along room boundaries.
  for (let x = 1; x < gridW; x++) {
    for (let z = 0; z < gridD; z++) {
      const a = level.roomOf[cellIndex(plan, x - 1, z)];
      const b = level.roomOf[cellIndex(plan, x, z)];
      if (a !== b) level.wallsX[x][z] = "solid";
    }
  }
  for (let x = 0; x < gridW; x++) {
    for (let z = 1; z < gridD; z++) {
      const a = level.roomOf[cellIndex(plan, x, z - 1)];
      const b = level.roomOf[cellIndex(plan, x, z)];
      if (a !== b) level.wallsZ[x][z] = "solid";
    }
  }

  connectRooms(plan, rng, level);
  decorate(plan, rng, level);
  return level;
}

function bsp(
  rng: Rng, level: LevelPlan, x: number, z: number, w: number, d: number,
  minSize: number, maxSize: number
): void {
  const canSplitW = w > maxSize || (w >= minSize * 2 && rng.chance(0.75));
  const canSplitD = d > maxSize || (d >= minSize * 2 && rng.chance(0.75));
  if (!canSplitW && !canSplitD) {
    const id = level.rooms.length;
    level.rooms.push({ id, x, z, w, d });
    for (let i = x; i < x + w; i++) {
      for (let j = z; j < z + d; j++) level.roomOf[i + j * level.wallsZ.length] = id;
    }
    return;
  }
  const splitVertical = canSplitW && (!canSplitD || (w >= d ? true : rng.chance(0.3)));
  if (splitVertical) {
    const cut = rng.int(minSize, w - minSize);
    bsp(rng, level, x, z, cut, d, minSize, maxSize);
    bsp(rng, level, x + cut, z, w - cut, d, minSize, maxSize);
  } else {
    const cut = rng.int(minSize, d - minSize);
    bsp(rng, level, x, z, w, cut, minSize, maxSize);
    bsp(rng, level, x, z + cut, w, d - cut, minSize, maxSize);
  }
}

/** Spanning tree of doorways over room adjacency + extra arches for loops. */
function connectRooms(plan: HousePlan, rng: Rng, level: LevelPlan): void {
  const { gridW, gridD } = plan;
  interface Adj { a: number; b: number; edges: { x: number; z: number; dir: StairDir }[] }
  const adjMap = new Map<string, Adj>();

  const note = (a: number, b: number, x: number, z: number, dir: StairDir) => {
    if (a === b || a < 0 || b < 0) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    let adj = adjMap.get(key);
    if (!adj) { adj = { a: Math.min(a, b), b: Math.max(a, b), edges: [] }; adjMap.set(key, adj); }
    adj.edges.push({ x, z, dir });
  };

  for (let x = 1; x < gridW; x++) {
    for (let z = 0; z < gridD; z++) {
      note(level.roomOf[cellIndex(plan, x - 1, z)], level.roomOf[cellIndex(plan, x, z)], x - 1, z, 0);
    }
  }
  for (let x = 0; x < gridW; x++) {
    for (let z = 1; z < gridD; z++) {
      note(level.roomOf[cellIndex(plan, x, z - 1)], level.roomOf[cellIndex(plan, x, z)], x, z - 1, 1);
    }
  }

  // Kruskal-ish: shuffle adjacencies, union-find, open a door on tree edges.
  const parent = level.rooms.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const adjs = rng.shuffle([...adjMap.values()]);
  const openDoor = (adj: Adj, type: WallType) => {
    const e = rng.pick(adj.edges);
    setEdge(level, e.x, e.z, e.dir, type);
  };

  for (const adj of adjs) {
    const ra = find(adj.a), rb = find(adj.b);
    if (ra !== rb) {
      parent[ra] = rb;
      openDoor(adj, rng.chance(0.45) ? "arch" : "door");
    } else if (rng.chance(0.35)) {
      // Extra connection for loops — long sightlines, very Piranesi.
      openDoor(adj, rng.pick(["arch", "door", "colonnade"] as const));
    }
  }

  // Occasionally dissolve a whole shared wall into a colonnade (grand connected halls).
  for (const adj of adjs) {
    if (adj.edges.length >= 3 && rng.chance(level.theme === "statues" ? 0.25 : 0.12)) {
      for (const e of adj.edges) setEdge(level, e.x, e.z, e.dir, "colonnade");
    }
  }
}

// ------------------------------------------------------------------ decor
function decorate(plan: HousePlan, rng: Rng, level: LevelPlan): void {
  const { cell } = plan;
  const statueDensity: Record<Theme, number> = { drowned: 0.45, statues: 1.35, aviary: 0.55, clouds: 0.4 };

  for (const room of level.rooms) {
    const area = room.w * room.d;

    // Statues line the walls of each room, facing inward.
    const density = statueDensity[level.theme];
    forEachWallSlot(room, (wx, wz, rot) => {
      if (!rng.chance(density * 0.55)) return;
      level.features.push({
        kind: rng.chance(0.78) ? "statue" : rng.chance(0.5) ? "urn" : "lantern",
        x: wx * cell, z: wz * cell, rotY: rot,
        variant: rng.int(0, 4),
        scale: rng.range(0.92, 1.25),
      });
    });

    // Center pieces in big rooms.
    const cx = (room.x + room.w / 2) * cell;
    const cz = (room.z + room.d / 2) * cell;
    if (area >= 9 && rng.chance(0.5)) {
      level.features.push({
        kind: level.theme === "statues" ? "statue" : rng.pick(["altar", "statue", "urn"] as const),
        x: cx, z: cz, rotY: rng.range(0, Math.PI * 2), variant: rng.int(0, 4), scale: rng.range(1.5, 2.2),
      });
    }

    // Braziers near room corners on darker levels (they carry the lighting).
    if (level.theme === "drowned" || level.theme === "statues") {
      if (rng.chance(area >= 6 ? 0.75 : 0.4)) {
        const bx = (room.x + 0.5 + rng.int(0, room.w - 1)) * cell;
        const bz = (room.z + 0.5 + rng.int(0, room.d - 1)) * cell;
        level.features.push({ kind: "brazier", x: bx, z: bz, rotY: 0, variant: 0, scale: 1.6 });
      }
    }

    // Benches for contemplation.
    if (rng.chance(0.25)) {
      level.features.push({
        kind: "bench",
        x: cx + rng.range(-1.5, 1.5), z: cz + rng.range(-1.5, 1.5),
        rotY: rng.int(0, 3) * Math.PI / 2, variant: 0, scale: 1.4,
      });
    }

    // Interior colonnade rows across very large rooms.
    if (area >= 12 && rng.chance(0.6)) {
      const along = room.w >= room.d;
      const lanes = Math.min(2, Math.floor((along ? room.d : room.w) / 2));
      for (let lane = 1; lane <= lanes; lane++) {
        const t = lane / (lanes + 1);
        for (let k = 0; k <= (along ? room.w : room.d) * 2; k++) {
          const fx = along ? (room.x + k / 2) * cell : (room.x + t * room.w) * cell;
          const fz = along ? (room.z + t * room.d) * cell : (room.z + k / 2) * cell;
          level.features.push({ kind: "column", x: fx, z: fz, rotY: 0, variant: 0, scale: 1 });
        }
      }
    }
  }

  // Keep features out of doorway slots — nudge: drop any feature too close to a passable edge opening.
  level.features = level.features.filter((f) => !blocksDoorway(plan, level, f));
}

/** Slots along the inside of a room's walls: position (in cell units) + inward facing rotation. */
function forEachWallSlot(
  room: Room,
  cb: (x: number, z: number, rotY: number) => void
): void {
  const inset = 0.18; // fraction of a cell off the wall
  for (let i = 0; i < room.w; i++) {
    cb(room.x + i + 0.5, room.z + inset, 0);            // north wall, face +z
    cb(room.x + i + 0.5, room.z + room.d - inset, Math.PI); // south wall, face -z
  }
  for (let j = 0; j < room.d; j++) {
    cb(room.x + inset, room.z + j + 0.5, Math.PI / 2);  // west wall, face +x
    cb(room.x + room.w - inset, room.z + j + 0.5, -Math.PI / 2);
  }
}

function blocksDoorway(plan: HousePlan, level: LevelPlan, f: Feature): boolean {
  const { cell } = plan;
  const x = Math.floor(f.x / cell), z = Math.floor(f.z / cell);
  if (!inBounds(plan, x, z)) return true;
  if (level.floorHole[cellIndex(plan, x, z)]) return true;
  // Near an edge with an opening? Check distance to each of the 4 cell edges.
  const lx = f.x - x * cell, lz = f.z - z * cell;
  const near: [number, StairDir][] = [
    [cell - lx, 0], [cell - lz, 1], [lx, 2], [lz, 3],
  ];
  for (const [dist, dir] of near) {
    if (dist < 1.6) {
      const t = getEdge(level, x, z, dir);
      if (PASSABLE[t] && t !== "colonnade") {
        // Within the swing of the opening center?
        const perp = dir === 0 || dir === 2 ? lz : lx;
        if (Math.abs(perp - cell / 2) < 2.4) return true;
      }
    }
  }
  return false;
}
