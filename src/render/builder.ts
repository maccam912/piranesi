/**
 * Turns a HousePlan into geometry. Everything architectural is thin instances
 * of three master meshes (marble box, wet-stone box, marble cylinder), so the
 * whole House is a handful of draw calls.
 */

import {
  Scene, Mesh, MeshBuilder, Matrix, Quaternion, Vector3,
} from "@babylonjs/core";
import { HousePlan, LevelPlan, WallType, cellIndex, DIR_DX, DIR_DZ } from "../gen/types";
import { HouseMaterials } from "./materials";

interface Bins {
  marble: Matrix[];
  wet: Matrix[];
  cyl: Matrix[];
}

function box(bin: Matrix[], cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw = 0, pitch = 0): void {
  const rot = Quaternion.FromEulerAngles(0, yaw, 0);
  if (pitch !== 0) rot.multiplyInPlace(Quaternion.FromEulerAngles(0, 0, pitch));
  bin.push(Matrix.Compose(new Vector3(sx, sy, sz), rot, new Vector3(cx, cy, cz)));
}

export function buildHouse(scene: Scene, plan: HousePlan, mats: HouseMaterials): void {
  const bins: Bins = { marble: [], wet: [], cyl: [] };
  const { cell, slab, gridW, gridD } = plan;

  // ------------------------------------------------------------- floors
  for (const lvl of plan.levels) {
    const bin = lvl.index === 0 ? bins.wet : bins.marble;
    for (let x = 0; x < gridW; x++) {
      for (let z = 0; z < gridD; z++) {
        if (lvl.floorHole[cellIndex(plan, x, z)]) continue;
        box(bin, (x + 0.5) * cell, lvl.floorY - slab / 2, (z + 0.5) * cell, cell, slab, cell);
      }
    }
  }
  // Roof over the top level, except the oculi.
  const top = plan.levels[plan.levels.length - 1];
  const roofY = top.floorY + top.height + slab / 2;
  for (let x = 0; x < gridW; x++) {
    for (let z = 0; z < gridD; z++) {
      if (top.ceilingHole[cellIndex(plan, x, z)]) {
        // Oculus: a rim frame instead of a slab — four narrow boxes around the opening.
        const o = 1.6; // opening half-size
        const cx = (x + 0.5) * cell, cz = (z + 0.5) * cell;
        const w = cell / 2 - o;
        box(bins.marble, cx - (o + w / 2), roofY, cz, w, slab, cell);
        box(bins.marble, cx + (o + w / 2), roofY, cz, w, slab, cell);
        box(bins.marble, cx, roofY, cz - (o + w / 2), 2 * o, slab, w);
        box(bins.marble, cx, roofY, cz + (o + w / 2), 2 * o, slab, w);
        continue;
      }
      box(bins.marble, (x + 0.5) * cell, roofY, (z + 0.5) * cell, cell, slab, cell);
    }
  }

  // ------------------------------------------------------------- walls
  for (const lvl of plan.levels) {
    for (let x = 0; x <= gridW; x++) {
      for (let z = 0; z < gridD; z++) {
        buildWall(plan, bins, lvl, lvl.wallsX[x][z], x * cell, (z + 0.5) * cell, Math.PI / 2);
      }
    }
    for (let x = 0; x < gridW; x++) {
      for (let z = 0; z <= gridD; z++) {
        buildWall(plan, bins, lvl, lvl.wallsZ[x][z], (x + 0.5) * cell, z * cell, 0);
      }
    }
  }

  // ------------------------------------------------------------- stairs
  for (const s of plan.stairs) {
    const lo = plan.levels[s.level];
    const hi = plan.levels[s.level + 1];
    const rise = hi.floorY - lo.floorY;
    const runLen = 2 * cell;
    const dx = DIR_DX[s.dir], dz = DIR_DZ[s.dir];
    const startX = (s.run[0].x + 0.5) * cell - dx * cell / 2;
    const startZ = (s.run[0].z + 0.5) * cell - dz * cell / 2;
    const nSteps = 16;
    const tread = runLen / nSteps;
    const width = cell - 0.9;
    for (let k = 0; k < nSteps; k++) {
      const along = (k + 0.5) * tread;
      const topY = lo.floorY + (rise * (k + 0.5)) / nSteps;
      const h = topY - (lo.floorY - slab);
      box(
        bins.marble,
        startX + dx * along, lo.floorY - slab + h / 2, startZ + dz * along,
        dx !== 0 ? tread : width, h, dz !== 0 ? tread : width
      );
    }
    // Side parapets: tilted long boxes flanking the run. Build the rotation
    // from an explicit basis (climb direction + up) — no quaternion-order games.
    const pLen = Math.sqrt(runLen * runLen + rise * rise) + 0.4;
    const lateral = width / 2 + 0.18;
    const ax = new Vector3(dx * runLen, rise, dz * runLen).normalize();
    const az = Vector3.Cross(ax, Vector3.Up()).normalize();
    const ay = Vector3.Cross(az, ax).normalize();
    for (const side of [-1, 1]) {
      const ox = dz !== 0 ? lateral * side : 0;
      const oz = dx !== 0 ? lateral * side : 0;
      const m = Matrix.FromValues(
        ax.x * pLen, ax.y * pLen, ax.z * pLen, 0,
        ay.x * 1.1, ay.y * 1.1, ay.z * 1.1, 0,
        az.x * 0.36, az.y * 0.36, az.z * 0.36, 0,
        startX + dx * runLen / 2 + ox, lo.floorY + rise / 2 + 0.55, startZ + dz * runLen / 2 + oz, 1
      );
      bins.marble.push(m);
    }
  }

  // --------------------------------------------------------- instantiate
  const masterMarble = MeshBuilder.CreateBox("houseMarble", { size: 1 }, scene);
  masterMarble.material = mats.marble;
  const masterWet = MeshBuilder.CreateBox("houseWet", { size: 1 }, scene);
  masterWet.material = mats.wetStone;
  const masterCyl = MeshBuilder.CreateCylinder("houseCyl", { diameter: 1, height: 1, tessellation: 14 }, scene);
  masterCyl.material = mats.marble;

  applyBin(masterMarble, bins.marble);
  applyBin(masterWet, bins.wet);
  applyBin(masterCyl, bins.cyl);
}

