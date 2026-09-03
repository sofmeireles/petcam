// The one place that maps the app's cat identities (name, look) to the backend's raw
// classifier values ("black" / "orange/white" — see scripts/meal_report.py CATS constants).
// Order matters: this is also the display order everywhere (header icons, chips, week grid).

export const CATS = [
  {
    id: "zuko",
    apiValue: "black",
    name: "Zuko",
    hue: 15,
    furGradient: "radial-gradient(circle at 32% 28%, #3c3c3c, #050505)",
    dotColor: "#2a2a2a",
  },
  {
    id: "mochi",
    apiValue: "orange/white",
    name: "Mochi",
    hue: 25,
    furGradient: "linear-gradient(165deg, oklch(78% 0.15 55) 54%, #fdfaf1 54%)",
    dotColor: "oklch(68% 0.16 55)",
  },
];

export function catByApiValue(apiValue) {
  return CATS.find((c) => c.apiValue === apiValue) || null;
}
