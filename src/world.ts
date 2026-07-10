import {
  Axis,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  DynamicTexture,
  Engine,
  GlowLayer,
  HemisphericLight,
  InstancedMesh,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  PointLight,
  Scene,
  ShadowGenerator,
  SpotLight,
  TransformNode,
  UniversalCamera,
  Vector3,
} from "@babylonjs/core";
import { CELL_SIZE, FLOOR_HEIGHT, HALLS, OBSERVATIONS, PLATFORM_SIZE, type Observation } from "./house-data";
import { createHouseMaterials, createSky, createTideSurface, type HouseMaterials, type TideSurface } from "./materials";

export type InspectableMetadata = {
  observation: Observation;
};

export type HouseWorld = {
  scene: Scene;
  camera: UniversalCamera;
  tide: TideSurface;
  inspectables: Mesh[];
  reset: () => void;
  update: (elapsedSeconds: number, tideAmount: number) => void;
};

type TemplateSet = {
  shaft: Mesh;
  base: Mesh;
  baseStep: Mesh;
  capital: Mesh;
  abacus: Mesh;
  northArch: Mesh;
  eastArch: Mesh;
  archPier: Mesh;
  railPost: Mesh;
  railBar: Mesh;
};

type WorldBuild = {
  floors: Mesh[];
  walls: Mesh[];
  decor: Mesh[];
  shadowCasters: Mesh[];
};

const nextFrame = (): Promise<void> => new Promise((resolve) => window.requestAnimationFrame(() => resolve()));

function makeStatic(mesh: Mesh, material: HouseMaterials[keyof HouseMaterials], collisions = false): Mesh {
  mesh.material = material;
  mesh.checkCollisions = collisions;
  mesh.receiveShadows = true;
  mesh.isPickable = collisions;
  return mesh;
}

function instanceAt(source: Mesh, name: string, position: Vector3, collisions = false): InstancedMesh {
  const instance = source.createInstance(name);
  instance.position.copyFrom(position);
  instance.checkCollisions = collisions;
  instance.receiveShadows = true;
  instance.isPickable = collisions;
  return instance;
}

function createTemplates(scene: Scene, materials: HouseMaterials): TemplateSet {
  const hidden = new Vector3(0, -1000, 0);
  const shaft = MeshBuilder.CreateCylinder("column-shaft-source", { height: 12.4, diameterTop: 1.45, diameterBottom: 1.8, tessellation: 20 }, scene);
  shaft.material = materials.marble;
  shaft.position.copyFrom(hidden);

  const base = MeshBuilder.CreateCylinder("column-base-source", { height: 0.72, diameter: 3.15, tessellation: 20 }, scene);
  base.material = materials.marble;
  base.position.copyFrom(hidden);

  const baseStep = MeshBuilder.CreateBox("column-step-source", { width: 3.5, height: 0.36, depth: 3.5 }, scene);
  baseStep.material = materials.marbleDark;
  baseStep.position.copyFrom(hidden);

  const capital = MeshBuilder.CreateCylinder("column-capital-source", { height: 0.95, diameterTop: 3.25, diameterBottom: 1.55, tessellation: 8 }, scene);
  capital.material = materials.marble;
  capital.position.copyFrom(hidden);

  const abacus = MeshBuilder.CreateBox("column-abacus-source", { width: 3.75, height: 0.5, depth: 3.75 }, scene);
  abacus.material = materials.marbleDark;
  abacus.position.copyFrom(hidden);

  const archPathNorth: Vector3[] = [];
  const archPathEast: Vector3[] = [];
  for (let index = 0; index <= 24; index += 1) {
    const theta = (index / 24) * Math.PI;
    archPathNorth.push(new Vector3(Math.cos(theta) * 5.2, Math.sin(theta) * 5.2, 0));
    archPathEast.push(new Vector3(0, Math.sin(theta) * 5.2, Math.cos(theta) * 5.2));
  }
  const northArch = MeshBuilder.CreateTube("north-arch-source", { path: archPathNorth, radius: 0.62, tessellation: 10, cap: Mesh.CAP_ALL }, scene);
  northArch.material = materials.marble;
  northArch.position.copyFrom(hidden);
  const eastArch = MeshBuilder.CreateTube("east-arch-source", { path: archPathEast, radius: 0.62, tessellation: 10, cap: Mesh.CAP_ALL }, scene);
  eastArch.material = materials.marble;
  eastArch.position.copyFrom(hidden);

  const archPier = MeshBuilder.CreateBox("arch-pier-source", { width: 1.2, height: 8.6, depth: 1.45 }, scene);
  archPier.material = materials.marble;
  archPier.position.copyFrom(hidden);

  const railPost = MeshBuilder.CreateBox("rail-post-source", { width: 0.38, height: 1.15, depth: 0.38 }, scene);
  railPost.material = materials.marbleDark;
  railPost.position.copyFrom(hidden);

  const railBar = MeshBuilder.CreateBox("rail-bar-source", { width: 5.9, height: 0.24, depth: 0.28 }, scene);
  railBar.material = materials.marbleDark;
  railBar.position.copyFrom(hidden);

  return { shaft, base, baseStep, capital, abacus, northArch, eastArch, archPier, railPost, railBar };
}

