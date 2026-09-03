// Display labels for the raw values coming from the API (which mirror
// scripts/meal_report.py's vocabulary — see EXPECTED_CAT / LEFT_BOWL / RIGHT_BOWL there).

const BOWLS = {
  left_bowl: "prato esquerdo",
  right_bowl: "prato direito",
};

export function plateLabel(bowl) {
  return bowl ? BOWLS[bowl] || bowl : "prato não identificado";
}

const WEEKDAYS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"];
const MONTHS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

// "QUI · 3 SET" — header/day-block label style from the design.
export function fmtDateLabel(d) {
  return `${WEEKDAYS[d.getDay()]} · ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return fmtDateLabel(new Date(y, m - 1, d));
}
