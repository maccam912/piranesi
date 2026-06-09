/**
 * Atmosphere: misty sky dome, altitude-graded fog (dark drowned teal at the
 * bottom rising to bright cloud-light at the top), a sun with volumetric god
 * rays through the oculi, fake light-shaft cones, drifting dust motes, SSAO,
 * and the ACES post pipeline with bloom / vignette / grain.
 */

import {
  Scene, Color3, Color4, Vector3, MeshBuilder, Mesh, ShaderMaterial, Effect,
  DirectionalLight, HemisphericLight, VolumetricLightScatteringPostProcess,
  StandardMaterial, Texture, DefaultRenderingPipeline, SSAO2RenderingPipeline,
  ImageProcessingConfiguration, Camera, ParticleSystem, DynamicTexture,
  CascadedShadowGenerator, GlowLayer, ReflectionProbe,
} from "@babylonjs/core";
import { HousePlan, cellIndex, Theme } from "../gen/types";

Effect.ShadersStore["skyVertexShader"] = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;
Effect.ShadersStore["skyFragmentShader"] = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
void main() {
  float h = clamp(vDir.y, -1.0, 1.0);
  vec3 zenith = vec3(0.62, 0.74, 0.85);
  vec3 horizon = vec3(0.92, 0.93, 0.92);
  vec3 low = vec3(0.75, 0.8, 0.82);
  vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.55)) : mix(horizon, low, pow(-h, 0.7));
  float sun = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 350.0);
  float halo = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 12.0);
  col += vec3(1.0, 0.95, 0.85) * sun * 2.0 + vec3(1.0, 0.9, 0.75) * halo * 0.35;
  gl_FragColor = vec4(col, 1.0);
}
`;

interface FogStop { y: number; color: Color3; density: number; ambient: Color3 }

export interface Atmosphere {
  sunDir: Vector3;
  shadows: CascadedShadowGenerator;
  update(t: number, camY: number): void;
  themeAt(camY: number): Theme;
}

export function createAtmosphere(scene: Scene, plan: HousePlan, camera: Camera): Atmosphere {
  const w = plan.gridW * plan.cell;
  const d = plan.gridD * plan.cell;
  const centre = new Vector3(w / 2, 0, d / 2);
  const sunDir = new Vector3(-0.35, -1, -0.22).normalize();

  // ------------------------------------------------------------- sky dome
  const sky = MeshBuilder.CreateSphere("sky", { diameter: 1400, sideOrientation: Mesh.BACKSIDE }, scene);
  sky.position.copyFrom(centre);
  const skyMat = new ShaderMaterial("skyMat", scene, "sky", {
    attributes: ["position"],
    uniforms: ["worldViewProjection", "uSunDir"],
  });
  skyMat.setVector3("uSunDir", sunDir.scale(-1));
  skyMat.backFaceCulling = false;
  skyMat.disableDepthWrite = true;
  sky.material = skyMat;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.infiniteDistance = true;

  // ------------------------------------------------------------- lights
  const hemi = new HemisphericLight("hemi", new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.55;
  hemi.diffuse = new Color3(0.75, 0.82, 0.9);
  hemi.groundColor = new Color3(0.18, 0.2, 0.24);

  const sun = new DirectionalLight("sun", sunDir, scene);
  sun.position = centre.add(sunDir.scale(-160));
  sun.intensity = 3.4;
  sun.diffuse = new Color3(1.0, 0.94, 0.82);

  const shadows = new CascadedShadowGenerator(2048, sun);
  shadows.numCascades = 2;
  shadows.lambda = 0.9;
  shadows.autoCalcDepthBounds = true;
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = CascadedShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.004;
  shadows.normalBias = 0.05;

  // Sky-lit environment reflections: render the sky dome into a probe once so
  // PBR has something to reflect (otherwise metals and glancing marble go black).
  const probe = new ReflectionProbe("envProbe", 128, scene);
  probe.renderList!.push(sky);
  probe.position = centre.add(new Vector3(0, 30, 0));
  probe.refreshRate = 0; // render once
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = 0.45;

  // Warm glow from the brazier fires and the sun disc.
  const glow = new GlowLayer("glow", scene, { mainTextureRatio: 0.5 });
  glow.intensity = 0.55;

  // ------------------------------------------------- god rays through oculi
  const sunDisc = MeshBuilder.CreateDisc("sunDisc", { radius: 26 }, scene);
  const sunMat = new StandardMaterial("sunDiscMat", scene);
  sunMat.emissiveColor = new Color3(1, 0.96, 0.87);
  sunMat.diffuseColor = Color3.Black();
  sunMat.disableLighting = true;
  sunDisc.material = sunMat;
  sunDisc.position = centre.add(sunDir.scale(-420));
  sunDisc.lookAt(centre);
  sunDisc.applyFog = false;
  sunDisc.isPickable = false;
  const rays = new VolumetricLightScatteringPostProcess(
    "rays", 1.0, camera, sunDisc, 80, Texture.BILINEAR_SAMPLINGMODE, scene.getEngine(), false
  );
  rays.exposure = 0.28;
  rays.decay = 0.965;
  rays.weight = 0.55;

  // ------------------------------------------- fake shaft cones at the oculi
  const topLvl = plan.levels[plan.levels.length - 1];
  const shaftMat = new StandardMaterial("shaftMat", scene);
  shaftMat.emissiveColor = new Color3(0.9, 0.88, 0.8);
  shaftMat.diffuseColor = Color3.Black();
  shaftMat.disableLighting = true;
  shaftMat.alpha = 0.07;
  shaftMat.backFaceCulling = false;
  for (let x = 0; x < plan.gridW; x++) {
    for (let z = 0; z < plan.gridD; z++) {
      if (!topLvl.ceilingHole[cellIndex(plan, x, z)]) continue;
      const shaft = MeshBuilder.CreateCylinder("shaft", {
        diameterTop: 3.4, diameterBottom: 7.5, height: topLvl.height, tessellation: 18,
      }, scene);
      shaft.material = shaftMat;
      shaft.position.set((x + 0.5) * plan.cell, topLvl.floorY + topLvl.height / 2, (z + 0.5) * plan.cell);
      // tilt shafts slightly along the sun
      shaft.rotation.z = 0.12;
      shaft.rotation.x = 0.08;
      shaft.isPickable = false;
      shaft.applyFog = false;
    }
  }

  // ------------------------------------------------------------- dust motes
  const moteTex = new DynamicTexture("mote", { width: 16, height: 16 }, scene, false);
  const mctx = moteTex.getContext();
  const g = mctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  g.addColorStop(0, "rgba(255,250,235,0.9)");
  g.addColorStop(1, "rgba(255,250,235,0)");
  mctx.fillStyle = g;
  mctx.fillRect(0, 0, 16, 16);
  moteTex.update();
  moteTex.hasAlpha = true;
  const motes = new ParticleSystem("motes", 350, scene);
  motes.particleTexture = moteTex;
  motes.emitter = new Vector3(w / 2, 0, d / 2);
  motes.minEmitBox = new Vector3(-w / 2, 2, -d / 2);
  motes.maxEmitBox = new Vector3(w / 2, plan.levels[plan.levels.length - 1].floorY + 12, d / 2);
  motes.color1 = new Color4(1, 0.98, 0.9, 0.18);
  motes.color2 = new Color4(0.9, 0.92, 1, 0.1);
  motes.colorDead = new Color4(1, 1, 1, 0);
  motes.minSize = 0.03; motes.maxSize = 0.1;
  motes.minLifeTime = 6; motes.maxLifeTime = 14;
  motes.emitRate = 28;
  motes.blendMode = ParticleSystem.BLENDMODE_ADD;
  motes.direction1 = new Vector3(-0.05, -0.02, -0.05);
  motes.direction2 = new Vector3(0.05, 0.06, 0.05);
  motes.minEmitPower = 0.05; motes.maxEmitPower = 0.15;
  motes.start();

  // ------------------------------------------------------------- post fx
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.15;
  scene.imageProcessingConfiguration.contrast = 1.12;

  const pipeline = new DefaultRenderingPipeline("post", true, scene, [camera]);
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.72;
  pipeline.bloomWeight = 0.28;
  pipeline.bloomKernel = 64;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 9;
  pipeline.grain.animated = true;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 2.2;
  pipeline.imageProcessing.vignetteColor = new Color4(0.02, 0.03, 0.05, 0);
  pipeline.chromaticAberrationEnabled = true;
  pipeline.chromaticAberration.aberrationAmount = 6;
  pipeline.chromaticAberration.radialIntensity = 0.8;

  try {
    const ssao = new SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.6, blurRatio: 1 }, [camera]);
    ssao.radius = 1.6;
    ssao.totalStrength = 1.05;
    ssao.samples = 12;
  } catch {
    // WebGL1 fallback: no SSAO
  }

  // ------------------------------------------------------ fog altitude grade
  scene.fogMode = Scene.FOGMODE_EXP2;
  const stops: FogStop[] = plan.levels.map((lvl) => {
    const byTheme: Record<Theme, FogStop> = {
      drowned: { y: 0, color: new Color3(0.035, 0.085, 0.1), density: 0.034, ambient: new Color3(0.2, 0.3, 0.33) },
      statues: { y: 0, color: new Color3(0.085, 0.095, 0.125), density: 0.018, ambient: new Color3(0.34, 0.35, 0.4) },
      aviary: { y: 0, color: new Color3(0.36, 0.42, 0.47), density: 0.011, ambient: new Color3(0.62, 0.66, 0.72) },
      clouds: { y: 0, color: new Color3(0.68, 0.74, 0.79), density: 0.009, ambient: new Color3(0.85, 0.88, 0.92) },
    };
    const s = byTheme[lvl.theme];
    s.y = lvl.floorY + lvl.height * 0.5;
    return s;
  });

  const fogColor = stops[0].color.clone();
  const ambient = stops[0].ambient.clone();

  return {
    sunDir,
    shadows,
    themeAt(camY: number): Theme {
      let best = plan.levels[0];
      for (const lvl of plan.levels) if (camY >= lvl.floorY - 0.5) best = lvl;
      return best.theme;
    },
    update(_t: number, camY: number) {
      // find the two stops bracketing camY and lerp
      let a = stops[0], b = stops[0];
      for (let i = 0; i < stops.length; i++) {
        if (camY >= stops[i].y) { a = stops[i]; b = stops[Math.min(i + 1, stops.length - 1)]; }
      }
      const span = Math.max(b.y - a.y, 1e-3);
      const f = Math.min(Math.max((camY - a.y) / span, 0), 1);
      Color3.LerpToRef(a.color, b.color, f, fogColor);
      Color3.LerpToRef(a.ambient, b.ambient, f, ambient);
      scene.fogColor = fogColor;
      scene.fogDensity = a.density + (b.density - a.density) * f;
      scene.ambientColor = ambient;
      // brighter ambience the higher you climb
      const y0 = stops[0].y, y1 = stops[stops.length - 1].y;
      const alt = Math.min(Math.max((camY - y0) / Math.max(y1 - y0, 1), 0), 1);
      hemi.intensity = 0.26 + alt * 0.62;
    },
  };
}
