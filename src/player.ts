/**
 * First-person controller. All collision/ground logic lives in the pure,
 * unit-tested walker (src/gen/walk.ts); this file only reads input and moves
 * the Babylon camera to follow it. F toggles noclip flight.
 */

import { Scene, UniversalCamera, Vector3 } from "@babylonjs/core";
import { HousePlan } from "./gen/types";
import { Walker, step, spawnPoint, EYE_HEIGHT, groundHeight } from "./gen/walk";

export interface Player {
  camera: UniversalCamera;
  walker: Walker;
  flying: boolean;
  /** meters walked since last footstep sound (consumed by audio) */
  strideAccum: number;
  update(dt: number): void;
}

export function createPlayer(scene: Scene, plan: HousePlan, canvas: HTMLCanvasElement): Player {
  const spawn = spawnPoint(plan);
  const camera = new UniversalCamera("cam", new Vector3(spawn.x, spawn.y + EYE_HEIGHT, spawn.z), scene);
  camera.minZ = 0.1;
  camera.maxZ = 900;
  camera.fov = 1.05;
  camera.inertia = 0.65;
  camera.angularSensibility = 1400;
  camera.attachControl(canvas, true);
  // We do our own movement; strip Babylon's keyboard inputs, keep mouse look.
  camera.inputs.removeByType("FreeCameraKeyboardMoveInput");

  const keys = new Set<string>();
  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (e.code === "KeyF") player.flying = !player.flying;
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  const walker: Walker = { x: spawn.x, y: spawn.y, z: spawn.z, vy: 0, grounded: true };

  const player: Player = {
    camera,
    walker,
    flying: false,
    strideAccum: 0,
    update(dt: number) {
      dt = Math.min(dt, 0.05);
      // Scene is right-handed: Forward(true) = (0,0,-1), the actual view direction.
      const fwd = camera.getDirection(Vector3.Forward(true));
      const right = camera.getDirection(Vector3.Right());

      let ix = 0, iz = 0, iy = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) { ix += fwd.x; iz += fwd.z; iy += fwd.y; }
      if (keys.has("KeyS") || keys.has("ArrowDown")) { ix -= fwd.x; iz -= fwd.z; iy -= fwd.y; }
      if (keys.has("KeyD")) { ix += right.x; iz += right.z; }
      if (keys.has("KeyA")) { ix -= right.x; iz -= right.z; }

      const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");

      if (player.flying) {
        const speed = sprint ? 24 : 10;
        const len = Math.hypot(ix, iy, iz) || 1;
        walker.x += (ix / len) * speed * dt;
        walker.y += (iy / len) * speed * dt;
        walker.z += (iz / len) * speed * dt;
        if (keys.has("Space")) walker.y += speed * 0.6 * dt;
        if (keys.has("KeyC")) walker.y -= speed * 0.6 * dt;
        walker.vy = 0;
        walker.grounded = false;
      } else {
        const len = Math.hypot(ix, iz);
        const speed = sprint ? 6.4 : 3.6;
        const dx = len > 0 ? (ix / len) * speed * dt : 0;
        const dz = len > 0 ? (iz / len) * speed * dt : 0;
        if (keys.has("Space") && walker.grounded) {
          walker.vy = 6.8;
          walker.grounded = false;
        }
        const beforeX = walker.x, beforeZ = walker.z;
        step(plan, walker, dx, dz, dt);
        if (walker.grounded) {
          player.strideAccum += Math.hypot(walker.x - beforeX, walker.z - beforeZ);
        }
        // Safety net: never below the lowest floor.
        const floor0 = plan.levels[0].floorY;
        if (walker.y < floor0 - 5) {
          walker.y = groundHeight(plan, walker.x, walker.z, floor0 + 1);
          walker.vy = 0;
          walker.grounded = true;
        }
      }

      camera.position.set(walker.x, walker.y + EYE_HEIGHT, walker.z);
    },
  };
  return player;
}
