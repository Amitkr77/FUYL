/** Colours from the Wellness Report design v1 (phone and PDF), shared by the web report, the PDF and the share card. */
import type { Evidence } from "./rules";
import type { Band } from "./score";

export const T = {
  bg: "#f5f3ee",
  card: "#ffffff",
  forest: "#1f3a2e",
  ink: "#24332b",
  muted: "#5f6b64",
  faint: "#8a948e",
  line: "#e6e3dc",
  track: "#e9e6df",
  rust: "#a9472a",
  rustSoft: "#f6e3d9",
  sage: "#e4ebe3",
  sageDeep: "#2f6b45",
  peach: "#f0b48d",
  cream: "#faf1dc",
  creamInk: "#6b4b12",
};

export const BAND_COLOUR: Record<Band, { fg: string; bg: string; bar: string }> = {
  Strong: { fg: "#2f6b45", bg: "#e2efe4", bar: "#4d8b5e" },
  Good: { fg: "#2c5a8c", bg: "#e3ecf6", bar: "#3f72a8" },
  "Needs attention": { fg: "#7a5410", bg: "#fbefd6", bar: "#cc8a1e" },
  Priority: { fg: "#a3402a", bg: "#f8e0da", bar: "#c4553a" },
};

export const EVIDENCE_COLOUR: Record<Evidence, { fg: string; bg: string }> = {
  Strong: { fg: "#2f6b45", bg: "#e2efe4" },
  Moderate: { fg: "#2c5a8c", bg: "#e3ecf6" },
  Limited: { fg: "#6b5a44", bg: "#efe8de" },
};

export const BMI_SCALE = [
  { band: "Underweight", label: "Under", from: 14, to: 18.5, colour: "#a9bcd3" },
  { band: "Healthy", label: "Healthy", from: 18.5, to: 23, colour: "#5f9a6e" },
  { band: "Overweight", label: "Over", from: 23, to: 25, colour: "#d9a441" },
  { band: "Obese", label: "Obese", from: 25, to: 35, colour: "#c96a4c" },
] as const;

/** Marker position on the BMI scale, 0–1. */
export const bmiPosition = (v: number) => Math.min(1, Math.max(0, (v - 14) / (35 - 14)));
