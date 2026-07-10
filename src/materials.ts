import {
  Color3,
  Color4,
  DynamicTexture,
  Effect,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShaderMaterial,
  StandardMaterial,
  Texture,
  Vector3,
} from "@babylonjs/core";

export type HouseMaterials = {
  marble: PBRMaterial;
  marbleDark: PBRMaterial;
  stone: PBRMaterial;
  statue: PBRMaterial;
  bronze: PBRMaterial;
  darkMetal: PBRMaterial;
  lamp: StandardMaterial;
  window: StandardMaterial;
  shadow: StandardMaterial;
};

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function marbleTexture(scene: Scene, name: string, dark = false): DynamicTexture {
  const texture = new DynamicTexture(name, { width: 768, height: 768 }, scene, false);
  const context = texture.getContext();
  const random = seededRandom(dark ? 7713 : 9127);
  context.fillStyle = dark ? "#263237" : "#b8b7ad";
  context.fillRect(0, 0, 768, 768);

  for (let index = 0; index < 2400; index += 1) {
    const tone = dark ? 25 + Math.floor(random() * 30) : 145 + Math.floor(random() * 70);
    context.fillStyle = `rgba(${tone}, ${tone + 3}, ${tone + 2}, ${0.025 + random() * 0.06})`;
    const size = 1 + random() * 3;
    context.fillRect(random() * 768, random() * 768, size, size);
  }

  for (let vein = 0; vein < 22; vein += 1) {
    const startY = random() * 768;
    context.beginPath();
    context.moveTo(-30, startY);
    for (let point = 0; point <= 18; point += 1) {
      const x = (point / 18) * 830 - 30;
      const y = startY + Math.sin(point * 0.72 + vein) * (24 + random() * 34) + (random() - 0.5) * 18;
      context.lineTo(x, y);
    }
    context.strokeStyle = dark
      ? `rgba(8, 18, 21, ${0.1 + random() * 0.15})`
      : `rgba(55, 66, 65, ${0.08 + random() * 0.14})`;
    context.lineWidth = 0.5 + random() * 3;
    context.stroke();
  }

  texture.update(false);
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

function stoneTexture(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("salted-stone-texture", { width: 512, height: 512 }, scene, false);
  const context = texture.getContext();
  const random = seededRandom(4801);
  context.fillStyle = "#777a73";
  context.fillRect(0, 0, 512, 512);
  for (let index = 0; index < 3100; index += 1) {
    const light = 80 + Math.floor(random() * 85);
    context.fillStyle = `rgba(${light}, ${light + 3}, ${light}, ${0.035 + random() * 0.11})`;
    const size = 0.6 + random() * 3.2;
    context.fillRect(random() * 512, random() * 512, size, size);
  }
  texture.update(false);
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

export function createHouseMaterials(scene: Scene): HouseMaterials {
  const marble = new PBRMaterial("moonlit-marble", scene);
  marble.albedoTexture = marbleTexture(scene, "pale-marble");
  marble.albedoColor = new Color3(0.72, 0.75, 0.72);
  marble.roughness = 0.72;
  marble.metallic = 0;
  marble.environmentIntensity = 0.42;

  const marbleDark = new PBRMaterial("wet-marble", scene);
  marbleDark.albedoTexture = marbleTexture(scene, "dark-marble", true);
  marbleDark.albedoColor = new Color3(0.36, 0.44, 0.44);
  marbleDark.roughness = 0.44;
  marbleDark.metallic = 0;
  marbleDark.environmentIntensity = 0.56;

  const stone = new PBRMaterial("salted-stone", scene);
  stone.albedoTexture = stoneTexture(scene);
  stone.albedoColor = new Color3(0.56, 0.58, 0.55);
  stone.roughness = 0.9;
  stone.metallic = 0;

  const statue = new PBRMaterial("weathered-statue", scene);
  statue.albedoTexture = stone.albedoTexture;
  statue.albedoColor = new Color3(0.63, 0.65, 0.6);
  statue.roughness = 0.86;
  statue.metallic = 0;

  const bronze = new PBRMaterial("ancient-bronze", scene);
  bronze.albedoColor = new Color3(0.17, 0.26, 0.23);
  bronze.metallic = 0.72;
  bronze.roughness = 0.48;

  const darkMetal = new PBRMaterial("blackened-metal", scene);
  darkMetal.albedoColor = new Color3(0.055, 0.075, 0.075);
  darkMetal.metallic = 0.78;
  darkMetal.roughness = 0.38;

  const lamp = new StandardMaterial("lamp-light", scene);
  lamp.diffuseColor = new Color3(0.1, 0.08, 0.045);
  lamp.emissiveColor = new Color3(1.0, 0.58, 0.22);
  lamp.disableLighting = true;

  const windowMaterial = new StandardMaterial("moon-window", scene);
  windowMaterial.diffuseColor = new Color3(0.025, 0.07, 0.09);
  windowMaterial.emissiveColor = new Color3(0.18, 0.44, 0.5);
  windowMaterial.alpha = 0.72;
  windowMaterial.disableLighting = true;

  const shadow = new StandardMaterial("architectural-shadow", scene);
  shadow.diffuseColor = new Color3(0.015, 0.028, 0.032);
  shadow.specularColor = Color3.Black();

  return { marble, marbleDark, stone, statue, bronze, darkMetal, lamp, window: windowMaterial, shadow };
}

export function createSky(scene: Scene): Mesh {
  const texture = new DynamicTexture("night-sky", { width: 2048, height: 1024 }, scene, false);
  const context = texture.getContext();
  const gradient = context.createLinearGradient(0, 0, 0, 1024);
  gradient.addColorStop(0, "#02070d");
  gradient.addColorStop(0.46, "#071722");
  gradient.addColorStop(0.78, "#15313a");
  gradient.addColorStop(1, "#1b3338");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 2048, 1024);

  const random = seededRandom(1229);
  for (let index = 0; index < 1700; index += 1) {
    const x = random() * 2048;
    const y = random() * 690;
    const radius = random() < 0.025 ? 1.4 + random() * 1.8 : 0.3 + random() * 0.7;
    const alpha = 0.2 + random() * 0.78;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = `rgba(${210 + random() * 40}, ${218 + random() * 35}, 255, ${alpha})`;
    context.fill();
  }
  texture.update(false);

  const skyMaterial = new StandardMaterial("sky-material", scene);
  skyMaterial.diffuseTexture = texture;
  skyMaterial.emissiveTexture = texture;
  skyMaterial.disableLighting = true;
  skyMaterial.backFaceCulling = false;
  skyMaterial.fogEnabled = false;

  const sky = MeshBuilder.CreateSphere("sky", { diameter: 520, segments: 32, sideOrientation: Mesh.BACKSIDE }, scene);
  sky.material = skyMaterial;
  sky.isPickable = false;
  sky.infiniteDistance = true;
  return sky;
}

Effect.ShadersStore["tideVertexShader"] = `
  precision highp float;
  attribute vec3 position;
  attribute vec3 normal;
  attribute vec2 uv;
  uniform mat4 world;
  uniform mat4 worldViewProjection;
  uniform float time;
  varying vec3 vPositionW;
  varying vec3 vNormalW;
  varying vec2 vUV;
  void main(void) {
    vec3 displaced = position;
    displaced.y += sin(position.x * 0.15 + time * 0.72) * 0.13;
    displaced.y += sin(position.z * 0.23 - time * 0.56) * 0.09;
    displaced.y += sin((position.x + position.z) * 0.42 + time * 0.31) * 0.035;
    vec4 worldPosition = world * vec4(displaced, 1.0);
    vPositionW = worldPosition.xyz;
    vNormalW = normalize(mat3(world) * normal);
    vUV = uv;
    gl_Position = worldViewProjection * vec4(displaced, 1.0);
  }
`;

Effect.ShadersStore["tideFragmentShader"] = `
  precision highp float;
  varying vec3 vPositionW;
  varying vec3 vNormalW;
  varying vec2 vUV;
  uniform float time;
  uniform vec3 cameraPosition;
  uniform vec3 fogColor;
  void main(void) {
    vec3 viewDir = normalize(cameraPosition - vPositionW);
    float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormalW)), 0.0), 2.4);
    float rippleA = sin((vPositionW.x + vPositionW.z) * 1.8 + time * 1.7);
    float rippleB = sin(vPositionW.x * 3.2 - vPositionW.z * 2.1 - time * 1.2);
    float glimmer = smoothstep(0.74, 0.98, rippleA * 0.55 + rippleB * 0.45);
    vec3 deep = vec3(0.015, 0.11, 0.14);
    vec3 reflected = vec3(0.22, 0.52, 0.57);
    vec3 color = mix(deep, reflected, 0.18 + fresnel * 0.78);
    color += glimmer * vec3(0.17, 0.32, 0.33) * (0.25 + fresnel);
    float distanceFog = clamp(length(cameraPosition - vPositionW) / 210.0, 0.0, 0.68);
    color = mix(color, fogColor, distanceFog);
    gl_FragColor = vec4(color, 0.79 + fresnel * 0.16);
  }
`;

export type TideSurface = {
  mesh: Mesh;
  material: ShaderMaterial;
  update: (timeSeconds: number, height: number, cameraPosition: Vector3) => void;
};

export function createTideSurface(scene: Scene): TideSurface {
  const material = new ShaderMaterial(
    "living-tide",
    scene,
    { vertex: "tide", fragment: "tide" },
    {
      attributes: ["position", "normal", "uv"],
      uniforms: ["world", "worldViewProjection", "time", "cameraPosition", "fogColor"],
      needAlphaBlending: true,
    },
  );
  material.setFloat("time", 0);
  material.setVector3("cameraPosition", Vector3.Zero());
  material.setVector3("fogColor", new Vector3(0.055, 0.11, 0.13));
  material.backFaceCulling = false;
  material.alphaMode = 2;

  const mesh = MeshBuilder.CreateGround("the-tide", { width: 470, height: 470, subdivisions: 96 }, scene);
  mesh.material = material;
  mesh.position.y = 0.1;
  mesh.isPickable = false;
  mesh.receiveShadows = true;

  return {
    mesh,
    material,
    update: (timeSeconds, height, cameraPosition) => {
      mesh.position.y = height;
      material.setFloat("time", timeSeconds);
      material.setVector3("cameraPosition", cameraPosition);
    },
  };
}

export function colorWithAlpha(color: Color3, alpha: number): Color4 {
  return new Color4(color.r, color.g, color.b, alpha);
}