function buildPlatform(
  hallX: number,
  hallZ: number,
  scene: Scene,
  materials: HouseMaterials,
  build: WorldBuild,
): void {
  const centerX = hallX * CELL_SIZE;
  const centerZ = hallZ * CELL_SIZE;
  const platform = MeshBuilder.CreateBox(`platform-${hallX}-${hallZ}`, { width: PLATFORM_SIZE, depth: PLATFORM_SIZE, height: 2 }, scene);
  platform.position.set(centerX, FLOOR_HEIGHT - 1, centerZ);
  makeStatic(platform, materials.marble, true);
  build.floors.push(platform);

  const inlay = MeshBuilder.CreateBox(`floor-inlay-${hallX}-${hallZ}`, { width: 18.5, depth: 18.5, height: 0.055 }, scene);
  inlay.position.set(centerX, FLOOR_HEIGHT + 0.025, centerZ);
  makeStatic(inlay, (hallX + hallZ) % 2 === 0 ? materials.marbleDark : materials.stone);
  build.decor.push(inlay);

  const innerTile = MeshBuilder.CreateBox(`floor-center-${hallX}-${hallZ}`, { width: 12.5, depth: 12.5, height: 0.065 }, scene);
  innerTile.position.set(centerX, FLOOR_HEIGHT + 0.058, centerZ);
  makeStatic(innerTile, materials.marble);
  innerTile.rotation.y = Math.PI * 0.25;
  build.decor.push(innerTile);

  if (hallX < 2) {
    const bridge = MeshBuilder.CreateBox(`bridge-east-${hallX}-${hallZ}`, { width: 8, depth: 7.5, height: 1.25 }, scene);
    bridge.position.set(centerX + CELL_SIZE / 2, FLOOR_HEIGHT - 0.62, centerZ);
    makeStatic(bridge, materials.marbleDark, true);
    build.floors.push(bridge);
  }
  if (hallZ < 2) {
    const bridge = MeshBuilder.CreateBox(`bridge-south-${hallX}-${hallZ}`, { width: 7.5, depth: 8, height: 1.25 }, scene);
    bridge.position.set(centerX, FLOOR_HEIGHT - 0.62, centerZ + CELL_SIZE / 2);
    makeStatic(bridge, materials.marbleDark, true);
    build.floors.push(bridge);
  }
}

