/**
 * Birds for the tall halls — dark silhouettes with flapping wings, wheeling
 * slow circuits inside the aviary-level rooms. Deliberately simple geometry;
 * the motion sells it.
 */

import {
  Scene, TransformNode, MeshBuilder, StandardMaterial, Color3, Mesh, Vector3,
} from "@babylonjs/core";
import { HousePlan } from "../gen/types";
import { Rng } from "../gen/rng";

interface Bird {
  node: TransformNode;
  wingL: Mesh;
  wingR: Mesh;
  centre: Vector3;
  radius: number;
  speed: number;
  phase: number;
  flap: number;
  bobPhase: number;
  yBase: number;
}

export interface Birds {
  update(t: number): void;
}

export function createBirds(scene: Scene, plan: HousePlan, count = 34): Birds {
  const rng = new Rng(plan.seed ^ 0xb12d5);
  const aviary = plan.levels.find((l) => l.theme === "aviary") ?? plan.levels[plan.levels.length - 1];

  const mat = new StandardMaterial("birdMat", scene);
  mat.diffuseColor = new Color3(0.05, 0.06, 0.08);
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.02, 0.02, 0.03);
  mat.backFaceCulling = false;

  // Rooms big enough to wheel around in.
  const rooms = aviary.rooms.filter((r) => r.w * r.d >= 6);
  const birds: Bird[] = [];

  for (let i = 0; i < count && rooms.length > 0; i++) {
    const room = rng.pick(rooms);
    const node = new TransformNode(`bird${i}`, scene);
    const body = MeshBuilder.CreateBox(`b${i}b`, { width: 0.65, height: 0.12, depth: 0.16 }, scene);
    body.material = mat;
    body.parent = node;
    const mkWing = (side: number): Mesh => {
      const w = MeshBuilder.CreatePlane(`b${i}w${side}`, { width: 0.8, height: 0.34 }, scene);
      w.material = mat;
      w.parent = node;
      w.rotation.x = Math.PI / 2;
      w.position.z = side * 0.42;
      w.setPivotPoint(new Vector3(0, 0, -side * 0.42));
      return w;
    };
    const cx = (room.x + room.w / 2) * plan.cell;
    const cz = (room.z + room.d / 2) * plan.cell;
    const maxR = Math.min(room.w, room.d) * plan.cell * 0.5 - 2.5;
    birds.push({
      node,
      wingL: mkWing(1),
      wingR: mkWing(-1),
      centre: new Vector3(cx, 0, cz),
      radius: rng.range(Math.max(1.5, maxR * 0.4), Math.max(2, maxR)),
      speed: rng.range(0.25, 0.6) * (rng.chance(0.5) ? 1 : -1),
      phase: rng.range(0, Math.PI * 2),
      flap: rng.range(5, 9),
      bobPhase: rng.range(0, Math.PI * 2),
      yBase: aviary.floorY + rng.range(aviary.height * 0.45, aviary.height * 0.85),
    });
  }

  return {
    update(t: number) {
      for (const b of birds) {
        const a = b.phase + t * b.speed;
        const x = b.centre.x + Math.cos(a) * b.radius;
        const z = b.centre.z + Math.sin(a) * b.radius;
        const y = b.yBase + Math.sin(t * 0.7 + b.bobPhase) * 1.6;
        b.node.position.set(x, y, z);
        // face along the tangent of the circle
        const dir = b.speed > 0 ? 1 : -1;
        b.node.rotation.y = -a - dir * Math.PI / 2;
        b.node.rotation.z = -dir * 0.18; // bank into the turn
        const flap = Math.sin(t * b.flap + b.phase) * 0.85;
        b.wingL.rotation.z = flap;
        b.wingR.rotation.z = -flap;
      }
    },
  };
}
