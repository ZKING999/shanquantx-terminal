/** Mirrors the CSS variables in styles/app.css (the chart canvas cannot read CSS variables). */
export const THEME = {
  bg: "#101828",
  grid: "#192438",
  border: "#25324D",
  text: "#9AAAC6",
  crosshair: "#5C6F94",
  label: "#25324D",
  up: "#2FBF8F",
  down: "#EA5A6F",
  upSoft: "rgba(47,191,143,0.32)",
  downSoft: "rgba(234,90,111,0.32)",
  accent: "#D9A441",
  font: "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif",
} as const;
