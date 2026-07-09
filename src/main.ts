import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Effect,
  Engine,
  GlowLayer,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  StandardMaterial,
  TransformNode,
  UniversalCamera,
  Vector3,
} from "@babylonjs/core";
import "./style.css";

const canvas = document.querySelector<HTMLCanvasElement>("#world")!;
const loading = document.querySelector<HTMLElement>("#loading")!;
const arrival = document.querySelector<HTMLElement>("#arrival")!;
const enter = document.querySelector<HTMLButtonElement>("#enter")!;
const hud = document.querySelector<HTMLElement>("#hud")!;
const prompt = document.querySelector<HTMLElement>("#prompt")!;
const locationName = document.querySelector<HTMLElement>("#location")!;
const tideState = document.querySelector<HTMLElement>("#tide-state")!;
const soundButton = document.querySelector<HTMLButtonElement>("#sound")!;
const helpButton = document.querySelector<HTMLButtonElement>("#help")!;
const reading = document.querySelector<HTMLElement>("#reading")!;
const readingTitle = document.querySelector<HTMLElement>("#reading-title")!;
const readingText = document.querySelector<HTMLElement>("#reading-text")!;
const instructions = document.querySelector<HTMLElement>("#instructions")!;

const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, adaptToDeviceRatio: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.055, 0.095, 0.125, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.0095;
scene.fogColor = new Color3(0.075, 0.125, 0.15);
scene.collisionsEnabled = true;

const camera = new UniversalCamera("visitor", new Vector3(0, 2.25, -74), scene);
camera.minZ = 0.08;
camera.speed = 0.47;
camera.inertia = 0.78;
camera.angularSensibility = 3800;
camera.keysUp = [87];
camera.keysDown = [83];
camera.keysLeft = [65];
camera.keysRight = [68];
camera.attachControl(canvas, true);
camera.checkCollisions = true;
camera.ellipsoid = new Vector3(0.52, 1, 0.52);
camera.ellipsoidOffset = new Vector3(0, -1, 0);
camera.rotation = new Vector3(0, 0, 0);

const moon = new HemisphericLight("cold sky", new Vector3(0, 1, 0), scene);
moon.diffuse = new Color3(0.42, 0.56, 0.63);
moon.groundColor = new Color3(0.08, 0.1, 0.1);
moon.intensity = 0.64;
const sun = new DirectionalLight("distant window", new Vector3(-0.18, -0.65, 0.4), scene);
sun.position = new Vector3(18, 30, -42);
sun.diffuse = new Color3(0.85, 0.9, 0.8);
sun.intensity = 1.45;
const glow = new GlowLayer("light around windows", scene, { blurKernelSize: 40 });
glow.intensity = 0.48;

const seeded = (seed: number) => {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
};
const random = seeded(2109);

function stoneTexture(): DynamicTexture {
  const texture = new DynamicTexture("weathered limestone", { width: 768, height: 768 }, scene, false);
  const ctx = texture.getContext();
  ctx.fillStyle = "#627276";
  ctx.fillRect(0, 0, 768, 768);
  for (let y = 0; y < 768; y += 72) {
    ctx.fillStyle = "rgba(26, 37, 39, .38)";
    ctx.fillRect(0, y, 768, 2);
    for (let x = (Math.floor(y / 72) % 2) * -50; x < 768; x += 154) ctx.fillRect(x, y, 2, 72);
  }
  for (let i = 0; i < 2400; i++) {
    const a = Math.floor(random() * 20) + 3;
    ctx.fillStyle = `rgba(${random() > 0.52 ? "235, 239, 223" : "17, 29, 33"}, ${a / 100})`;
    ctx.fillRect(random() * 768, random() * 768, random() * 8 + 1, random() * 2 + 1);
  }
  texture.uScale = 2.6;
  texture.vScale = 2.6;
  texture.update();
  return texture;
}