function buildColumnsAndArches(hallX: number, hallZ: number, templates: TemplateSet): void {
  const centerX = hallX * CELL_SIZE;
  const centerZ = hallZ * CELL_SIZE;
  const corners = [
    [-11, -11], [11, -11], [-11, 11], [11, 11],
  ];
  corners.forEach(([offsetX, offsetZ], index) => {
    const x = centerX + offsetX;
    const z = centerZ + offsetZ;
    instanceAt(templates.baseStep, `step-${hallX}-${hallZ}-${index}`, new Vector3(x, FLOOR_HEIGHT + 0.18, z), true);
    instanceAt(templates.base, `base-${hallX}-${hallZ}-${index}`, new Vector3(x, FLOOR_HEIGHT + 0.58, z), true);
    instanceAt(templates.shaft, `shaft-${hallX}-${hallZ}-${index}`, new Vector3(x, FLOOR_HEIGHT + 7.1, z), true);
    instanceAt(templates.capital, `capital-${hallX}-${hallZ}-${index}`, new Vector3(x, FLOOR_HEIGHT + 13.72, z));
    instanceAt(templates.abacus, `abacus-${hallX}-${hallZ}-${index}`, new Vector3(x, FLOOR_HEIGHT + 14.42, z));
  });

  const sides: Array<{ axis: "north" | "east"; x: number; z: number; rotation?: number }> = [
    { axis: "north", x: centerX, z: centerZ - 13.75 },
    { axis: "north", x: centerX, z: centerZ + 13.75 },
    { axis: "east", x: centerX - 13.75, z: centerZ },
    { axis: "east", x: centerX + 13.75, z: centerZ },
  ];
  sides.forEach((side, sideIndex) => {
    const source = side.axis === "north" ? templates.northArch : templates.eastArch;
    instanceAt(source, `arch-${hallX}-${hallZ}-${sideIndex}`, new Vector3(side.x, FLOOR_HEIGHT + 9.95, side.z));
    if (side.axis === "north") {
      instanceAt(templates.archPier, `arch-pier-a-${hallX}-${hallZ}-${sideIndex}`, new Vector3(side.x - 5.2, FLOOR_HEIGHT + 5.65, side.z), true);
      instanceAt(templates.archPier, `arch-pier-b-${hallX}-${hallZ}-${sideIndex}`, new Vector3(side.x + 5.2, FLOOR_HEIGHT + 5.65, side.z), true);
    } else {
      const left = instanceAt(templates.archPier, `arch-pier-a-${hallX}-${hallZ}-${sideIndex}`, new Vector3(side.x, FLOOR_HEIGHT + 5.65, side.z - 5.2), true);
      const right = instanceAt(templates.archPier, `arch-pier-b-${hallX}-${hallZ}-${sideIndex}`, new Vector3(side.x, FLOOR_HEIGHT + 5.65, side.z + 5.2), true);
      left.rotation.y = Math.PI * 0.5;
      right.rotation.y = Math.PI * 0.5;
    }
  });
}

function buildUpperGallery(hallX: number, hallZ: number, scene: Scene, materials: HouseMaterials, templates: TemplateSet, build: WorldBuild): void {
  const centerX = hallX * CELL_SIZE;
  const centerZ = hallZ * CELL_SIZE;
  const galleryY = FLOOR_HEIGHT + 10.6;
  const north = MeshBuilder.CreateBox(`gallery-n-${hallX}-${hallZ}`, { width: 28, depth: 2.8, height: 0.7 }, scene);
  north.position.set(centerX, galleryY, centerZ - 12.2);
  const south = north.clone(`gallery-s-${hallX}-${hallZ}`);
  south.position.z = centerZ + 12.2;
  const west = MeshBuilder.CreateBox(`gallery-w-${hallX}-${hallZ}`, { width: 2.8, depth: 22.5, height: 0.7 }, scene);
  west.position.set(centerX - 12.2, galleryY, centerZ);
  const east = west.clone(`gallery-e-${hallX}-${hallZ}`);
  east.position.x = centerX + 12.2;
  [north, south, west, east].forEach((gallery) => {
    makeStatic(gallery, materials.marbleDark);
    build.decor.push(gallery);
  });

  for (let offset = -9; offset <= 9; offset += 6) {
    [-11, 11].forEach((sideZ) => {
      instanceAt(templates.railPost, `gallery-post-z-${hallX}-${hallZ}-${sideZ}-${offset}`, new Vector3(centerX + offset, galleryY + 0.9, centerZ + sideZ));
      instanceAt(templates.railBar, `gallery-rail-z-${hallX}-${hallZ}-${sideZ}-${offset}`, new Vector3(centerX + offset + 3, galleryY + 1.2, centerZ + sideZ));
    });
    [-11, 11].forEach((sideX) => {
      const post = instanceAt(templates.railPost, `gallery-post-x-${hallX}-${hallZ}-${sideX}-${offset}`, new Vector3(centerX + sideX, galleryY + 0.9, centerZ + offset));
      const bar = instanceAt(templates.railBar, `gallery-rail-x-${hallX}-${hallZ}-${sideX}-${offset}`, new Vector3(centerX + sideX, galleryY + 1.2, centerZ + offset + 3));
      post.rotation.y = Math.PI * 0.5;
      bar.rotation.y = Math.PI * 0.5;
    });
  }
}

