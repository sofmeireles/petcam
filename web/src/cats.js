// The cats come from config/petcam.yml via GET /api/config (see config/). This shapes them
// for the UI. `apiValue` is the classifier label ("black" / "orange/white") that meals
// refer to cats by; the array order is the display order everywhere.
export function toCats(configCats) {
  return configCats.map((cat) => ({
    id: cat.classifier,
    apiValue: cat.classifier,
    name: cat.name,
    bowl: cat.bowl,
    color: cat.color,
    avatar: cat.avatar || cat.color,
  }));
}

export function catByApiValue(cats, apiValue) {
  return cats.find((c) => c.apiValue === apiValue) || null;
}