const limestone = new StandardMaterial("salted stone", scene);
limestone.diffuseTexture = stoneTexture();
limestone.diffuseColor = new Color3(0.46, 0.56, 0.57);
limestone.specularColor = new Color3(0.02, 0.035, 0.035);
limestone.ambientColor = new Color3(0.16, 0.2, 0.2);
limestone.roughness = 0.96;

const darkStone = new StandardMaterial("deepened stone", scene);
darkStone.diffuseTexture = limestone.diffuseTexture;
darkStone.diffuseColor = new Color3(0.23, 0.31, 0.32);
darkStone.specularColor = Color3.Black();
darkStone.roughness = 1;

const gildedStone = new StandardMaterial("ancient carved stone", scene);
gildedStone.diffuseColor = new Color3(0.45, 0.49, 0.4);
gildedStone.specularColor = new Color3(0.1, 0.12, 0.08);
gildedStone.roughness = 0.8;

function solid(mesh: Mesh, material = limestone): Mesh {
  mesh.material = material;
  mesh.checkCollisions = true;
  mesh.receiveShadows = true;
  return mesh;
}

function box(name: string, width: number, height: number, depth: number, pos: Vector3, material = limestone, collides = true): Mesh {
  const mesh = MeshBuilder.CreateBox(name, { width, height, depth }, scene);
  mesh.position = pos;
  mesh.material = material;
  mesh.checkCollisions = collides;
  return mesh;
}

function cylinder(name: string, diameter: number, height: number, pos: Vector3, material = limestone, collides = true): Mesh {
  const mesh = MeshBuilder.CreateCylinder(name, { diameter, height, tessellation: 10 }, scene);
  mesh.position = pos;
  mesh.material = material;
  mesh.checkCollisions = collides;
  return mesh;
}

function makeArch(z: number): void {
  const path: Vector3[] = [];
  for (let step = 0; step <= 22; step++) {
    const t = step / 22;
    const x = -23 + 46 * t;
    const y = 3.1 + 21.8 * Math.sin(Math.PI * t) ** 0.72;
    path.push(new Vector3(x, y, z));
  }
  const arch = MeshBuilder.CreateTube(`vault rib ${z}`, { path, radius: 0.56, tessellation: 8 }, scene);
  arch.material = darkStone;
  arch.checkCollisions = true;
  const innerPath = path.map((p) => new Vector3(p.x, p.y - 1.2, p.z + 0.15));
  const inset = MeshBuilder.CreateTube(`vault line ${z}`, { path: innerPath, radius: 0.075, tessellation: 5 }, scene);
  inset.material = gildedStone;
}

