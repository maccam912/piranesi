import { describe, it, expect } from "vitest";
import { generateHouse } from "../src/gen/house";
import {
  HousePlan, cellIndex, getEdge, PASSABLE, DIR_DX, DIR_DZ, StairDir, inBounds,
} from "../src/gen/types";
import { step, Walker, groundHeight, levelAt, stairHeightAt } from "../src/gen/walk";

const SEEDS = [1, 2, 7, 42, 1337, 99999, 123456, 2026];

function plans(): HousePlan[] {
  return SEEDS.map((seed) => generateHouse({ seed }));
}

describe("generation determinism", () => {
  it("same seed produces identical plans", () => {
    const a = generateHouse({ seed: 42 });
    const b = generateHouse({ seed: 42 });
    expect(JSON.stringify({ ...a, roomOf: undefined })).toEqual(
      JSON.stringify({ ...b, roomOf: undefined })
    );
  });
  it("different seeds differ", () => {
    const a = generateHouse({ seed: 1 });
    const b = generateHouse({ seed: 2 });
    expect(JSON.stringify(a.stairs)).not.toEqual(JSON.stringify(b.stairs));
  });
});

describe("stair geometry", () => {
  it("every stair has in-bounds, non-overlapping cells and a solid landing", () => {
    for (const plan of plans()) {
      for (const s of plan.stairs) {
        const hi = plan.levels[s.level + 1];
        const all = [s.foot, ...s.run, s.landing];
        for (const c of all) expect(inBounds(plan, c.x, c.z)).toBe(true);
        // Landing floor must be solid on the upper level.
        expect(hi.floorHole[cellIndex(plan, s.landing.x, s.landing.z)]).toBe(false);
        // The shaft above the run must be open.
        for (const c of s.run) {
          expect(hi.floorHole[cellIndex(plan, c.x, c.z)]).toBe(true);
        }
        // The ceiling above the foot must be intact (you stand under roof at the base).
        expect(hi.floorHole[cellIndex(plan, s.foot.x, s.foot.z)]).toBe(false);
      }
    }
  });

  it("no two stairs share reserved cells on the same level", () => {
    for (const plan of plans()) {
      const lower = new Map<string, number>();
      for (const s of plan.stairs) {
        for (const c of [s.foot, ...s.run]) {
          const key = `${s.level}:${c.x}:${c.z}`;
          expect(lower.has(key), `overlap at ${key} seed=${plan.seed}`).toBe(false);
          lower.set(key, 1);
        }
        for (const c of [...s.run, s.landing]) {
          const key = `${s.level + 1}:${c.x}:${c.z}`;
          expect(lower.has(key), `overlap at ${key} seed=${plan.seed}`).toBe(false);
          lower.set(key, 1);
        }
      }
    }
  });

  it("the climb path crosses only passable edges (no stair runs into a wall)", () => {
    for (const plan of plans()) {
      for (const s of plan.stairs) {
        const lo = plan.levels[s.level];
        const hi = plan.levels[s.level + 1];
        // foot -> run1 and run1 -> run2 on the lower level
        expect(PASSABLE[getEdge(lo, s.foot.x, s.foot.z, s.dir)]).toBe(true);
        expect(PASSABLE[getEdge(lo, s.run[0].x, s.run[0].z, s.dir)]).toBe(true);
        // run1 -> run2 (open shaft) and run2 -> landing on the upper level
        expect(PASSABLE[getEdge(hi, s.run[0].x, s.run[0].z, s.dir)]).toBe(true);
        expect(PASSABLE[getEdge(hi, s.run[1].x, s.run[1].z, s.dir)]).toBe(true);
      }
    }
  });

  it("ramp height is continuous from lower floor to upper floor", () => {
    for (const plan of plans()) {
      for (const s of plan.stairs) {
        const lo = plan.levels[s.level];
        const hi = plan.levels[s.level + 1];
        const midX = (s.run[0].x + 0.5) * plan.cell + DIR_DX[s.dir] * -plan.cell * 0.499;
        const midZ = (s.run[0].z + 0.5) * plan.cell + DIR_DZ[s.dir] * -plan.cell * 0.499;
        const base = stairHeightAt(plan, s, midX, midZ)!;
        expect(base).toBeGreaterThanOrEqual(lo.floorY - 0.01);
        expect(base).toBeLessThanOrEqual(lo.floorY + 0.2);
        const topX = (s.run[1].x + 0.5) * plan.cell + DIR_DX[s.dir] * plan.cell * 0.499;
        const topZ = (s.run[1].z + 0.5) * plan.cell + DIR_DZ[s.dir] * plan.cell * 0.499;
        const top = stairHeightAt(plan, s, topX, topZ)!;
        expect(top).toBeGreaterThanOrEqual(hi.floorY - 0.2);
        expect(top).toBeLessThanOrEqual(hi.floorY + 0.01);
      }
    }
  });

  it("no feature stands on stair cells", () => {
    for (const plan of plans()) {
      for (const s of plan.stairs) {
        const lo = plan.levels[s.level];
        const hi = plan.levels[s.level + 1];
        const loCells = new Set([s.foot, ...s.run].map((c) => cellIndex(plan, c.x, c.z)));
        const hiCells = new Set([...s.run, s.landing].map((c) => cellIndex(plan, c.x, c.z)));
        for (const f of lo.features) {
          const ci = cellIndex(plan, Math.floor(f.x / plan.cell), Math.floor(f.z / plan.cell));
          expect(loCells.has(ci), `feature ${f.kind} on stair, seed=${plan.seed}`).toBe(false);
        }
        for (const f of hi.features) {
          const ci = cellIndex(plan, Math.floor(f.x / plan.cell), Math.floor(f.z / plan.cell));
          expect(hiCells.has(ci), `feature ${f.kind} on landing/shaft, seed=${plan.seed}`).toBe(false);
        }
      }
    }
  });
});