function buildCeiling(hallX: number, hallZ: number, kind: "vault" | "open" | "broken", scene: Scene, materials: HouseMaterials, build: WorldBuild): void {
  if (kind === "open") return;
  const centerX = hallX * CELL_SIZE;
  const centerZ = hallZ * CELL_SIZE;
  if (kind === "vault") {
    const roof = MeshBuilder.CreateBox(`vault-${hallX}-${hallZ}`, { width: 29.5, depth: 29.5, height: 1.1 }, scene);
    roof.position.set(centerX, FLOOR_HEIGHT + 19.1, centerZ);
    makeStatic(roof, materials.marbleDark);
    build.walls.push(roof);
    const coffer = MeshBuilder.CreateBox(`coffer-${hallX}-${hallZ}`, { width: 14, depth: 14, height: 0.25 }, scene);
    coffer.position.set(centerX, FLOOR_HEIGHT + 18.48, centerZ);
    makeStatic(coffer, materials.shadow);
    coffer.rotation.y = Math.PI * 0.25;
    build.decor.push(coffer);
  } else {
    [-9.2, 9.2].forEach((offset) => {
      const fragment = MeshBuilder.CreateBox(`broken-vault-${hallX}-${hallZ}-${offset}`, { width: 10.2, depth: 29.5, height: 1.1 }, scene);
      fragment.position.set(centerX + offset, FLOOR_HEIGHT + 19.1, centerZ);
      makeStatic(fragment, materials.marbleDark);
      build.walls.push(fragment);
    });
  }
}

function buildBoundary(scene: Scene, materials: HouseMaterials, build: WorldBuild): void {
  const edge = CELL_SIZE * 2 + PLATFORM_SIZE / 2 + 1.2;
  for (let index = -2; index <= 2; index += 1) {
    const center = index * CELL_SIZE;
    const north = MeshBuilder.CreateBox(`north-wall-${index}`, { width: PLATFORM_SIZE + 4, height: 21.5, depth: 1.8 }, scene);
    north.position.set(center, FLOOR_HEIGHT + 9.8, -edge);
    const south = north.clone(`south-wall-${index}`);
    south.position.z = edge;
    const west = MeshBuilder.CreateBox(`west-wall-${index}`, { width: 1.8, height: 21.5, depth: PLATFORM_SIZE + 4 }, scene);
    west.position.set(-edge, FLOOR_HEIGHT + 9.8, center);
    const east = west.clone(`east-wall-${index}`);
    east.position.x = edge;
    [north, south, west, east].forEach((wall) => {
      makeStatic(wall, materials.stone, true);
      build.walls.push(wall);
    });

    const windowY = FLOOR_HEIGHT + 11.6;
    const windowSize = { width: 7.5, height: 9.2 };
    const northWindow = MeshBuilder.CreatePlane(`north-window-${index}`, windowSize, scene);
    northWindow.position.set(center, windowY, -edge + 0.92);
    const southWindow = northWindow.clone(`south-window-${index}`);
    southWindow.position.z = edge - 0.92;
    southWindow.rotation.y = Math.PI;
    const westWindow = MeshBuilder.CreatePlane(`west-window-${index}`, windowSize, scene);
    westWindow.position.set(-edge + 0.92, windowY, center);
    westWindow.rotation.y = Math.PI * 0.5;
    const eastWindow = westWindow.clone(`east-window-${index}`);
    eastWindow.position.x = edge - 0.92;
    eastWindow.rotation.y = -Math.PI * 0.5;
    [northWindow, southWindow, westWindow, eastWindow].forEach((windowMesh) => {
      windowMesh.material = materials.window;
      windowMesh.isPickable = false;
      build.decor.push(windowMesh);
    });
  }
}

function limb(
  name: string,
  scene: Scene,
  parent: TransformNode,
  material: HouseMaterials["statue"],
  position: Vector3,
  height: number,
  radius: number,
  rotationX = 0,
  rotationZ = 0,
): Mesh {
  const mesh = MeshBuilder.CreateCylinder(name, { height, diameterTop: radius * 1.65, diameterBottom: radius * 2, tessellation: 10 }, scene);
  mesh.parent = parent;
  mesh.position.copyFrom(position);
  mesh.rotation.x = rotationX;
  mesh.rotation.z = rotationZ;
  mesh.material = material;
  return mesh;
}

