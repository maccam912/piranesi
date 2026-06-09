/**
 * PIRANESI — The House. A procedural BabylonJS tech demo.
 * Wires the pure generator to the renderer: tides below, statues in the
 * middle halls, birds in the tall halls, clouds at the top.
 */

import { Engine, Scene, Color4, Vector3 } from "@babylonjs/core";
import { generateHouse } from "./gen/house";
import { Theme } from "./gen/types";
import { levelAt } from "./gen/walk";
import { createMaterials, setWetLine } from "./render/materials";
import { buildHouse, buildColumns } from "./render/builder";
import { buildStatues, BrazierInfo } from "./render/statues";
import { createTides } from "./render/water";
import { createBirds } from "./render/birds";
import { createClouds } from "./render/clouds";
import { createAtmosphere } from "./render/atmosphere";
import { createPlayer } from "./player";
import { createAudio } from "./audio";

const LEVEL_NAMES: Record<Theme, string> = {
  drowned: "THE DROWNED HALLS",
  statues: "THE HALLS OF STATUES",
  aviary: "THE HALLS OF BIRDS",
  clouds: "THE HALLS OF CLOUDS",
};

function seedFromHash(): number {
  const m = location.hash.match(/seed=(\d+)/);
  if (m) return parseInt(m[1], 10) >>> 0;
  const s = (Math.random() * 0xffffffff) >>> 0;
  history.replaceState(null, "", `#seed=${s}`);
  return s;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById("app") as HTMLCanvasElement;
  const titleEl = document.getElementById("title")!;
  const enterEl = document.getElementById("enter")!;
  const bannerEl = document.getElementById("banner")!;
  const seedEl = document.getElementById("seed")!;

  const seed = seedFromHash();
  seedEl.textContent = `HOUSE Nº ${seed}`;
  const plan = generateHouse({ seed });

  const engine = new Engine(canvas, true, { adaptToDeviceRatio: true, stencil: true });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.03, 0.05, 0.06, 1);
  scene.skipPointerMovePicking = true;
  scene.autoClear = true;

  const mats = createMaterials(scene);
  buildHouse(scene, plan, mats);
  buildColumns(scene, plan, mats);
  const player = createPlayer(scene, plan, canvas);
  const atmosphere = createAtmosphere(scene, plan, player.camera);
  const tides = createTides(scene, plan);
  const birds = createBirds(scene, plan);
  const clouds = createClouds(scene, plan);
  const audio = createAudio();
  const statueWorld = await buildStatues(scene, plan, mats);

  // Everything stone casts sun shadows (light pools under the oculi and windows).
  for (const m of scene.meshes) {
    if ((m.metadata as { castsShadows?: boolean } | null)?.castsShadows) {
      atmosphere.shadows.addShadowCaster(m);
    }
  }

  // The braziers carry the warm light; only the nearest few get real lights.
  const braziers = statueWorld.braziers;
  const updateBraziers = (camPos: Vector3, t: number) => {
    const scored = braziers
      .map((b) => ({ b, d: Vector3.DistanceSquared(b.pos, camPos) }))
      .sort((a, c) => a.d - c.d);
    const lit = new Set<BrazierInfo>();
    for (let i = 0; i < Math.min(6, scored.length); i++) {
      if (scored[i].d < 45 * 45) lit.add(scored[i].b);
    }
    for (const b of braziers) {
      const on = lit.has(b);
      if (b.light.isEnabled() !== on) {
        b.light.setEnabled(on);
        if (on) b.fire.start(); else b.fire.stop();
      }
      if (on) {
        // firelight flicker
        b.light.intensity = 15 + Math.sin(t * 9 + b.pos.x) * 2.2 + Math.sin(t * 23 + b.pos.z) * 1.4;
      }
    }
  };

  // Level-change banner.
  let lastLevel = -1;
  let bannerTimer = 0;
  const showBanner = (text: string) => {
    bannerEl.textContent = text;
    bannerEl.style.opacity = "0.92";
    bannerTimer = 3.2;
  };

  // Enter: pointer lock + audio (must be a user gesture). enterPointerlock
  // handles vendor prefixes and keeps engine.isPointerLock in sync, which the
  // camera input needs to switch from drag-look to captured free-look.
  const lockPointer = () => {
    if (!document.pointerLockElement) engine.enterPointerlock();
  };
  const enter = () => {
    titleEl.classList.add("hidden");
    lockPointer();
    void audio.start();
  };
  titleEl.addEventListener("click", enter);
  enterEl.addEventListener("click", enter);
  canvas.addEventListener("pointerdown", lockPointer);
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyR") {
      location.hash = `seed=${(Math.random() * 0xffffffff) >>> 0}`;
      location.reload();
    }
  });

  // Debug/automation handle (used by the browser smoke test).
  (window as unknown as Record<string, unknown>).__piranesi = {
    engine, scene, plan, player,
    camera: player.camera,
    walker: player.walker,
    Vector3,
    centre: new Vector3((plan.gridW * plan.cell) / 2, 0, (plan.gridD * plan.cell) / 2),
  };

  let t = 0;
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    t += dt;

    player.update(dt);
    const camPos = player.camera.globalPosition;

    tides.update(t);
    birds.update(t);
    clouds.update(t);
    atmosphere.update(t, camPos.y);
    updateBraziers(camPos, t);
    setWetLine(mats.marble, tides.waterY + 0.9);
    setWetLine(mats.wetStone, tides.waterY + 1.1);

    // audio
    const theme = atmosphere.themeAt(camPos.y);
    const depth = Math.max(0, tides.waterY - player.walker.y);
    audio.update(dt, theme, depth, (t * Math.PI * 2) / 110);
    if (player.strideAccum > 0) {
      audio.stride(player.strideAccum, depth > 0.12 && theme === "drowned");
      player.strideAccum = 0;
    }

    // banner on level change
    const lvl = levelAt(plan, player.walker.y + 0.5);
    if (lvl !== lastLevel) {
      lastLevel = lvl;
      showBanner(LEVEL_NAMES[plan.levels[lvl].theme]);
    }
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) bannerEl.style.opacity = "0";
    }

    scene.render();
  });

  window.addEventListener("resize", () => engine.resize());
}

void boot();
