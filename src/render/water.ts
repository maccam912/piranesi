/**
 * The Tides: a custom ShaderMaterial ocean for the drowned level.
 * Gerstner waves displace the vertices; the fragment does fresnel between a
 * deep teal and the misty hall light, analytic specular from the brazier-warm
 * "sun", and a sparkle layer. The whole plane rides up and down with the tide.
 */

import {
  Scene, Mesh, MeshBuilder, ShaderMaterial, Effect, Vector3, Color3,
} from "@babylonjs/core";
import { HousePlan } from "../gen/types";

Effect.ShadersStore["tideVertexShader"] = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
uniform mat4 world;
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;

// One Gerstner wave. dir must be normalised.
vec3 gerstner(vec2 dir, float amp, float wlen, float speed, vec2 xz, float t, inout vec3 normAcc, inout float crest) {
  float k = 6.28318 / wlen;
  float f = k * dot(dir, xz) - speed * t;
  float a = amp;
  float s = sin(f), c = cos(f);
  // analytic normal accumulation
  normAcc.x -= dir.x * k * a * c;
  normAcc.z -= dir.y * k * a * c;
  crest += s * (a / 0.22);
  return vec3(dir.x * a * 0.6 * c, a * s, dir.y * a * 0.6 * c);
}

void main() {
  vec3 p = position;
  vec2 xz = (world * vec4(position, 1.0)).xz;
  vec3 n = vec3(0.0, 1.0, 0.0);
  float crest = 0.0;
  vec3 d = vec3(0.0);
  d += gerstner(normalize(vec2( 1.0, 0.25)), 0.16, 14.0, 1.1, xz, uTime, n, crest);
  d += gerstner(normalize(vec2(-0.6, 1.0 )), 0.11, 9.0, 1.5, xz, uTime, n, crest);
  d += gerstner(normalize(vec2( 0.3, -1.0)), 0.06, 5.0, 2.1, xz, uTime, n, crest);
  d += gerstner(normalize(vec2(-1.0, -0.4)), 0.035, 2.6, 2.9, xz, uTime, n, crest);
  p += d;
  vec4 wp = world * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(n);
  vCrest = crest;
  gl_Position = worldViewProjection * vec4(p, 1.0);
}
`;

Effect.ShadersStore["tideFragmentShader"] = /* glsl */ `
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying float vCrest;
uniform vec3 uCamPos;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uSkyColor;
uniform vec3 uSunDir;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  // small scrolling ripple perturbation
  float r1 = hash21(floor(vWorldPos.xz * 6.0 + uTime * 1.4));
  float r2 = hash21(floor(vWorldPos.xz * 11.0 - uTime * 2.2));
  N = normalize(N + vec3(r1 - 0.5, 0.0, r2 - 0.5) * 0.08);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  fresnel = mix(0.08, 1.0, fresnel);

  vec3 body = mix(uDeepColor, uShallowColor, clamp(vCrest * 0.5 + 0.5, 0.0, 1.0) * 0.5);
  vec3 col = mix(body, uSkyColor, fresnel * 0.85);

  // specular glints from the warm light
  vec3 H = normalize(V + normalize(uSunDir));
  float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.6;
  float sparkle = step(0.992, hash21(floor(vWorldPos.xz * 14.0) + floor(uTime * 3.0)));
  col += vec3(1.0, 0.95, 0.85) * (spec + sparkle * 0.25 * fresnel);

  // faint foam on crests
  float foam = smoothstep(0.75, 1.15, vCrest);
  col = mix(col, vec3(0.85, 0.92, 0.92), foam * 0.35);

  float alpha = mix(0.82, 0.95, fresnel);
  gl_FragColor = vec4(col, alpha);
}
`;

export interface Tides {
  mesh: Mesh;
  /** Current water surface height at the mesh origin (tide only, ignoring waves). */
  waterY: number;
  update(timeSec: number): void;
  /** Approximate wave+tide surface height at a world position (matches the vertex shader's first wave roughly). */
  heightAt(x: number, z: number): number;
}

export function createTides(scene: Scene, plan: HousePlan): Tides {
  const w = plan.gridW * plan.cell;
  const d = plan.gridD * plan.cell;
  const mesh = MeshBuilder.CreateGround("tides", {
    width: w + 4, height: d + 4, subdivisions: 96,
  }, scene);
  mesh.position.x = w / 2;
  mesh.position.z = d / 2;

  const mat = new ShaderMaterial("tideMat", scene, "tide", {
    attributes: ["position"],
    uniforms: [
      "world", "worldViewProjection", "uTime", "uCamPos",
      "uDeepColor", "uShallowColor", "uSkyColor", "uSunDir",
    ],
    needAlphaBlending: true,
  });
  mat.setColor3("uDeepColor", new Color3(0.012, 0.07, 0.09));
  mat.setColor3("uShallowColor", new Color3(0.05, 0.2, 0.22));
  mat.setColor3("uSkyColor", new Color3(0.35, 0.5, 0.55));
  mat.setVector3("uSunDir", new Vector3(0.3, 1, 0.2));
  mat.backFaceCulling = false;
  mat.alphaMode = 2; // ALPHA_COMBINE
  mesh.material = mat;
  mesh.isPickable = false;

  const tidePeriod = 110; // seconds per full tide cycle — slow, inexorable
  const tides: Tides = {
    mesh,
    waterY: plan.waterBaseY,
    update(timeSec: number) {
      const tide = Math.sin((timeSec * Math.PI * 2) / tidePeriod);
      tides.waterY = plan.waterBaseY + tide * plan.tideAmplitude;
      mesh.position.y = tides.waterY;
      mat.setFloat("uTime", timeSec);
      const cam = scene.activeCamera;
      if (cam) mat.setVector3("uCamPos", cam.globalPosition);
    },
    heightAt(x: number, z: number): number {
      // first (dominant) gerstner wave, matching the vertex shader
      const t = performance.now() / 1000;
      const dir = { x: 0.9701, z: 0.2425 };
      const k = 6.28318 / 14.0;
      const f = k * (dir.x * x + dir.z * z) - 1.1 * t;
      return tides.waterY + 0.16 * Math.sin(f);
    },
  };
  return tides;
}