function createStatue(
  scene: Scene,
  materials: HouseMaterials,
  observation: Observation,
  shadows: ShadowGenerator,
): Mesh[] {
  const [hallX, hallZ] = observation.hallId.split(":").map(Number);
  const root = new TransformNode(`statue-${observation.id}`, scene);
  root.position.set(hallX * CELL_SIZE + observation.offsetX, FLOOR_HEIGHT, hallZ * CELL_SIZE + observation.offsetZ);
  root.rotation.y = observation.rotation;
  if (observation.kind === "child") root.scaling.setAll(0.78);

  const meshes: Mesh[] = [];
  const add = (mesh: Mesh): Mesh => {
    mesh.metadata = { observation } satisfies InspectableMetadata;
    mesh.isPickable = true;
    mesh.receiveShadows = true;
    shadows.addShadowCaster(mesh);
    meshes.push(mesh);
    return mesh;
  };

  const plinth = add(MeshBuilder.CreateBox(`plinth-${observation.id}`, { width: 3.6, height: 0.65, depth: 3.6 }, scene));
  plinth.parent = root;
  plinth.position.y = 0.32;
  plinth.material = materials.marbleDark;
  plinth.checkCollisions = true;

  const base = add(MeshBuilder.CreateCylinder(`round-plinth-${observation.id}`, { height: 0.42, diameter: 3.05, tessellation: 12 }, scene));
  base.parent = root;
  base.position.y = 0.85;
  base.material = materials.statue;

  const leftLeg = add(limb(`left-leg-${observation.id}`, scene, root, materials.statue, new Vector3(-0.45, 2.25, 0), 2.7, 0.48, 0, -0.04));
  const rightLeg = add(limb(`right-leg-${observation.id}`, scene, root, materials.statue, new Vector3(0.45, 2.25, 0), 2.7, 0.48, 0, 0.04));
  leftLeg.rotation.y = 0.04;
  rightLeg.rotation.y = -0.04;

  const drapery = add(MeshBuilder.CreateCylinder(`drapery-${observation.id}`, { height: 2.15, diameterTop: 1.7, diameterBottom: 2.4, tessellation: 13 }, scene));
  drapery.parent = root;
  drapery.position.y = 3.7;
  drapery.material = materials.statue;

  const torso = add(MeshBuilder.CreateSphere(`torso-${observation.id}`, { diameter: 2, segments: 12 }, scene));
  torso.parent = root;
  torso.position.y = 4.65;
  torso.scaling.set(0.83, 1.1, 0.48);
  torso.material = materials.statue;

  const head = add(MeshBuilder.CreateSphere(`head-${observation.id}`, { diameter: 1.05, segments: 12 }, scene));
  head.parent = root;
  head.position.set(0, 6.15, 0.02);
  head.scaling.set(0.82, 1.05, 0.86);
  head.material = materials.statue;

  const nose = add(MeshBuilder.CreateCylinder(`nose-${observation.id}`, { height: 0.34, diameterTop: 0.06, diameterBottom: 0.17, tessellation: 8 }, scene));
  nose.parent = root;
  nose.position.set(0, 6.18, -0.48);
  nose.rotation.x = Math.PI * 0.5;
  nose.material = materials.statue;

  const leftArmRotation = observation.kind === "navigator" ? -Math.PI * 0.5 : observation.kind === "bowl" ? -0.45 : -0.2;
  const rightArmRotation = observation.kind === "tide" ? Math.PI * 0.5 : observation.kind === "bowl" ? 0.45 : 0.25;
  const leftArm = add(limb(`left-arm-${observation.id}`, scene, root, materials.statue, new Vector3(-1, 4.55, 0), 2.25, 0.34, 0, leftArmRotation));
  const rightArm = add(limb(`right-arm-${observation.id}`, scene, root, materials.statue, new Vector3(1, 4.55, 0), 2.25, 0.34, 0, rightArmRotation));
  leftArm.rotation.x = observation.kind === "navigator" ? -0.25 : 0;
  rightArm.rotation.x = observation.kind === "tide" ? 0.18 : 0;

  if (observation.kind === "bowl") {
    const bowl = add(MeshBuilder.CreateTorus(`bowl-${observation.id}`, { diameter: 1.5, thickness: 0.22, tessellation: 18 }, scene));
    bowl.parent = root;
    bowl.position.set(0, 4.1, -0.9);
    bowl.rotation.x = Math.PI * 0.5;
    bowl.material = materials.bronze;
  }

  if (observation.kind === "bird") {
    const bird = add(MeshBuilder.CreateSphere(`bird-${observation.id}`, { diameter: 0.85, segments: 9 }, scene));
    bird.parent = root;
    bird.position.set(-1.45, 5.05, -0.25);
    bird.scaling.set(1.2, 0.65, 0.72);
    bird.material = materials.statue;
    const wing = add(MeshBuilder.CreatePolyhedron(`bird-wing-${observation.id}`, { type: 1, size: 0.65 }, scene));
    wing.parent = root;
    wing.position.set(-1.5, 5.25, -0.15);
    wing.scaling.set(1.5, 0.2, 0.8);
    wing.material = materials.statue;
  }

  if (observation.kind === "king") {
    for (let spike = -2; spike <= 2; spike += 1) {
      const crown = add(MeshBuilder.CreateCylinder(`crown-${observation.id}-${spike}`, { height: 0.7 + Math.abs(spike) * 0.08, diameterTop: 0, diameterBottom: 0.22, tessellation: 6 }, scene));
      crown.parent = root;
      crown.position.set(spike * 0.19, 6.94 - Math.abs(spike) * 0.05, 0);
      crown.material = materials.bronze;
    }
  }

  if (observation.kind === "moon") {
    const halo = add(MeshBuilder.CreateTorus(`halo-${observation.id}`, { diameter: 2.4, thickness: 0.13, tessellation: 24 }, scene));
    halo.parent = root;
    halo.position.set(0, 6.5, 0.2);
    halo.material = materials.bronze;
  }

  if (observation.kind === "navigator") {
    const rod = add(MeshBuilder.CreateCylinder(`navigator-rod-${observation.id}`, { height: 2.3, diameter: 0.12, tessellation: 8 }, scene));
    rod.parent = root;
    rod.position.set(-2, 4.4, -0.2);
    rod.rotation.z = Math.PI * 0.5;
    rod.material = materials.bronze;
  }

  return meshes;
}

