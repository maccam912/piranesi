/**
 * Statues and props: Kenney Graveyard Kit GLBs, merged to single meshes,
 * normalized to a target height, re-clothed in marble (or bronze for the
 * braziers) and scattered as thin instances. Pedestals are procedural.
 */

import {
  Scene, Mesh, Matrix, Quaternion, Vector3, MeshBuilder, StandardMaterial,
  SceneLoader, PointLight, Color3, ParticleSystem, DynamicTexture, Texture, Color4,
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { HousePlan, Feature } from "../gen/types";
import { HouseMaterials } from "./materials";

const STATUE_MODELS = [
  "character-keeper", "character-skeleton", "character-vampire",
  "character-zombie", "character-ghost",
];

const PROP_MODELS: Record<string, { file: string; height: number }> = {
  urn: { file: "urn-round", height: 1.5 },
  urn2: { file: "urn-square", height: 1.5 },
  bench: { file: "bench", height: 0.9 },
  altar: { file: "altar-stone", height: 1.4 },
  lantern: { file: "lantern-candle", height: 1.0 },
  brazier: { file: "fire-basket", height: 1.2 },
};

async function loadMerged(scene: Scene, file: string): Promise<Mesh> {
  const res = await SceneLoader.ImportMeshAsync("", "assets/models/", `${file}.glb`, scene);
  const meshes = res.meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    m.bakeTransformIntoVertices(m.computeWorldMatrix(true));
    m.parent = null;
  }
  const merged = meshes.length > 1
    ? Mesh.MergeMeshes(meshes, true, true, undefined, false, false)!
    : meshes[0];
  // Drop loader leftovers (root transform nodes).
  for (const m of res.meshes) if (m !== merged && !m.isDisposed()) m.dispose();
  merged.setEnabled(false);
  merged.isPickable = false;
  return merged;
}

/** Scale matrix that normalizes the mesh to `height` meters tall, feet at y=0. */
function normMatrix(mesh: Mesh, height: number): { scale: number; liftY: number } {
  const bb = mesh.getBoundingInfo().boundingBox;
  const h = bb.maximum.y - bb.minimum.y;
  const scale = height / Math.max(h, 1e-4);
  return { scale, liftY: -bb.minimum.y * scale };
}

export interface BrazierInfo {
  pos: Vector3;
  light: PointLight;
  fire: ParticleSystem;
}

export interface StatueWorld {
  braziers: BrazierInfo[];
}

