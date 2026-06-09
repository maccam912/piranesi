/**
 * Browser smoke test: load the built app in headless Chrome, enter the House,
 * fly to each themed level, and screenshot. Fails on any page error.
 * Usage: node scripts/smoke.mjs [url]
 */
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://localhost:4517/#seed=42";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

mkdirSync("shots", { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--use-angle=metal", "--window-size=1280,720", "--hide-scrollbars"],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();

const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));
await page.screenshot({ path: "shots/0-title.png" });

// Enter the House (click the title overlay).
await page.click("#title");
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: "shots/1-spawn.png" });

// Tour: stand near the corner of the largest room on each level, eye-height,
// looking across the room (plus one shot looking up a staircase).
const names = ["2-drowned", "3-statues", "4-aviary", "5-clouds"];
for (let li = 0; li < 4; li++) {
  await page.evaluate((levelIndex) => {
    const dbg = window.__piranesi;
    if (!dbg) return;
    const { plan } = dbg;
    const lvl = plan.levels[levelIndex];
    const room = [...lvl.rooms].sort((a, b) => b.w * b.d - a.w * a.d)[0];
    const cell = plan.cell;
    const px = (room.x + 0.6) * cell, pz = (room.z + 0.6) * cell;
    const tx = (room.x + room.w - 0.5) * cell, tz = (room.z + room.d - 0.5) * cell;
    dbg.player.flying = true;
    dbg.walker.x = px; dbg.walker.z = pz;
    dbg.walker.y = lvl.floorY + 1.8;
    dbg.camera.position.set(px, lvl.floorY + 3.5, pz);
    dbg.camera.setTarget(new dbg.Vector3(tx, lvl.floorY + lvl.height * 0.35, tz));
  }, li);
  await new Promise((r) => setTimeout(r, 1600));
  await page.screenshot({ path: `shots/${names[li]}.png` });
}

// A staircase, seen from its foot.
await page.evaluate(() => {
  const dbg = window.__piranesi;
  if (!dbg) return;
  const { plan } = dbg;
  const s = plan.stairs.find((st) => st.level === 1) ?? plan.stairs[0];
  const lvl = plan.levels[s.level];
  const cell = plan.cell;
  const px = (s.foot.x + 0.5) * cell, pz = (s.foot.z + 0.5) * cell;
  dbg.walker.x = px; dbg.walker.z = pz; dbg.walker.y = lvl.floorY + 1.8;
  dbg.camera.position.set(px, lvl.floorY + 2.2, pz);
  const lx = (s.landing.x + 0.5) * cell, lz = (s.landing.z + 0.5) * cell;
  dbg.camera.setTarget(new dbg.Vector3(lx, plan.levels[s.level + 1].floorY + 2, lz));
});
await new Promise((r) => setTimeout(r, 1600));
await page.screenshot({ path: "shots/6-stair.png" });

const fps = await page.evaluate(() =>
  window.__piranesi ? window.__piranesi.engine.getFps().toFixed(0) : "n/a"
);

await browser.close();

if (errors.length) {
  console.error("ERRORS:\n" + errors.join("\n"));
  process.exit(1);
}
console.log(`smoke OK — fps=${fps}, screenshots in shots/`);