function createLamps(scene: Scene, materials: HouseMaterials, glow: GlowLayer): PointLight[] {
  const placements = [
    [-7, -7], [7, -7], [-7, 7], [7, 7],
    [CELL_SIZE - 6, -CELL_SIZE + 8], [-CELL_SIZE + 8, CELL_SIZE - 7],
    [CELL_SIZE * 2 - 8, CELL_SIZE + 7], [-CELL_SIZE * 2 + 7, -CELL_SIZE - 6],
  ];
  return placements.map(([x, z], index) => {
    const bracket = MeshBuilder.CreateCylinder(`lamp-bracket-${index}`, { height: 1.5, diameter: 0.09, tessellation: 8 }, scene);
    bracket.position.set(x, FLOOR_HEIGHT + 6.35, z);
    bracket.material = materials.darkMetal;
    const orb = MeshBuilder.CreateSphere(`lamp-${index}`, { diameter: 0.42, segments: 10 }, scene);
    orb.position.set(x, FLOOR_HEIGHT + 5.6, z);
    orb.material = materials.lamp;
    orb.isPickable = false;
    glow.addIncludedOnlyMesh(orb);
    const light = new PointLight(`warm-light-${index}`, orb.position.clone(), scene);
    light.diffuse = new Color3(1, 0.58, 0.28);
    light.specular = new Color3(0.7, 0.32, 0.1);
    light.intensity = index < 4 ? 1.5 : 1.05;
    light.range = 19;
    return light;
  });
}

