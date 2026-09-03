// Display labels for the raw values coming from the API (which mirror
// scripts/meal_report.py's vocabulary — see EXPECTED_CAT / LEFT_BOWL / RIGHT_BOWL there).

const CATS = {
  "orange/white": "laranja/branco",
  black: "preto",
};

const BOWLS = {
  left_bowl: "prato esquerdo",
  right_bowl: "prato direito",
};

export function catLabel(cat) {
  return cat ? CATS[cat] || cat : "gato não identificado";
}

export function bowlLabel(bowl) {
  return bowl ? BOWLS[bowl] || bowl : "prato não identificado";
}

const STATUSES = {
  eaten: "comeu",
  pending: "a caminho",
  missed: "não comeu",
};

export function statusLabel(status) {
  return STATUSES[status] || status;
}

export function formatDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-PT", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
