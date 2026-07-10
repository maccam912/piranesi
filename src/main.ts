import { Engine, Matrix, Scalar, Vector3 } from "@babylonjs/core";
import "./style.css";
import { HouseAudio } from "./audio";
import { HALLS, OBSERVATIONS, getHallAt, toRoman, type Hall, type Observation } from "./house-data";
import { createHouseWorld, forwardHorizontal, type HouseWorld, type InspectableMetadata } from "./world";

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing interface element: ${id}`);
  return node as T;
}

const canvas = element<HTMLCanvasElement>("world");
const intro = element<HTMLElement>("intro");
const enterButton = element<HTMLButtonElement>("enter");
const loading = element<HTMLElement>("loading");
const loadingDetail = element<HTMLElement>("loading-detail");
const hud = element<HTMLElement>("hud");
const placeName = element<HTMLElement>("place-name");
const placeDetail = element<HTMLElement>("place-detail");
const compassTrack = element<HTMLElement>("compass-track");
const tideState = element<HTMLElement>("tide-state");
const tideHeight = element<HTMLElement>("tide-height");
const tideFill = element<HTMLElement>("tide-fill");
const tideEta = element<HTMLElement>("tide-eta");
const crosshair = element<HTMLElement>("crosshair");
const observePrompt = element<HTMLElement>("observe-prompt");
const soundState = element<HTMLElement>("sound-state");
const discoveredCount = element<HTMLElement>("discovered-count");
const discoveryFill = element<HTMLElement>("discovery-fill");
const observationPanel = element<HTMLElement>("observation");
const observationNumber = element<HTMLElement>("observation-number");
const observationTitle = element<HTMLElement>("observation-title");
const observationText = element<HTMLElement>("observation-text");
const closeObservation = element<HTMLButtonElement>("close-observation");
const mapPanel = element<HTMLElement>("map");
const closeMap = element<HTMLButtonElement>("close-map");
const mapGrid = element<HTMLElement>("map-grid");
const mapCurrent = element<HTMLElement>("map-current");
const mapNote = element<HTMLElement>("map-note");
const mapDiscovered = element<HTMLElement>("map-discovered");
const statuesDiscovered = element<HTMLElement>("statues-discovered");
const mapTide = element<HTMLElement>("map-tide");
const pause = element<HTMLElement>("pause");
const resume = element<HTMLButtonElement>("resume");
const toast = element<HTMLElement>("toast");
const toastTitle = element<HTMLElement>("toast-title");
const touchControls = element<HTMLElement>("touch-controls");
const movePad = element<HTMLElement>("move-pad");
const moveStick = element<HTMLElement>("move-stick");
const lookPad = element<HTMLElement>("look-pad");
const touchObserve = element<HTMLButtonElement>("touch-observe");
const touchMap = element<HTMLButtonElement>("touch-map");

const isTouch = window.matchMedia("(pointer: coarse)").matches;
const audio = new HouseAudio();
const discoveredHalls = new Set<string>();
const discoveredStatues = new Set<string>();
let world: HouseWorld | null = null;
let started = false;
let panelOpen = false;
let currentHall: Hall = getHallAt(0, 0);
let currentObservation: Observation | null = null;
let toastTimer = 0;
let pickTimer = 0;
let lastFrameTime = performance.now();
let previousPosition = new Vector3(0, 0, 0);
let moveInput = { x: 0, y: 0 };
let rising = true;

function restoreMemory(): void {
  try {
    const savedHalls = JSON.parse(localStorage.getItem("piranesi-halls") ?? "[]") as string[];
    const savedStatues = JSON.parse(localStorage.getItem("piranesi-statues") ?? "[]") as string[];
    savedHalls.filter((id) => HALLS.some((hall) => hall.id === id)).forEach((id) => discoveredHalls.add(id));
    savedStatues.filter((id) => OBSERVATIONS.some((item) => item.id === id)).forEach((id) => discoveredStatues.add(id));
  } catch {
    localStorage.removeItem("piranesi-halls");
    localStorage.removeItem("piranesi-statues");
  }
}

function saveMemory(): void {
  try {
    localStorage.setItem("piranesi-halls", JSON.stringify([...discoveredHalls]));
    localStorage.setItem("piranesi-statues", JSON.stringify([...discoveredStatues]));
  } catch {
    // The House works even when private browsing denies storage.
  }
}

function buildMap(): void {
  const statueHalls = new Set(OBSERVATIONS.map((observation) => observation.hallId));
  HALLS.forEach((hall) => {
    const cell = document.createElement("div");
    cell.className = "map-cell";
    cell.dataset.hall = hall.id;
    cell.setAttribute("aria-label", hall.name);
    cell.title = hall.name;
    if (statueHalls.has(hall.id)) cell.classList.add("has-statue");
    mapGrid.append(cell);
  });
}

function updateMap(): void {
  mapGrid.querySelectorAll<HTMLElement>(".map-cell").forEach((cell) => {
    cell.classList.toggle("is-discovered", discoveredHalls.has(cell.dataset.hall ?? ""));
    cell.classList.toggle("is-current", cell.dataset.hall === currentHall.id);
  });
  mapCurrent.textContent = currentHall.name;
  mapNote.textContent = currentHall.note;
  mapDiscovered.textContent = `${discoveredHalls.size} / ${HALLS.length}`;
  statuesDiscovered.textContent = `${discoveredStatues.size} / ${OBSERVATIONS.length}`;
  mapTide.textContent = rising ? "RISING" : "EBBING";
}

function updateMemoryCounters(): void {
  discoveredCount.textContent = String(discoveredHalls.size);
  discoveryFill.style.width = `${Math.max(4, (discoveredHalls.size / HALLS.length) * 100)}%`;
  updateMap();
}

function showToast(label: string, title: string): void {
  const toastLabel = toast.querySelector("p");
  if (toastLabel) toastLabel.textContent = label;
  toastTitle.textContent = title;
  toast.classList.remove("is-hidden");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add("is-hidden"), 3600);
}

function rememberHall(hall: Hall, announce: boolean): void {
  currentHall = hall;
  placeName.textContent = hall.name;
  placeDetail.textContent = `LOWER HOUSE · ${hall.region}`;
  const isNew = !discoveredHalls.has(hall.id);
  discoveredHalls.add(hall.id);
  updateMemoryCounters();
  saveMemory();
  if (announce && isNew) showToast("HALL REMEMBERED", hall.name);
}

function requestFocus(): void {
  if (isTouch || panelOpen || !started) return;
  void canvas.requestPointerLock?.();
}

function attachWalking(): void {
  if (!world || isTouch) return;
  world.camera.attachControl(canvas, true);
}

function detachWalking(): void {
  world?.camera.detachControl();
}

function closePanels(recapture = true): void {
  observationPanel.classList.add("is-hidden");
  mapPanel.classList.add("is-hidden");
  panelOpen = false;
  if (isTouch) {
    touchControls.classList.remove("is-hidden");
  } else {
    attachWalking();
    if (recapture) requestFocus();
  }
}

function openObservation(observation = currentObservation): void {
  if (!observation || panelOpen) return;
  panelOpen = true;
  detachWalking();
  if (document.pointerLockElement) document.exitPointerLock();
  const index = OBSERVATIONS.findIndex((item) => item.id === observation.id);
  observationNumber.textContent = toRoman(index + 1);
  observationTitle.textContent = observation.title;
  observationText.textContent = observation.text;
  observationPanel.classList.remove("is-hidden");
  pause.classList.add("is-hidden");
  touchControls.classList.add("is-hidden");
  if (!discoveredStatues.has(observation.id)) {
    discoveredStatues.add(observation.id);
    saveMemory();
    updateMap();
  }
}

function toggleMap(): void {
  if (!started) return;
  if (!mapPanel.classList.contains("is-hidden")) {
    closePanels();
    return;
  }
  panelOpen = true;
  detachWalking();
  if (document.pointerLockElement) document.exitPointerLock();
  updateMap();
  mapPanel.classList.remove("is-hidden");
  observationPanel.classList.add("is-hidden");
  pause.classList.add("is-hidden");
  touchControls.classList.add("is-hidden");
}

function toggleSound(): void {
  const enabled = audio.toggle();
  soundState.textContent = enabled ? "SOUND ON" : "SOUND OFF";
  showToast(enabled ? "SOUND RESTORED" : "SOUND QUIETED", enabled ? "The House breathes again" : "Only silence remains");
}

function updateTide(elapsed: number): number {
  const duration = 288;
  const cycle = (elapsed % duration) / duration;
  const amount = 0.5 - Math.cos(cycle * Math.PI * 2) * 0.5;
  rising = cycle < 0.5;
  const eta = rising ? (0.5 - cycle) * duration : (1 - cycle) * duration;
  const minutes = Math.floor(eta / 60);
  const seconds = Math.floor(eta % 60);
  tideState.textContent = rising ? "RISING" : "EBBING";
  tideHeight.textContent = amount < 0.2 ? "¼" : amount < 0.46 ? "⅓" : amount < 0.76 ? "⅔" : "FULL";
  tideFill.style.width = `${8 + amount * 92}%`;
  tideEta.textContent = `${rising ? "HIGH" : "LOW"} WATER IN ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  mapTide.textContent = rising ? "RISING" : "EBBING";
  audio.setTide(amount);
  return amount;
}