function createDust(scene: Scene): ParticleSystem {
  const texture = new DynamicTexture("dust-mote", { width: 64, height: 64 }, scene, false);
  const context = texture.getContext();
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,250,220,1)");
  gradient.addColorStop(0.18, "rgba(220,240,232,.7)");
  gradient.addColorStop(1, "rgba(180,220,215,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  texture.update(false);

  const dust = new ParticleSystem("airborne-salt", 1200, scene);
  dust.particleTexture = texture;
  dust.emitter = new Vector3(0, 9, 0);
  dust.minEmitBox = new Vector3(-88, -7, -88);
  dust.maxEmitBox = new Vector3(88, 11, 88);
  dust.color1 = new Color4(0.7, 0.83, 0.8, 0.38);
  dust.color2 = new Color4(0.95, 0.88, 0.66, 0.22);
  dust.colorDead = new Color4(0.4, 0.55, 0.55, 0);
  dust.minSize = 0.025;
  dust.maxSize = 0.095;
  dust.minLifeTime = 7;
  dust.maxLifeTime = 17;
  dust.emitRate = 62;
  dust.direction1 = new Vector3(-0.04, 0.015, -0.02);
  dust.direction2 = new Vector3(0.05, 0.07, 0.04);
  dust.minAngularSpeed = -0.15;
  dust.maxAngularSpeed = 0.15;
  dust.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  dust.start();
  return dust;
}

function createBirds(scene: Scene, materials: HouseMaterials): TransformNode[] {
  const birds: TransformNode[] = [];
  for (let index = 0; index < 7; index += 1) {
    const bird = new TransformNode(`bird-${index}`, scene);
    const leftWing = MeshBuilder.CreatePolyhedron(`left-wing-${index}`, { type: 1, size: 0.38 }, scene);
    leftWing.parent = bird;
    leftWing.position.x = -0.3;
    leftWing.scaling.set(1.5, 0.1, 0.55);
    leftWing.material = materials.shadow;
    const rightWing = leftWing.clone(`right-wing-${index}`);
    rightWing.parent = bird;
    rightWing.position.x = 0.3;
    rightWing.rotation.z = Math.PI;
    bird.metadata = { orbit: 12 + index * 3.8, speed: 0.045 + index * 0.004, phase: index * 0.9, height: 15.5 + (index % 3) * 1.5 };
    birds.push(bird);
  }
  return birds;
}

function mergeStaticMeshes(build: WorldBuild): void {
  const merge = (name: string, meshes: Mesh[], collisions: boolean): void => {
    if (meshes.length === 0) return;
    const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, true);
    if (merged) {
      merged.name = name;
      merged.checkCollisions = collisions;
      merged.receiveShadows = true;
      merged.isPickable = collisions;
      merged.freezeWorldMatrix();
    }
  };
  merge("house-floors", build.floors, true);
  merge("house-walls", build.walls, true);
  merge("house-inlays", build.decor, false);
}

