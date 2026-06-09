/** Shared types for the procedural House plan. Pure data — no engine imports. */

export type Theme = "drowned" | "statues" | "aviary" | "clouds";

/**
 * Wall edge types.
 *  - open: nothing there (rooms flow together / forced stair openings)
 *  - solid: full wall
 *  - door: wall with a tall arched doorway in the middle (passable through opening)
 *  - arch: a grand arch — mostly opening, jambs at the sides (passable, wide)
 *  - window: solid below, open clerestory above (NOT passable)
 *  - colonnade: row of columns, fully passable
 *  - rail: low balustrade guarding stairwell shafts (NOT passable)
 */
export type WallType = "open" | "solid" | "door" | "arch" | "window" | "colonnade" | "rail";

export const PASSABLE: Record<WallType, boolean> = {
  open: true,
  solid: false,
  door: true,
  arch: true,
  window: false,
  colonnade: true,
  rail: false,
};

/** Half-width of the walkable opening (in meters) for passable edge types; Infinity = whole edge. */
export function openingHalfWidth(t: WallType, cell: number): number {
  switch (t) {
    case "open":
    case "colonnade":
      return Infinity;
    case "door":
      return 1.5;
    case "arch":
      return cell * 0.5 - 1.2; // jambs of 1.2m at each end
    default:
      return 0;
  }
}

export interface Room {
  id: number;
  x: number; // cell coords of min corner
  z: number;
  w: number; // size in cells
  d: number;
}

export type FeatureKind =
  | "statue" // figure on a pedestal
  | "column"
  | "urn"
  | "brazier" // fire basket, emits light
  | "bench"
  | "altar"
  | "lantern";

export interface Feature {
  kind: FeatureKind;
  /** World-space position (x, z); y is the level floor. */
  x: number;
  z: number;
  rotY: number;
  /** Which statue variant to use (index into the statue model list), for kind=statue. */
  variant: number;
  scale: number;
}

export type StairDir = 0 | 1 | 2 | 3; // +x, +z, -x, -z

export interface Stair {
  /** Climbs from `level` to `level + 1`. */
  level: number;
  dir: StairDir;
  /** Cell at the base, where you step onto the stair. */
  foot: { x: number; z: number };
  /** Two run cells the ramp ascends across, in climb order. */
  run: [{ x: number; z: number }, { x: number; z: number }];
  /** Cell on level+1 where you arrive (has solid floor). */
  landing: { x: number; z: number };
}

export interface LevelPlan {
  index: number;
  theme: Theme;
  /** Y of the top surface of this level's floor. */
  floorY: number;
  /** Clear height from floor to the next floor's underside (approx; includes slab). */
  height: number;
  rooms: Room[];
  /** cell index (x + z*gridW) -> room id */
  roomOf: Int32Array;
  /**
   * Walls perpendicular to X: wallsX[x][z] is the edge between cell (x-1,z) and (x,z).
   * Dimensions (gridW+1) x gridD. x=0 and x=gridW are the outer shell.
   */
  wallsX: WallType[][];
  /** Walls perpendicular to Z: wallsZ[x][z] between (x,z-1) and (x,z). Dimensions gridW x (gridD+1). */
  wallsZ: WallType[][];
  /** Per-cell: true if this level's floor has a hole (open to the level below). */
  floorHole: boolean[];
  /** Per-cell: true if the ceiling above this level is open (only meaningful on the top level → oculi). */
  ceilingHole: boolean[];
  features: Feature[];
}

export interface HousePlan {
  seed: number;
  gridW: number;
  gridD: number;
  /** Cell size in meters. */
  cell: number;
  /** Slab thickness in meters. */
  slab: number;
  levels: LevelPlan[];
  stairs: Stair[];
  /** Mean water surface Y on the drowned level. Tide oscillates around this. */
  waterBaseY: number;
  tideAmplitude: number;
}

export const DIR_DX = [1, 0, -1, 0] as const;
export const DIR_DZ = [0, 1, 0, -1] as const;

export function cellIndex(plan: { gridW: number }, x: number, z: number): number {
  return x + z * plan.gridW;
}

export function inBounds(plan: { gridW: number; gridD: number }, x: number, z: number): boolean {
  return x >= 0 && x < plan.gridW && z >= 0 && z < plan.gridD;
}

/**
 * The wall edge between cell (x,z) and its neighbor in direction dir, on a level.
 * Returns a getter/setter pair target so callers can read or write the type.
 */
export function edgeRef(
  level: LevelPlan,
  x: number,
  z: number,
  dir: StairDir
): { arr: WallType[][]; i: number; j: number } {
  switch (dir) {
    case 0: return { arr: level.wallsX, i: x + 1, j: z }; // between (x,z) and (x+1,z)
    case 2: return { arr: level.wallsX, i: x, j: z };     // between (x-1,z) and (x,z)
    case 1: return { arr: level.wallsZ, i: x, j: z + 1 };
    case 3: return { arr: level.wallsZ, i: x, j: z };
  }
}

export function getEdge(level: LevelPlan, x: number, z: number, dir: StairDir): WallType {
  const { arr, i, j } = edgeRef(level, x, z, dir);
  return arr[i][j];
}

export function setEdge(level: LevelPlan, x: number, z: number, dir: StairDir, t: WallType): void {
  const { arr, i, j } = edgeRef(level, x, z, dir);
  arr[i][j] = t;
}
