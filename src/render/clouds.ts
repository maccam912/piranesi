/**
 * Indoor clouds for the highest halls — soft billboard puffs with procedural
 * smoke textures, drifting through the rooms, plus thin haze sheets that
 * catch the light from the oculi.
 */

import {
  Scene, Mesh, MeshBuilder, StandardMaterial, DynamicTexture, Color3, Vector3,
} from "@babylonjs/core";
import { HousePlan } from "../gen/types";
import { Rng } from "../gen/rng";

function puffTexture(scene: Scene, seed: number, size = 256): DynamicTexture {
  const dt = new DynamicTexture(`puff${seed}`, { width: size, height: size }, scene, true);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  const rng = new Rng(seed);
  ctx.clearRect(0, 0, size, size);
  // layered soft blobs
  const blobs = 26;
  for (let i = 0; i < blobs; i++) {
    const px = size / 2 + (rng.next() - 0.5) * size * 0.55;
    const py = size / 2 + (rng.next() - 0.5) * size * 0.32;
    const r = rng.range(size * 0.08, size * 0.22);
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    const a = rng.range(0.05, 0.13);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  dt.update();
  dt.hasAlpha = true;
  return dt;
}

interface Puff {
  mesh: Mesh;
  drift: Vector3;
  bobPhase: number;
  home: Vector3;
  range: number;
}

export interface Clouds {
  update(t: number): void;
}

export function createClouds(scene: Scene, plan: HousePlan, count = 18): Clouds {
  const rng = new Rng(plan.seed ^ 0xc10d);
  const lvl = plan.levels[plan.levels.length - 1];
  const w = plan.gridW * plan.cell;
  const d = plan.gridD * plan.cell;

  const textures = [puffTexture(scene, 11), puffTexture(scene, 22), puffTexture(scene, 33)];
  const mats = textures.map((tex, i) => {
    const m = new StandardMaterial(`cloudMat${i}`, scene);
    m.diffuseTexture = tex;
    m.opacityTexture = tex;
    m.emissiveColor = new Color3(0.82, 0.85, 0.9);
    m.diffuseColor = new Color3(0.4, 0.45, 0.55);
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    m.backFaceCulling = false;
    return m;
  });

  const puffs: Puff[] = [];
  for (let i = 0; i < count; i++) {
    const sizeX = rng.range(10, 22);
    const mesh = MeshBuilder.CreatePlane(`cloud${i}`, { width: sizeX, height: sizeX * 0.45 }, scene);
    mesh.material = rng.pick(mats);
    mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    mesh.isPickable = false;
    const home = new Vector3(
      rng.range(w * 0.12, w * 0.88),
      lvl.floorY + rng.range(lvl.height * 0.45, lvl.height * 0.8),
      rng.range(d * 0.12, d * 0.88)
    );
    mesh.position.copyFrom(home);
    puffs.push({
      mesh,
      drift: new Vector3(rng.range(0.15, 0.5) * (rng.chance(0.5) ? 1 : -1), 0, rng.range(0.1, 0.35)),
      bobPhase: rng.range(0, Math.PI * 2),
      home,
      range: rng.range(8, 18),
    });
  }

  // A few faint haze sheets lower down in the cloud halls.
  for (let i = 0; i < 5; i++) {
    const sheet = MeshBuilder.CreatePlane(`haze${i}`, { width: w * 0.7, height: 14 }, scene);
    sheet.material = mats[i % mats.length];
    sheet.position.set(w / 2, lvl.floorY + lvl.height * 0.35 + i * 1.7, d * (0.2 + i * 0.15));
    sheet.visibility = 0.45;
    sheet.isPickable = false;
  }

  return {
    update(t: number) {
      for (const p of puffs) {
        // sinusoidal wander around home — clouds never escape their hall
        p.mesh.position.x = p.home.x + Math.sin(t * 0.05 * p.drift.x * 4 + p.bobPhase) * p.range;
        p.mesh.position.z = p.home.z + Math.cos(t * 0.04 * p.drift.z * 6 + p.bobPhase * 2) * p.range * 0.7;
        p.mesh.position.y = p.home.y + Math.sin(t * 0.1 + p.bobPhase) * 1.2;
      }
    },
  };
}