describe("connectivity", () => {
  it("every cell on every level is reachable from level 0 (doors + stairs)", () => {
    for (const plan of plans()) {
      const { gridW, gridD } = plan;
      const nLevels = plan.levels.length;
      const seen = new Set<number>();
      const key = (L: number, x: number, z: number) => (L * gridD + z) * gridW + x;
      const start = { L: 0, x: 0, z: 0 };
      const queue = [start];
      seen.add(key(0, 0, 0));
      while (queue.length) {
        const { L, x, z } = queue.shift()!;
        const lvl = plan.levels[L];
        for (let dir = 0 as StairDir; dir < 4; dir++) {
          const nx = x + DIR_DX[dir], nz = z + DIR_DZ[dir];
          if (!inBounds(plan, nx, nz)) continue;
          if (!PASSABLE[getEdge(lvl, x, z, dir as StairDir)]) continue;
          const k = key(L, nx, nz);
          if (!seen.has(k)) { seen.add(k); queue.push({ L, x: nx, z: nz }); }
        }
        for (const s of plan.stairs) {
          if (s.level === L && s.foot.x === x && s.foot.z === z) {
            const k = key(L + 1, s.landing.x, s.landing.z);
            if (!seen.has(k)) { seen.add(k); queue.push({ L: L + 1, x: s.landing.x, z: s.landing.z }); }
          }
          if (s.level + 1 === L && s.landing.x === x && s.landing.z === z) {
            const k = key(L - 1, s.foot.x, s.foot.z);
            if (!seen.has(k)) { seen.add(k); queue.push({ L: L - 1, x: s.foot.x, z: s.foot.z }); }
          }
        }
      }
      expect(seen.size, `seed=${plan.seed}`).toBe(nLevels * gridW * gridD);
    }
  });
});

describe("walking simulation (the real test: climb every stair)", () => {
  /** Walk the simulated player along the stair centerline; they must arrive on the landing. */
  function climb(plan: HousePlan, si: number): Walker {
    const s = plan.stairs[si];
    const lo = plan.levels[s.level];
    const dx = DIR_DX[s.dir], dz = DIR_DZ[s.dir];
    const w: Walker = {
      x: (s.foot.x + 0.5) * plan.cell,
      z: (s.foot.z + 0.5) * plan.cell,
      y: lo.floorY,
      vy: 0,
      grounded: true,
    };
    // Walk forward at 3 m/s for up to 30 simulated seconds (more than enough for 3.5 cells).
    const dt = 1 / 60;
    const speed = 3;
    const targetX = (s.landing.x + 0.5) * plan.cell;
    const targetZ = (s.landing.z + 0.5) * plan.cell;
    for (let i = 0; i < 30 * 60; i++) {
      step(plan, w, dx * speed * dt, dz * speed * dt, dt);
      if (Math.abs(w.x - targetX) < 0.3 && Math.abs(w.z - targetZ) < 0.3) break;
    }
    return w;
  }

  it("a walker reaches the upper landing on every stair, every seed", () => {
    for (const plan of plans()) {
      plan.stairs.forEach((s, i) => {
        const hi = plan.levels[s.level + 1];
        const w = climb(plan, i);
        const msg = `seed=${plan.seed} stair#${i} L${s.level} dir=${s.dir} ended at (${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)}), landing=(${s.landing.x},${s.landing.z}) floorY=${hi.floorY}`;
        // Arrived horizontally at the landing cell…
        expect(Math.floor(w.x / plan.cell), msg).toBe(s.landing.x);
        expect(Math.floor(w.z / plan.cell), msg).toBe(s.landing.z);
        // …standing on the upper floor.
        expect(Math.abs(w.y - hi.floorY), msg).toBeLessThan(0.05);
        expect(levelAt(plan, w.y + 0.5), msg).toBe(s.level + 1);
      });
    }
  });

  it("ground exists everywhere a floor or ramp should be", () => {
    for (const plan of plans()) {
      const lvl0 = plan.levels[0];
      // Sample the whole level-0 floor: never -Infinity inside the shell.
      for (let x = 0.5; x < plan.gridW; x += 1) {
        for (let z = 0.5; z < plan.gridD; z += 1) {
          const g = groundHeight(plan, x * plan.cell, z * plan.cell, lvl0.floorY + 1);
          expect(g).toBeGreaterThan(-Infinity);
        }
      }
    }
  });
});

describe("water", () => {
  it("the tide never floods above the drowned level", () => {
    for (const plan of plans()) {
      const top = plan.waterBaseY + plan.tideAmplitude;
      expect(top).toBeLessThan(plan.levels[1].floorY - 1);
      expect(plan.waterBaseY - plan.tideAmplitude).toBeGreaterThan(plan.levels[0].floorY - plan.slab);
    }
  });
});