export async function createHouseWorld(
  engine: Engine,
  canvas: HTMLCanvasElement,
  onProgress: (message: string) => void,
): Promise<HouseWorld> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.025, 0.055, 0.067, 1);
  scene.ambientColor = new Color3(0.08, 0.12, 0.12);
  scene.gravity = new Vector3(0, -0.42, 0);
  scene.collisionsEnabled = true;
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0063;
  scene.fogColor = new Color3(0.055, 0.11, 0.13);

  const camera = new UniversalCamera("wanderer", new Vector3(0, FLOOR_HEIGHT + 1.75, 7), scene);
  camera.setTarget(new Vector3(0, FLOOR_HEIGHT + 2.2, -12));
  camera.minZ = 0.06;
  camera.maxZ = 390;
  camera.fov = 1.06;
  camera.speed = 0.42;
  camera.inertia = 0.68;
  camera.angularSensibility = 2850;
  camera.checkCollisions = true;
  camera.applyGravity = true;
  camera.ellipsoid = new Vector3(0.48, 0.88, 0.48);
  camera.ellipsoidOffset = new Vector3(0, -0.9, 0);
  camera.keysUp = [87, 38];
  camera.keysDown = [83, 40];
  camera.keysLeft = [65, 37];
  camera.keysRight = [68, 39];
  scene.activeCamera = camera;

  const hemisphere = new HemisphericLight("sky-light", new Vector3(0.18, 1, -0.08), scene);
  hemisphere.diffuse = new Color3(0.4, 0.57, 0.59);
  hemisphere.groundColor = new Color3(0.025, 0.05, 0.052);
  hemisphere.intensity = 0.54;

  const moon = new DirectionalLight("moon", new Vector3(-0.42, -0.86, 0.25), scene);
  moon.position = new Vector3(48, 72, -55);
  moon.diffuse = new Color3(0.56, 0.72, 0.78);
  moon.specular = new Color3(0.42, 0.58, 0.65);
  moon.intensity = 1.72;

  const moonShaft = new SpotLight("moon-shaft", new Vector3(0, 29, 0), new Vector3(0, -1, 0), Math.PI * 0.28, 1.8, scene);
  moonShaft.diffuse = new Color3(0.44, 0.74, 0.77);
  moonShaft.intensity = 5.2;
  moonShaft.range = 56;

  const shadowGenerator = new ShadowGenerator(engine.getRenderWidth() > 1200 ? 2048 : 1024, moon);
  shadowGenerator.useBlurExponentialShadowMap = true;
  shadowGenerator.blurKernel = 24;
  shadowGenerator.bias = 0.0015;
  shadowGenerator.normalBias = 0.025;

  const pipeline = new DefaultRenderingPipeline("atmosphere", true, scene, [camera]);
  pipeline.samples = engine.getRenderWidth() > 1100 ? 2 : 1;
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.74;
  pipeline.bloomWeight = 0.18;
  pipeline.bloomKernel = 56;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.contrast = 1.18;
  pipeline.imageProcessing.exposure = 1.12;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 1.9;
  pipeline.imageProcessing.vignetteStretch = 0.22;
  pipeline.imageProcessing.vignetteColor = new Color4(0.01, 0.025, 0.03, 1);

  const glow = new GlowLayer("lamp-haze", scene, { blurKernelSize: 48 });
  glow.intensity = 0.42;

  onProgress("Mixing moonlight with the tide…");
  const materials = createHouseMaterials(scene);
  createSky(scene);
  const tide = createTideSurface(scene);
  const templates = createTemplates(scene, materials);
  const build: WorldBuild = { floors: [], walls: [], decor: [], shadowCasters: [] };
  await nextFrame();

  onProgress("Raising columns from the sea…");
  HALLS.forEach((hall) => {
    buildPlatform(hall.x, hall.z, scene, materials, build);
    buildColumnsAndArches(hall.x, hall.z, templates);
    buildUpperGallery(hall.x, hall.z, scene, materials, templates, build);
    buildCeiling(hall.x, hall.z, hall.ceiling, scene, materials, build);
  });
  buildBoundary(scene, materials, build);
  mergeStaticMeshes(build);
  await nextFrame();

  onProgress("Waking the statues…");
  const inspectables = OBSERVATIONS.flatMap((observation) => createStatue(scene, materials, observation, shadowGenerator));
  createLamps(scene, materials, glow);
  createDust(scene);
  const birds = createBirds(scene, materials);
  await nextFrame();

  onProgress("Remembering the final hall…");
  scene.executeWhenReady(() => {
    canvas.dataset.ready = "true";
  });

  const startPosition = camera.position.clone();
  const update = (elapsedSeconds: number, tideAmount: number): void => {
    const tideHeight = 0.05 + tideAmount * 0.86;
    tide.update(elapsedSeconds, tideHeight, camera.position);
    moonShaft.intensity = 4.7 + Math.sin(elapsedSeconds * 0.16) * 0.55;
    birds.forEach((bird) => {
      const data = bird.metadata as { orbit: number; speed: number; phase: number; height: number };
      const angle = elapsedSeconds * data.speed + data.phase;
      bird.position.set(Math.cos(angle) * data.orbit, data.height + Math.sin(angle * 1.7) * 0.8, Math.sin(angle) * data.orbit);
      bird.rotation.y = -angle + Math.PI * 0.5;
      bird.rotation.z = Math.sin(elapsedSeconds * 1.8 + data.phase) * 0.13;
    });
    if (camera.position.y < 0.6 || Math.abs(camera.position.x) > 96 || Math.abs(camera.position.z) > 96) {
      camera.position.copyFrom(startPosition);
      camera.setTarget(new Vector3(0, FLOOR_HEIGHT + 2.2, -12));
      camera.cameraDirection.setAll(0);
    }
  };

  const reset = (): void => {
    camera.position.copyFrom(startPosition);
    camera.setTarget(new Vector3(0, FLOOR_HEIGHT + 2.2, -12));
    camera.cameraDirection.setAll(0);
    camera.cameraRotation.setAll(0);
  };

  return { scene, camera, tide, inspectables, reset, update };
}

export function forwardHorizontal(camera: UniversalCamera): Vector3 {
  const forward = camera.getDirection(Axis.Z);
  forward.y = 0;
  return forward.normalize();
}
