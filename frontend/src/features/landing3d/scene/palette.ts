import type { Theme } from "@/lib/theme";

/** Named colours for the model; `sky` matches the page behind the canvas. */
export const PALETTES = {
  light: {
    sky: "#e9e4e3", ground: "#d8cfc9", pave: "#c4b8b2", road: "#4a4244", line: "#f5efe9", kerb: "#b9ada7",
    wall: "#f3ece6", wall2: "#e3d3c6", wall3: "#cdbdb4", roof: "#a8412f", roof2: "#7d3a30", glass: "#7f98a6", glass2: "#a9bcc4",
    wall4: "#cdd8c2", wall5: "#efcfae", wall6: "#c6d5dd", trim: "#fffaf4", roof3: "#5f5a60", roof4: "#c96a3f", wood: "#7b4b31", lawn: "#a5b787", teal: "#3f8285", tank: "#e58336", concrete: "#b9b6b2", brick: "#b5533a",
    leaf: "#6f8a5c", leaf2: "#8aa06a", trunk: "#6e5546", metal: "#3a3033", dark: "#2b2325",
    gold: "#d9a53a", red: "#b3141f", white: "#ffffff", pink: "#e59a9f", silver: "#c9ccd0",
  },
  dark: {
    sky: "#161011", ground: "#4a393b", pave: "#5c494b", road: "#2f2628", line: "#b8a8aa", kerb: "#76605f",
    wall: "#8a7274", wall2: "#755e60", wall3: "#624d4f", roof: "#7c2a22", roof2: "#5b2320", glass: "#ffc46b", glass2: "#57474c",
    wall4: "#6f7a6a", wall5: "#917059", wall6: "#66747d", trim: "#a89496", roof3: "#454047", roof4: "#8a452b", wood: "#4f3325", lawn: "#465240", teal: "#2f5f63", tank: "#a65c2a", concrete: "#6d676a", brick: "#7a3528",
    leaf: "#3f5140", leaf2: "#4d5f45", trunk: "#4a3730", metal: "#8b7b7d", dark: "#120c0d",
    gold: "#d9a53a", red: "#c8323c", white: "#e8dcdc", pink: "#c97d84", silver: "#a9a6aa",
  },
} satisfies Record<Theme, Record<string, string>>;

/** The two ways past a camera; always shown with the word IN or OUT as well. */
export const FLOW_COLORS = { in: "#54d68c", out: "#ff8f5a" };

export type ColorName = keyof (typeof PALETTES)["light"];
export type Palette = Record<ColorName, string>;
