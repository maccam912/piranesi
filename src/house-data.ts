export const GRID_SIZE = 5;
export const CELL_SIZE = 36;
export const PLATFORM_SIZE = 29;
export const FLOOR_HEIGHT = 1.6;

export type Hall = {
  id: string;
  x: number;
  z: number;
  name: string;
  region: string;
  note: string;
  ceiling: "vault" | "open" | "broken";
};

const names = [
  ["The Hall of Salt Flowers", "The Western Colonnade", "The Court of the Silent Moon", "The Gallery of Kites", "The Hall of Broken Oars"],
  ["The Rain Chamber", "The Vestibule of Shells", "The Hall of Folded Wings", "The Court of Long Shadows", "The Lantern Gallery"],
  ["The Hall of Green Light", "The Chamber of Nine Arches", "The Hall of First Light", "The Gallery of Small Mercies", "The Eastern Stair"],
  ["The Court of the Albatross", "The Drowned Vestibule", "The Hall of Returning Tides", "The Chamber of Constellations", "The Hall of Warm Stone"],
  ["The Hall of Low Stars", "The Southern Choir", "The Court of Quiet Water", "The Gallery of the Navigator", "The Last Western Room"],
] as const;

const notes = [
  "Salt has flowered white along the joints of the paving.",
  "The western wind passes from arch to arch like a measured breath.",
  "A perfect circle of sky is held between the cornices.",
  "Stone birds lean toward a wind they can no longer feel.",
  "The oars are stone, yet their blades are wet.",
  "Rain falls through a ceiling that appears unbroken.",
  "Shells have been arranged in spirals by an unknown hand.",
  "Every wing is closed, as if the statues are sleeping.",
  "At dusk, the pillars cast shadows toward the sea.",
  "Three lamps remain lit although no flame is visible.",
  "The sea paints moving green ladders on the walls.",
  "Each arch frames another, smaller darkness.",
  "The sea can be heard beneath the paving stones.",
  "A kindness has been left here: dry cloth, clean water, a single pear.",
  "The stair rises beyond sight and returns as an echo.",
  "The bird's stone gaze follows the tide.",
  "Only the highest plinth remains above water at high tide.",
  "The water always returns, but never by the same path.",
  "The ceiling remembers stars not seen in the sky.",
  "The marble keeps the warmth of a vanished afternoon.",
  "Stars are visible here even before nightfall.",
  "The acoustics turn one footstep into a distant procession.",
  "The water is so still that the House seems to continue beneath it.",
  "A stone finger points to a country beyond the walls.",
  "Beyond this room, the House appears to begin again.",
];

const regions = ["NORTHERN ROOMS", "UPPER WESTERN HALLS", "CENTRAL HOUSE", "LOWER EASTERN HALLS", "SOUTHERN ROOMS"];

export const HALLS: Hall[] = names.flatMap((row, rowIndex) =>
  row.map((name, columnIndex) => {
    const index = rowIndex * GRID_SIZE + columnIndex;
    return {
      id: `${columnIndex - 2}:${rowIndex - 2}`,
      x: columnIndex - 2,
      z: rowIndex - 2,
      name,
      region: regions[rowIndex],
      note: notes[index],
      ceiling: (index % 5 === 2 ? "open" : index % 4 === 0 ? "broken" : "vault") as Hall["ceiling"],
    };
  }),
);

export type Observation = {
  id: string;
  hallId: string;
  title: string;
  text: string;
  kind: "bird" | "bowl" | "king" | "navigator" | "child" | "moon" | "tide";
  offsetX: number;
  offsetZ: number;
  rotation: number;
};

export const OBSERVATIONS: Observation[] = [
  {
    id: "bird-bearer",
    hallId: "0:0",
    title: "The Bearer of Birds",
    text: "Time has smoothed the face, but not the tenderness of the hands.",
    kind: "bird",
    offsetX: -7,
    offsetZ: -6,
    rotation: Math.PI * 0.22,
  },
  {
    id: "woman-bowl",
    hallId: "-1:-1",
    title: "The Woman with the Bowl",
    text: "The bowl is always full. Its water reflects a bright room that is not here.",
    kind: "bowl",
    offsetX: 6,
    offsetZ: 3,
    rotation: -Math.PI * 0.7,
  },
  {
    id: "drowned-king",
    hallId: "-1:1",
    title: "The Drowned King",
    text: "Small shells cling to the crown. At high tide, the sea covers his eyes.",
    kind: "king",
    offsetX: -4,
    offsetZ: 5,
    rotation: Math.PI * 0.12,
  },
  {
    id: "navigator",
    hallId: "1:2",
    title: "The Navigator",
    text: "One stone finger indicates a horizon hidden by a hundred walls.",
    kind: "navigator",
    offsetX: 1,
    offsetZ: -5,
    rotation: Math.PI * 0.82,
  },
  {
    id: "listening-child",
    hallId: "1:0",
    title: "The Listening Child",
    text: "The child bends close to the floor, listening for the tide beneath the stone.",
    kind: "child",
    offsetX: 5,
    offsetZ: 5,
    rotation: -Math.PI * 0.25,
  },
  {
    id: "moon-sisters",
    hallId: "0:-2",
    title: "The Sisters of the Moon",
    text: "Their joined hands hold a circle of darkness where the stars shine more clearly.",
    kind: "moon",
    offsetX: 0,
    offsetZ: 1,
    rotation: Math.PI,
  },
  {
    id: "tide-watcher",
    hallId: "0:1",
    title: "The Tide Watcher",
    text: "The figure has counted every returning wave. Its open palm is green with salt.",
    kind: "tide",
    offsetX: -5,
    offsetZ: -3,
    rotation: Math.PI * 0.4,
  },
];

export function getHallAt(worldX: number, worldZ: number): Hall {
  const x = Math.max(-2, Math.min(2, Math.round(worldX / CELL_SIZE)));
  const z = Math.max(-2, Math.min(2, Math.round(worldZ / CELL_SIZE)));
  return HALLS.find((hall) => hall.x === x && hall.z === z) ?? HALLS[12];
}

export function getHall(id: string): Hall {
  return HALLS.find((hall) => hall.id === id) ?? HALLS[12];
}

export function toRoman(value: number): string {
  const numerals: Array<[number, string]> = [
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let remaining = Math.max(1, Math.floor(value));
  let result = "";
  for (const [number, numeral] of numerals) {
    while (remaining >= number) {
      result += numeral;
      remaining -= number;
    }
  }
  return result;
}