export async function buildStatues(
  scene: Scene, plan: HousePlan, mats: HouseMaterials
): Promise<StatueWorld> {
  const statueMeshes = await Promise.all(STATUE_MODELS.map((f) => loadMerged(scene, f)));
  const propEntries = Object.entries(PROP_MODELS);
  const propMeshes = new Map<string, Mesh>();
  for (const [key, spec] of propEntries) propMeshes.set(key, await loadMerged(scene, spec.file));

  const statueBins: Matrix[][] = STATUE_MODELS.map(() => []);
  const propBins = new Map<string, Matrix[]>(propEntries.map(([k]) => [k, []]));
  const pedestals: Matrix[] = [];
  const braziers: BrazierInfo[] = [];

  const place = (bins: Matrix[], mesh: Mesh, f: Feature, y: number, height: number) => {
    const { scale, liftY } = normMatrix(mesh, height * f.scale);
    bins.push(Matrix.Compose(
      new Vector3(scale, scale, scale),
      Quaternion.FromEulerAngles(0, f.rotY, 0),
      new Vector3(f.x, y + liftY, f.z)
    ));
  };

  for (const lvl of plan.levels) {
    for (const f of lvl.features) {
      switch (f.kind) {
        case "statue": {
          const v = f.variant % statueMeshes.length;
          const pedH = 1.0 * f.scale;
          const pedW = 1.6 * f.scale;
          pedestals.push(Matrix.Compose(
            new Vector3(pedW, pedH, pedW), Quaternion.Identity(),
            new Vector3(f.x, lvl.floorY + pedH / 2, f.z)
          ));
          pedestals.push(Matrix.Compose(
            new Vector3(pedW + 0.3, 0.18, pedW + 0.3), Quaternion.Identity(),
            new Vector3(f.x, lvl.floorY + 0.09, f.z)
          ));
          place(statueBins[v], statueMeshes[v], f, lvl.floorY + pedH, 2.7);
          break;
        }
        case "urn":
          place(propBins.get(f.variant % 2 === 0 ? "urn" : "urn2")!,
            propMeshes.get(f.variant % 2 === 0 ? "urn" : "urn2")!, f, lvl.floorY, 1.5);
          break;
        case "bench":
          place(propBins.get("bench")!, propMeshes.get("bench")!, f, lvl.floorY, 0.9);
          break;
        case "altar":
          place(propBins.get("altar")!, propMeshes.get("altar")!, f, lvl.floorY, 1.4);
          break;
        case "lantern":
          place(propBins.get("lantern")!, propMeshes.get("lantern")!, f, lvl.floorY, 1.6);
          break;
        case "brazier": {
          place(propBins.get("brazier")!, propMeshes.get("brazier")!, f, lvl.floorY, 1.3 * f.scale / 1.6);
          const firePos = new Vector3(f.x, lvl.floorY + 1.25, f.z);
          const light = new PointLight(`brazier-${braziers.length}`, firePos.add(new Vector3(0, 0.5, 0)), scene);
          light.diffuse = new Color3(1.0, 0.55, 0.22);
          light.specular = new Color3(1.0, 0.6, 0.3);
          light.intensity = 26;
          light.range = 32;
          light.setEnabled(false);
          braziers.push({ pos: firePos, light, fire: makeFire(scene, firePos) });
          break;
        }
        case "column":
          break; // handled by buildColumns
      }
    }
  }

  // Commit thin instances with marble/bronze overrides.
  statueMeshes.forEach((mesh, i) => {
    mesh.material = mats.marbleStatue;
    commit(mesh, statueBins[i]);
  });
  for (const [key] of propEntries) {
    const mesh = propMeshes.get(key)!;
    mesh.material = key === "brazier" || key === "lantern" ? mats.bronze : mats.marbleStatue;
    commit(mesh, propBins.get(key)!);
  }
  const ped = MeshBuilder.CreateBox("pedestal", { size: 1 }, scene);
  ped.material = mats.marble;
  commit(ped, pedestals);

  // Glowing coals — emissive squashed spheres the GlowLayer picks up, so
  // braziers read as embers from across a dark hall even when unlit.
  if (braziers.length) {
    const coals = MeshBuilder.CreateSphere("coals", { diameter: 1, segments: 8 }, scene);
    const coalMat = new StandardMaterial("coalMat", scene);
    coalMat.emissiveColor = new Color3(1.0, 0.42, 0.1);
    coalMat.diffuseColor = Color3.Black();
    coalMat.disableLighting = true;
    coals.material = coalMat;
    const ms = braziers.map((b) => Matrix.Compose(
      new Vector3(0.6, 0.22, 0.6), Quaternion.Identity(),
      b.pos.add(new Vector3(0, -0.12, 0))
    ));
    const buf = new Float32Array(ms.length * 16);
    ms.forEach((m, i) => m.copyToArray(buf, i * 16));
    coals.thinInstanceSetBuffer("matrix", buf, 16, true);
    coals.isPickable = false;
  }

  return { braziers };
}

function commit(mesh: Mesh, matrices: Matrix[]): void {
  if (matrices.length === 0) { mesh.setEnabled(false); return; }
  const buf = new Float32Array(matrices.length * 16);
  matrices.forEach((m, i) => m.copyToArray(buf, i * 16));
  mesh.setEnabled(true);
  mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
  mesh.thinInstanceRefreshBoundingInfo(false);
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.freezeWorldMatrix();
  mesh.metadata = { castsShadows: true };
}

/** Soft round-particle texture shared by all the fires. */
let flareTex: Texture | null = null;
function getFlare(scene: Scene): Texture {
  if (flareTex) return flareTex;
  const dt = new DynamicTexture("flare", { width: 64, height: 64 }, scene, false);
  const ctx = dt.getContext();
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,240,220,1)");
  g.addColorStop(0.4, "rgba(255,180,90,0.55)");
  g.addColorStop(1, "rgba(255,120,30,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  dt.update();
  dt.hasAlpha = true;
  flareTex = dt;
  return dt;
}

function makeFire(scene: Scene, pos: Vector3): ParticleSystem {
  const ps = new ParticleSystem("fire", 60, scene);
  ps.particleTexture = getFlare(scene);
  ps.emitter = pos.clone();
  ps.minEmitBox = new Vector3(-0.22, 0, -0.22);
  ps.maxEmitBox = new Vector3(0.22, 0.15, 0.22);
  ps.color1 = new Color4(1, 0.7, 0.3, 0.9);
  ps.color2 = new Color4(1, 0.4, 0.1, 0.8);
  ps.colorDead = new Color4(0.3, 0.05, 0, 0);
  ps.minSize = 0.35; ps.maxSize = 1.0;
  ps.minLifeTime = 0.35; ps.maxLifeTime = 0.9;
  ps.emitRate = 70;
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.direction1 = new Vector3(-0.1, 1.1, -0.1);
  ps.direction2 = new Vector3(0.1, 1.8, 0.1);
  ps.minEmitPower = 0.4; ps.maxEmitPower = 0.9;
  ps.updateSpeed = 0.012;
  ps.stop();
  return ps;
}
