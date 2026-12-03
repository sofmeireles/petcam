// Display labels for the raw values coming from the API (which mirror
// scripts/meal_report.py's vocabulary — see EXPECTED_CAT / LEFT_BOWL / RIGHT_BOWL there).

import { parseISODate } from "./dates";
import { lookup } from "./i18n/translate";

export const BOWLS = ["left_bowl", "right_bowl"];

export function plateLabel(bowl, t) {
  if (!bowl) return t("bowl.unknown");
  return BOWLS.includes(bowl) ? t(`bowl.${bowl}`) : bowl;
}

// Per-cat line under the name on meal cards and the meal detail.
export function catSubtitle(cat, t) {
  if (!cat.ate) return t("cat.notYet");
  if (!cat.bowl) return t("bowl.unknown");
  if (cat.mismatch) return t("cat.swapped", { bowl: plateLabel(cat.bowl, t) });
  return t("cat.usual", { bowl: plateLabel(cat.bowl, t) });
}

// "THU · 3 SEP" — header/day-block label style from the design.
function fmtDateLabel(d, locale) {
  const weekdays = lookup(locale, "date.weekdays");
  const months = lookup(locale, "date.months");
  return `${weekdays[d.getDay()]} · ${d.getDate()} ${months[d.getMonth()]}`;
}

export function formatDate(dateStr, locale) {
  return fmtDateLabel(parseISODate(dateStr), locale);
}

export function weekdayInitial(dateStr, locale) {
  return lookup(locale, "date.weekdayInitials")[parseISODate(dateStr).getDay()];
}