function updateCompass(): void {
  if (!world) return;
  const yaw = ((world.camera.rotation.y % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  compassTrack.style.transform = `translateX(${-yaw / (Math.PI * 2) * 215}px)`;
}

function updateInspectable(now: number): void {
  if (!world || now < pickTimer || panelOpen) return;
  pickTimer = now + 110;
  const ray = world.camera.getForwardRay(5.2, Matrix.Identity(), world.camera.globalPosition);
  const pick = world.scene.pickWithRay(ray, (mesh) => Boolean((mesh.metadata as InspectableMetadata | null)?.observation));
  currentObservation = pick?.hit ? (pick.pickedMesh?.metadata as InspectableMetadata | undefined)?.observation ?? null : null;
  const active = currentObservation !== null;
  observePrompt.classList.toggle("is-hidden", !active || isTouch);
  touchObserve.classList.toggle("is-hidden", !active);
  crosshair.classList.toggle("is-active", active);
}

function applyTouchMovement(deltaSeconds: number): void {
  if (!world || !isTouch || panelOpen || Math.abs(moveInput.x) + Math.abs(moveInput.y) < 0.03) return;
  const forward = forwardHorizontal(world.camera);
  const right = world.camera.getDirection(Vector3.Right());
  right.y = 0;
  right.normalize();
  const movement = forward.scale(-moveInput.y).add(right.scale(moveInput.x));
  movement.scaleInPlace(Math.min(0.34, deltaSeconds * 6.4));
  world.camera.cameraDirection.addInPlace(movement);
}

function frame(): void {
  if (!world) return;
  const now = performance.now();
  const deltaSeconds = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  const elapsed = now / 1000;
  applyTouchMovement(deltaSeconds);

  const fell = world.camera.position.y < 0.6;
  const tideAmount = updateTide(elapsed);
  world.update(elapsed, tideAmount);
  if (fell) showToast("RETURNED BY THE TIDE", "The Hall of First Light");

  const hall = getHallAt(world.camera.position.x, world.camera.position.z);
  if (hall.id !== currentHall.id) rememberHall(hall, true);

  const moved = Vector3.Distance(world.camera.position, previousPosition);
  const planarSpeed = deltaSeconds > 0 ? moved / deltaSeconds : 0;
  if (started && !panelOpen) audio.footstep(planarSpeed);
  previousPosition.copyFrom(world.camera.position);
  world.camera.fov = Scalar.Lerp(world.camera.fov, planarSpeed > 1.2 ? 1.075 : 1.06, 0.06);

  updateCompass();
  updateInspectable(now);
  world.scene.render();
}

function setupTouchControls(): void {
  if (!isTouch || !world) return;
  let movePointer: number | null = null;
  const updateMove = (event: PointerEvent): void => {
    const rect = movePad.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    const radius = rect.width * 0.34;
    const length = Math.max(1, Math.hypot(x, y));
    const scale = Math.min(1, radius / length);
    const constrainedX = x * scale;
    const constrainedY = y * scale;
    moveInput = { x: constrainedX / radius, y: constrainedY / radius };
    moveStick.style.transform = `translate(calc(-50% + ${constrainedX}px), calc(-50% + ${constrainedY}px))`;
  };
  const releaseMove = (event: PointerEvent): void => {
    if (event.pointerId !== movePointer) return;
    movePointer = null;
    moveInput = { x: 0, y: 0 };
    moveStick.style.transform = "translate(-50%, -50%)";
  };
  movePad.addEventListener("pointerdown", (event) => {
    movePointer = event.pointerId;
    movePad.setPointerCapture(event.pointerId);
    updateMove(event);
  });
  movePad.addEventListener("pointermove", (event) => {
    if (event.pointerId === movePointer) updateMove(event);
  });
  movePad.addEventListener("pointerup", releaseMove);
  movePad.addEventListener("pointercancel", releaseMove);

  let lookPointer: number | null = null;
  let lookX = 0;
  let lookY = 0;
  lookPad.addEventListener("pointerdown", (event) => {
    lookPointer = event.pointerId;
    lookX = event.clientX;
    lookY = event.clientY;
    lookPad.setPointerCapture(event.pointerId);
  });
  lookPad.addEventListener("pointermove", (event) => {
    if (event.pointerId !== lookPointer || !world) return;
    const deltaX = event.clientX - lookX;
    const deltaY = event.clientY - lookY;
    world.camera.rotation.y += deltaX * 0.0042;
    world.camera.rotation.x = Scalar.Clamp(world.camera.rotation.x + deltaY * 0.0032, -1.3, 1.3);
    lookX = event.clientX;
    lookY = event.clientY;
  });
  const releaseLook = (event: PointerEvent): void => {
    if (event.pointerId === lookPointer) lookPointer = null;
  };
  lookPad.addEventListener("pointerup", releaseLook);
  lookPad.addEventListener("pointercancel", releaseLook);
  touchControls.classList.remove("is-hidden");
}

async function enterHouse(): Promise<void> {
  enterButton.disabled = true;
  intro.classList.add("is-hidden");
  loading.classList.remove("is-hidden");
  void audio.start();
  try {
    if (!world) await worldReady;
    if (!world) return;
    started = true;
    loading.classList.add("is-hidden");
    hud.classList.remove("is-hidden");
    rememberHall(getHallAt(world.camera.position.x, world.camera.position.z), false);
    previousPosition.copyFrom(world.camera.position);
    if (isTouch) {
      setupTouchControls();
    } else {
      attachWalking();
      requestFocus();
    }
    showToast("THE HOUSE RECEIVES YOU", currentHall.name);
  } catch (error) {
    loadingDetail.textContent = "The doors would not open. This browser may not support WebGL.";
    console.error(error);
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.repeat || !started) return;
  if (event.code === "KeyE") openObservation();
  if (event.code === "KeyM") toggleMap();
  if (event.code === "KeyN") toggleSound();
  if (event.code === "KeyR" && !panelOpen) {
    world?.reset();
    showToast("RETURNED TO THE VESTIBULE", "The Hall of First Light");
  }
}

restoreMemory();
buildMap();
rememberHall(currentHall, false);

let engine: Engine;
try {
  engine = new Engine(canvas, true, {
    preserveDrawingBuffer: false,
    stencil: true,
    powerPreference: "high-performance",
    doNotHandleContextLost: false,
  }, true);
  const maximumScale = isTouch ? 1.65 : 1.4;
  engine.setHardwareScalingLevel(Math.min(window.devicePixelRatio, maximumScale));
} catch (error) {
  loadingDetail.textContent = "The doors would not open. WebGL is unavailable.";
  throw error;
}

const worldReady = createHouseWorld(engine, canvas, (message) => {
  loadingDetail.textContent = message;
}).then((createdWorld) => {
  world = createdWorld;
  previousPosition.copyFrom(world.camera.position);
  engine.runRenderLoop(frame);
  return createdWorld;
});

enterButton.addEventListener("click", () => void enterHouse());
closeObservation.addEventListener("click", () => closePanels());
closeMap.addEventListener("click", () => closePanels());
resume.addEventListener("click", () => {
  pause.classList.add("is-hidden");
  attachWalking();
  requestFocus();
});
touchObserve.addEventListener("click", () => openObservation());
touchMap.addEventListener("click", toggleMap);
canvas.addEventListener("click", requestFocus);
window.addEventListener("keydown", onKeyDown);
window.addEventListener("resize", () => engine.resize());
document.addEventListener("pointerlockchange", () => {
  if (!started || isTouch || panelOpen) return;
  const locked = document.pointerLockElement === canvas;
  pause.classList.toggle("is-hidden", locked);
  if (!locked) detachWalking();
});
window.addEventListener("beforeunload", () => audio.dispose());