function applyBin(mesh: Mesh, matrices: Matrix[]): void {
  if (matrices.length === 0) { mesh.setEnabled(false); return; }
  const buf = new Float32Array(matrices.length * 16);
  matrices.forEach((m, i) => m.copyToArray(buf, i * 16));
  mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = false;
  mesh.thinInstanceRefreshBoundingInfo(false);
  mesh.freezeWorldMatrix();
  mesh.receiveShadows = true;
  mesh.metadata = { castsShadows: true };
}

/**
 * Build one wall edge. (cx, cz) is the edge midpoint; yaw 0 = wall running
 * along X (perpendicular to Z), PI/2 = running along Z.
 */
function buildWall(
  plan: HousePlan, bins: Bins, lvl: LevelPlan, type: WallType,
  cx: number, cz: number, yaw: number
): void {
  if (type === "open") return;
  const { cell } = plan;
  const H = lvl.height;
  const T = 0.55; // wall thickness
  const y0 = lvl.floorY;
  // helper: place a sub-box at offset `along` (local, centered) with width w, vertical span [a, b]
  const seg = (along: number, w: number, a: number, b: number, thick = T) => {
    const lx = Math.cos(yaw) * along;
    const lz = -Math.sin(yaw) * along; // local +X rotated by yaw about Y (RH)
    box(bins.marble, cx + lx, y0 + (a + b) / 2, cz + lz, w, b - a, thick, yaw);
  };

  switch (type) {
    case "solid":
      seg(0, cell, 0, H);
      seg(0, cell, 0, 0.7, T + 0.3);             // skirting plinth
      seg(0, cell, H - 0.9, H - 0.45, T + 0.35); // cornice molding
      break;
    case "door": {
      const ow = 3.0, oh = Math.min(5, H * 0.62);
      const jamb = (cell - ow) / 2;
      seg(-(ow / 2 + jamb / 2), jamb, 0, H);
      seg(+(ow / 2 + jamb / 2), jamb, 0, H);
      seg(0, ow, oh, H); // lintel
      seg(0, ow + 0.8, oh - 0.35, oh, T + 0.35); // architrave band over the opening
      break;
    }
    case "arch": {
      const jamb = 1.2;
      const oh = H * 0.78;
      seg(-(cell / 2 - jamb / 2), jamb, 0, H);
      seg(+(cell / 2 - jamb / 2), jamb, 0, H);
      seg(0, cell - 2 * jamb, oh, H); // deep lintel
      seg(0, cell - 2 * jamb + 0.8, oh - 0.4, oh, T + 0.4);
      break;
    }
    case "window": {
      const sill = H * 0.52;
      seg(0, cell, 0, sill);
      seg(0, cell + 0.0, sill, sill + 0.3, T + 0.4); // sill cap
      // mullions up to the ceiling
      const n = 3;
      for (let i = 1; i <= n; i++) {
        const t = -cell / 2 + (i * cell) / (n + 1);
        seg(t, 0.32, sill, H, 0.32);
      }
      seg(0, cell, H - 0.4, H);
      break;
    }
    case "colonnade": {
      // Columns at the third-points of the edge, floor to ceiling.
      for (const t of [-cell / 6 - cell / 6, cell / 6 + cell / 6]) {
        colAt(bins, cx + Math.cos(yaw) * t, cz - Math.sin(yaw) * t, y0, H);
      }
      // low stylobate strip the columns stand on
      seg(0, cell, 0, 0.18, 1.2);
      break;
    }
    case "rail": {
      seg(0, cell, 0, 0.2, 0.5);                  // base curb
      seg(0, cell, 0.95, 1.1, 0.34);              // handrail
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const t = -cell / 2 + 0.3 + (i * (cell - 0.6)) / n;
        seg(t, 0.14, 0.2, 0.95, 0.14);            // balusters
      }
      break;
    }
  }
}

/** A full-height column: base, shaft, capital. */
function colAt(bins: Bins, x: number, z: number, y0: number, H: number): void {
  box(bins.marble, x, y0 + 0.25, z, 1.15, 0.5, 1.15);
  box(bins.marble, x, y0 + H - 0.3, z, 1.2, 0.6, 1.2);
  bins.cyl.push(Matrix.Compose(
    new Vector3(0.78, H - 1.1, 0.78),
    Quaternion.Identity(),
    new Vector3(x, y0 + 0.5 + (H - 1.1) / 2, z)
  ));
}

/** Free-standing interior columns (from feature list). */
export function buildColumns(scene: Scene, plan: HousePlan, mats: HouseMaterials): void {
  const bins: Bins = { marble: [], wet: [], cyl: [] };
  for (const lvl of plan.levels) {
    for (const f of lvl.features) {
      if (f.kind !== "column") continue;
      colAt(bins, f.x, f.z, lvl.floorY, lvl.height);
    }
  }
  const boxes = MeshBuilder.CreateBox("colBoxes", { size: 1 }, scene);
  boxes.material = mats.marble;
  applyBin(boxes, bins.marble);
  const cyls = MeshBuilder.CreateCylinder("colCyls", { diameter: 1, height: 1, tessellation: 14 }, scene);
  cyls.material = mats.marble;
  applyBin(cyls, bins.cyl);
}
