/**
 * Materials: procedural veined marble (GLSL injected into Babylon's PBR
 * shader — no textures, veins computed from world position), aged bronze,
 * and dark wet stone for the drowned level.
 */

import { Scene, Color3 } from "@babylonjs/core";
import { PBRCustomMaterial } from "@babylonjs/materials";

/** GLSL: hash, 3D value noise and fbm shared by the marble materials. */
const NOISE_GLSL = /* glsl */ `
float pHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float pNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(pHash(i + vec3(0,0,0)), pHash(i + vec3(1,0,0)), f.x),
        mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x),
        mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float pFbm(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * pNoise(p);
    p = p * 2.07 + vec3(13.7);
    a *= 0.5;
  }
  return v;
}
`;

export interface HouseMaterials {
  marble: PBRCustomMaterial;
  marbleStatue: PBRCustomMaterial;
  wetStone: PBRCustomMaterial;
  bronze: PBRCustomMaterial;
}

function makeMarble(
  scene: Scene,
  name: string,
  opts: { base: Color3; vein: Color3; scale: number; veinStrength: number; wetBelow?: number }
): PBRCustomMaterial {
  const m = new PBRCustomMaterial(name, scene);
  m.metallic = 0.0;
  m.roughness = 0.38;
  m.albedoColor = new Color3(1, 1, 1);
  m.ambientColor = new Color3(0.55, 0.55, 0.55); // picks up scene.ambientColor grade
  m.maxSimultaneousLights = 8;
  m.specularIntensity = 0.7;

  m.AddUniform("uBase", "vec3", null);
  m.AddUniform("uVein", "vec3", null);
  m.AddUniform("uScale", "float", null);
  m.AddUniform("uVeinStrength", "float", null);
  m.AddUniform("uWetBelow", "float", null);

  m.Fragment_Definitions(NOISE_GLSL);
  m.Fragment_Custom_Albedo(/* glsl */ `
    vec3 mp = vPositionW * uScale;
    // Marble veins: warped sine bands of fbm turbulence.
    float turb = pFbm(mp * 1.5);
    float vein = sin((mp.x + mp.y * 0.6 + mp.z * 0.4) * 2.2 + turb * 9.0);
    vein = pow(1.0 - abs(vein), 5.0);
    float mottle = pFbm(mp * 3.1) * 0.5 + 0.5;
    vec3 marble = mix(uBase, uBase * (0.85 + 0.3 * mottle), 0.6);
    marble = mix(marble, uVein, vein * uVeinStrength);
    // Subtle golden secondary veining.
    float vein2 = sin((mp.z * 1.4 - mp.x * 0.8) * 1.7 + pFbm(mp * 2.3 + 31.0) * 7.0);
    vein2 = pow(1.0 - abs(vein2), 8.0);
    marble = mix(marble, vec3(0.62, 0.52, 0.38), vein2 * 0.35);
    // Wet darkening near the tide line.
    float wet = 1.0 - smoothstep(uWetBelow - 0.6, uWetBelow + 1.4, vPositionW.y);
    marble *= mix(1.0, 0.45, wet);
    surfaceAlbedo = marble;
  `);
  let wetBelow = opts.wetBelow ?? -100;
  m.onBindObservable.add(() => {
    const e = m.getEffect();
    e.setColor3("uBase", opts.base);
    e.setColor3("uVein", opts.vein);
    e.setFloat("uScale", opts.scale);
    e.setFloat("uVeinStrength", opts.veinStrength);
    e.setFloat("uWetBelow", wetBelow);
  });
  (m as unknown as { setWetBelow: (y: number) => void }).setWetBelow = (y: number) => { wetBelow = y; };
  return m;
}

/** Update the tide line on a marble material (cheap uniform change). */
export function setWetLine(m: PBRCustomMaterial, y: number): void {
  (m as unknown as { setWetBelow?: (y: number) => void }).setWetBelow?.(y);
}

export function createMaterials(scene: Scene): HouseMaterials {
  const marble = makeMarble(scene, "marble", {
    base: new Color3(0.87, 0.86, 0.83),
    vein: new Color3(0.42, 0.46, 0.52),
    scale: 0.35,
    veinStrength: 0.55,
    wetBelow: 2.2,
  });

  const marbleStatue = makeMarble(scene, "marbleStatue", {
    base: new Color3(0.92, 0.91, 0.88),
    vein: new Color3(0.55, 0.57, 0.6),
    scale: 1.4,
    veinStrength: 0.3,
  });

  const wetStone = makeMarble(scene, "wetStone", {
    base: new Color3(0.5, 0.53, 0.52),
    vein: new Color3(0.25, 0.3, 0.33),
    scale: 0.5,
    veinStrength: 0.5,
    wetBelow: 2.6,
  });

  const bronze = new PBRCustomMaterial("bronze", scene);
  bronze.metallic = 0.55;
  bronze.roughness = 0.5;
  bronze.albedoColor = new Color3(0.42, 0.3, 0.16);
  bronze.ambientColor = new Color3(0.5, 0.5, 0.5);
  bronze.maxSimultaneousLights = 8;
  bronze.Fragment_Definitions(NOISE_GLSL);
  bronze.Fragment_Custom_Albedo(/* glsl */ `
    float pat = pFbm(vPositionW * 2.0);
    // verdigris patina in the crevices
    surfaceAlbedo = mix(surfaceAlbedo, vec3(0.18, 0.42, 0.36), smoothstep(0.55, 0.8, pat) * 0.5);
  `);

  return { marble, marbleStatue, wetStone, bronze };
}