function createWindow(side: -1 | 1, z: number, height: number): void {
  const texture = new DynamicTexture(`clouded aperture ${side} ${z}`, { width: 256, height: 512 }, scene, false);
  const ctx = texture.getContext();
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#e7e6c9");
  grad.addColorStop(0.2, "#b7d9d1");
  grad.addColorStop(0.7, "#41666b");
  grad.addColorStop(1, "#152d37");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = "rgba(244, 234, 180, .3)";
    ctx.lineWidth = 1 + random() * 2;
    ctx.beginPath();
    ctx.arc(128, 180, 30 + i * 15, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  texture.update();
  const material = new StandardMaterial(`window light ${side} ${z}`, scene);
  material.diffuseTexture = texture;
  material.emissiveTexture = texture;
  material.emissiveColor = new Color3(0.78, 0.9, 0.82);
  material.disableLighting = true;
  const window = MeshBuilder.CreatePlane(`high opening ${side} ${z}`, { width: 5.6, height }, scene);
  window.position = new Vector3(side * 23.55, 13, z);
  window.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
  window.material = material;

  const shaftMaterial = new StandardMaterial(`dust shaft ${side} ${z}`, scene);
  shaftMaterial.diffuseColor = new Color3(0.65, 0.83, 0.76);
  shaftMaterial.emissiveColor = new Color3(0.12, 0.24, 0.21);
  shaftMaterial.alpha = 0.08;
  shaftMaterial.backFaceCulling = false;
  const shaft = MeshBuilder.CreatePlane(`slant of light ${side} ${z}`, { width: 5, height: 18 }, scene);
  shaft.position = new Vector3(side * 17.5, 9, z + 2);
  shaft.rotation = new Vector3(0.2, side * 0.85, side * 0.08);
  shaft.material = shaftMaterial;
}

function makeStatue(x: number, z: number, scale: number, seed: number): void {
  const r = seeded(seed);
  const root = new TransformNode(`stone witness ${seed}`, scene);
  root.position = new Vector3(x, 0, z);
  root.rotation.y = r() * Math.PI * 2;
  const plinth = box(`plinth ${seed}`, 2.35 * scale, 1.2 * scale, 2.35 * scale, new Vector3(0, 0.6 * scale, 0), darkStone, false);
  plinth.parent = root;
  const body = cylinder(`body ${seed}`, 0.82 * scale, 3.7 * scale, new Vector3(0, 2.75 * scale, 0), gildedStone, false);
  body.scaling.x = 1.05 + r() * .35;
  body.parent = root;
  const shoulders = box(`shoulders ${seed}`, 1.9 * scale, .62 * scale, .7 * scale, new Vector3(0, 4.15 * scale, 0), gildedStone, false);
  shoulders.parent = root;
  const head = MeshBuilder.CreateIcoSphere(`faceless head ${seed}`, { radius: .6 * scale, subdivisions: 2 }, scene);
  head.position = new Vector3((r() - .5) * .14, 5.05 * scale, 0);
  head.material = gildedStone;
  head.parent = root;
  for (const side of [-1, 1]) {
    const arm = box(`arm ${seed} ${side}`, .34 * scale, 2.15 * scale, .38 * scale, new Vector3(side * 1.02 * scale, 3.2 * scale, .05), gildedStone, false);
    arm.rotation.z = side * (0.14 + r() * .55);
    arm.parent = root;
  }
  if (r() > .52) {
    const relic = MeshBuilder.CreateSphere(`relic ${seed}`, { diameter: .42 * scale, segments: 8 }, scene);
    relic.position = new Vector3(.73 * scale, 2.3 * scale, -.2 * scale);
    relic.material = limestone;
    relic.parent = root;
  }
}

function createBirds(): TransformNode[] {
  const wingMaterial = new StandardMaterial("bird silhouettes", scene);
  wingMaterial.diffuseColor = new Color3(0.02, 0.04, 0.05);
  wingMaterial.emissiveColor = new Color3(0.01, 0.03, 0.03);
  const birds: TransformNode[] = [];
  for (let i = 0; i < 17; i++) {
    const bird = new TransformNode(`bird ${i}`, scene);
    const wingL = MeshBuilder.CreatePlane(`left wing ${i}`, { width: .55, height: .12 }, scene);
    wingL.parent = bird; wingL.position.x = -.26; wingL.material = wingMaterial;
    const wingR = MeshBuilder.CreatePlane(`right wing ${i}`, { width: .55, height: .12 }, scene);
    wingR.parent = bird; wingR.position.x = .26; wingR.material = wingMaterial;
    bird.position = new Vector3((random() - .5) * 30, 10 + random() * 10, -42 + random() * 115);
    bird.metadata = { phase: random() * Math.PI * 2, radius: 3 + random() * 10, baseZ: bird.position.z };
    birds.push(bird);
  }
  return birds;
}

function buildHouse(): void {
  // Continuous hall surfaces and collision boundaries.
  solid(box("the low floor", 47, .65, 226, new Vector3(0, -.34, 0), darkStone));
  solid(box("western boundary", .8, 28, 226, new Vector3(-24, 13.6, 0), darkStone));
  solid(box("eastern boundary", .8, 28, 226, new Vector3(24, 13.6, 0), darkStone));
  solid(box("northern silence", 47, 28, .8, new Vector3(0, 13.6, 113), darkStone));
  solid(box("southern silence", 47, 28, .8, new Vector3(0, 13.6, -113), darkStone));

  for (let z = -102; z <= 102; z += 12) {
    makeArch(z);
    for (const side of [-1, 1]) {
      const x = side * 19.6;
      cylinder(`column ${side} ${z}`, 2.05, 16.5, new Vector3(x, 8.25, z), limestone);
      cylinder(`column base ${side} ${z}`, 2.75, 1.25, new Vector3(x, .62, z), darkStone);
      cylinder(`column crown ${side} ${z}`, 2.85, .9, new Vector3(x, 16.25, z), limestone);
      cylinder(`column cap ${side} ${z}`, 2.4, .65, new Vector3(x, 16.95, z), gildedStone);
    }
  }
  for (let z = -96; z <= 96; z += 24) {
    createWindow(-1, z, 11);
    createWindow(1, z + 9, 11);
  }

  // Inlaid paths give the long floor a slower visual rhythm.
  for (let z = -106; z < 106; z += 8) {
    const left = box(`west slab ${z}`, 12.6, .07, 6.5, new Vector3(-11.15, .03, z), limestone, false);
    const right = box(`east slab ${z}`, 12.6, .07, 6.5, new Vector3(11.15, .03, z), limestone, false);
    left.material = z % 16 === 0 ? darkStone : limestone;
    right.material = z % 16 === 0 ? darkStone : limestone;
  }

  // Pools, bridges, and interrupted steps make this a house shaped by water rather than a corridor.
  for (const z of [-55, -12, 33, 75]) {
    const poolRim = box(`tide basin ${z}`, 13.4, .3, 9.4, new Vector3(0, .02, z), darkStone, false);
    poolRim.material = darkStone;
    for (const x of [-6, 6]) {
      box(`bridge ${z} ${x}`, 4.4, .24, 2.15, new Vector3(x, .26, z), limestone, false);
    }
  }

  const placements: Array<[number, number, number]> = [
    [-14.5, -83, 1.08], [14.6, -69, .88], [-14.7, -48, .94], [14.5, -31, 1.17],
    [-14.5, -9, 1.24], [14.5, 8, .84], [-14.5, 29, .97], [14.6, 47, 1.18],
    [-14.4, 69, .86], [14.5, 83, 1.08], [-7.5, 98, 1.5], [8, 101, 1.48],
  ];
  placements.forEach(([x, z, s], i) => makeStatue(x, z, s, 87 + i * 19));

  // A distant raised sanctuary closes the far sightline without making the hall feel small.
  for (let i = 0; i < 6; i++) box(`sanctuary step ${i}`, 21 - i * 2.1, .45, 3.1, new Vector3(0, .22 + i * .45, 104 + i * 1.32), limestone, false);
  const altar = box("the quiet altar", 4.1, 4.7, 2.1, new Vector3(0, 4.4, 107), gildedStone, false);
  const orbMaterial = new StandardMaterial("quiet sun", scene);
  orbMaterial.emissiveColor = new Color3(0.48, 0.73, 0.66);
  orbMaterial.diffuseColor = new Color3(0.18, 0.35, 0.33);
  const orb = MeshBuilder.CreateSphere("salt moon", { diameter: 2.1, segments: 16 }, scene);
  orb.position = new Vector3(0, 8.2, 107); orb.material = orbMaterial;
}

Effect.ShadersStore["tideVertexShader"] = `
  precision highp float;
  attribute vec3 position;
  uniform mat4 worldViewProjection;
  uniform float time;
  varying float wave;
  varying vec3 p;
  void main(void) {
    vec3 pos = position;
    wave = sin(pos.x * .42 + time * .72) * .12 + cos(pos.z * .29 - time * .44) * .13;
    pos.y += wave;
    p = pos;
    gl_Position = worldViewProjection * vec4(pos, 1.0);
  }`;
Effect.ShadersStore["tideFragmentShader"] = `
  precision highp float;
  uniform float time;
  varying float wave;
  varying vec3 p;
  void main(void) {
    float bands = .5 + .5 * sin((p.x - p.z) * 1.4 + time * 1.8);
    vec3 deep = vec3(.028, .15, .19);
    vec3 shallow = vec3(.16, .42, .43);
    vec3 col = mix(deep, shallow, bands * .32 + .26 + wave * .8);
    gl_FragColor = vec4(col, .81);
  }`;
const tideMaterial = new ShaderMaterial("living tide", scene, { vertex: "tide", fragment: "tide" }, {
  attributes: ["position"], uniforms: ["worldViewProjection", "time"],
});
tideMaterial.backFaceCulling = false;
tideMaterial.alphaMode = 2;
const water = MeshBuilder.CreateGround("the tide", { width: 12.5, height: 215, subdivisions: 120 }, scene);
water.position.y = .1;
water.material = tideMaterial;
water.isPickable = false;
for (const z of [-55, -12, 33, 75]) {
  const pool = MeshBuilder.CreateGround(`tide pool ${z}`, { width: 12.4, height: 8.4, subdivisions: 20 }, scene);
  pool.position = new Vector3(0, .15, z); pool.material = tideMaterial; pool.isPickable = false;
}

buildHouse();
const birds = createBirds();

type Inscription = { position: Vector3; title: string; body: string };
const inscriptions: Inscription[] = [
  { position: new Vector3(-14.5, 2, -48), title: "The weathered plinth", body: "The stone is cool beneath your hand. Its marks are not a language, exactly—more a patient record of water arriving, retreating, and arriving again." },
  { position: new Vector3(14.5, 2, 8), title: "A figure with no face", body: "This statue has watched the same hall through more tides than anyone could count. It seems less lonely than the living would be." },
  { position: new Vector3(-14.5, 2, 69), title: "Salt in the joints", body: "White crystals gather in every seam. The House does not resist the sea. It makes a place for it, and calls that place beautiful." },
  { position: new Vector3(0, 4, 104), title: "The high sanctuary", body: "Up here the water becomes a silver line between the pillars. Far below, the echo of your footsteps continues after you have stopped walking." },
];

class HouseSound {
  private context?: AudioContext;
  private gain?: GainNode;
  private noise?: AudioBufferSourceNode;
  private bellTimer?: number;
  private active = false;

  toggle(): boolean {
    if (this.active) { this.stop(); return false; }
    this.start(); return true;
  }

  private start(): void {
    const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    this.context = new Context();
    const context = this.context;
    const buffer = context.createBuffer(1, context.sampleRate * 5, context.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) { brown = (brown + (Math.random() * 2 - 1) * .03) * .995; data[i] = brown; }
    const source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
    const filter = context.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 360;
    this.gain = context.createGain(); this.gain.gain.value = .075;
    source.connect(filter).connect(this.gain).connect(context.destination); source.start();
    this.noise = source;
    this.active = true;
    this.ring();
    this.bellTimer = window.setInterval(() => this.ring(), 21000);
  }

  private ring(): void {
    if (!this.context || !this.gain) return;
    const now = this.context.currentTime;
    [196, 247, 294].forEach((frequency, i) => {
      const bell = this.context!.createOscillator(); const gain = this.context!.createGain();
      bell.type = "sine"; bell.frequency.value = frequency;
      gain.gain.setValueAtTime(.0001, now + i * .08);
      gain.gain.exponentialRampToValueAtTime(.025 / (i + 1), now + .035 + i * .08);
      gain.gain.exponentialRampToValueAtTime(.0001, now + 5.2 + i * .22);
      bell.connect(gain).connect(this.gain!); bell.start(now + i * .08); bell.stop(now + 6 + i * .2);
    });
  }

  private stop(): void {
    this.noise?.stop(); this.context?.close();
    if (this.bellTimer) window.clearInterval(this.bellTimer);
    this.active = false; this.context = undefined; this.gain = undefined; this.noise = undefined;
  }
}

const ambient = new HouseSound();
let entered = false;
let activeInscription: Inscription | undefined;
let pausedByPanel = false;

function nearestInscription(): Inscription | undefined {
  return inscriptions
    .map((item) => ({ item, distance: Vector3.Distance(camera.position, item.position) }))
    .sort((a, b) => a.distance - b.distance)[0]?.distance < 4.7
    ? inscriptions.map((item) => ({ item, distance: Vector3.Distance(camera.position, item.position) })).sort((a, b) => a.distance - b.distance)[0].item
    : undefined;
}

function setPanel(panel: HTMLElement, visible: boolean): void {
  panel.classList.toggle("hidden", !visible);
  pausedByPanel = visible;
  if (visible && document.pointerLockElement === canvas) document.exitPointerLock();
}

function closePanels(): void {
  setPanel(reading, false); setPanel(instructions, false); activeInscription = undefined;
}

function openInscription(item: Inscription): void {
  activeInscription = item;
  readingTitle.textContent = item.title;
  readingText.textContent = item.body;
  setPanel(reading, true);
}

for (const close of document.querySelectorAll<HTMLButtonElement>(".close")) close.addEventListener("click", closePanels);
reading.addEventListener("click", (event) => { if (event.target === reading) closePanels(); });
helpButton.addEventListener("click", () => setPanel(instructions, true));
soundButton.addEventListener("click", () => {
  const on = ambient.toggle();
  soundButton.textContent = `Sound: ${on ? "on" : "off"}`;
  soundButton.setAttribute("aria-pressed", String(on));
});

function enterHouse(): void {
  entered = true;
  arrival.classList.add("hidden"); hud.classList.remove("hidden");
  canvas.focus();
  canvas.requestPointerLock?.();
}
enter.addEventListener("click", enterHouse);
canvas.addEventListener("click", () => { if (entered && !pausedByPanel && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); });

document.addEventListener("keydown", (event) => {
  if (!entered) return;
  if (event.code === "KeyE") {
    event.preventDefault();
    if (pausedByPanel) { closePanels(); return; }
    const close = nearestInscription();
    if (close) openInscription(close);
  }
  if (event.code === "Escape") closePanels();
});

document.addEventListener("pointerlockchange", () => {
  if (entered && !pausedByPanel && document.pointerLockElement !== canvas) prompt.textContent = "Click the House to continue";
});

let startTime = performance.now();
scene.onBeforeRenderObservable.add(() => {
  const time = (performance.now() - startTime) / 1000;
  tideMaterial.setFloat("time", time);
  water.position.y = .1 + Math.sin(time * .16) * .17;
  tideState.textContent = Math.cos(time * .16) > 0 ? "RISING" : "FALLING";
  camera.position.y = 2.25;
  camera.rotation.x = Math.max(-1.35, Math.min(1.35, camera.rotation.x));
  for (const bird of birds) {
    const data = bird.metadata as { phase: number; radius: number; baseZ: number };
    const phase = time * .46 + data.phase;
    bird.position.x = Math.sin(phase) * data.radius;
    bird.position.z = data.baseZ + Math.cos(phase * .7) * data.radius * .7;
    bird.position.y = 14 + Math.sin(phase * 1.7) * 1.7 + (data.phase % 3);
    bird.rotation.y = phase + Math.PI / 2;
    for (const child of bird.getChildMeshes()) child.rotation.z = Math.sin(time * 11 + data.phase) * .55;
  }
  if (entered && !pausedByPanel) {
    const close = nearestInscription();
    prompt.textContent = close ? "Press E to read the stone" : document.pointerLockElement === canvas ? "" : "Click the House to continue";
    const z = camera.position.z;
    locationName.textContent = z < -38 ? "THE LOWEST HALLS" : z < 42 ? "THE HALL OF TIDES" : "THE DISTANT SANCTUARY";
  }
});

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());

window.setTimeout(() => { loading.classList.add("hidden"); arrival.classList.remove("hidden"); }, 1500);
