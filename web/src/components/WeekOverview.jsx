import { CATS, catByApiValue } from "../cats";
import { groupByDate } from "../dates";
import { useT } from "../i18n";
import { weekdayInitial } from "../labels";
import { mealState } from "../mealState";

// Equal hard-edged stripes, one per cat in CATS order (the "both ate" pill and legend swatch).
const ALL_CATS_GRADIENT = `linear-gradient(90deg, ${CATS.map(
  (cat, i) => `${cat.dotColor} ${(i * 100) / CATS.length}% ${((i + 1) * 100) / CATS.length}%`,
).join(", ")})`;

function pillBackground(meal) {
  const state = mealState(meal);
  if (state === "pending") return "var(--pill-pending)";
  if (state === "unknown") return "var(--pill-unknown)";
  if (state === "missed") return "var(--pill-missed)";
  if (state === "both") return ALL_CATS_GRADIENT;
  const diner = (meal.diners || [])[0];
  return (catByApiValue(diner?.cat) || CATS[0]).dotColor;
}

// `meals` = the flat summary list from GET /api/meals for the last 7 days (2 entries/day).
// `today` (YYYY-MM-DD) is passed in so it rolls over with the parent's refresh.
export default function WeekOverview({ meals, today }) {
  const { t, locale } = useT();
  const days = groupByDate(meals);

  return (
    <div className="week-overview">
      <div className="week-overview__label">{t("week.title")}</div>
      <div className="week-grid">
        {days.map(([date, dayMeals]) => (
          <div className={`week-grid__day${date === today ? " week-grid__day--today" : ""}`} key={date}>
            {dayMeals.map((meal) => (
              <div
                className="week-grid__pill"
                key={meal.time}
                style={{ background: pillBackground(meal) }}
              />
            ))}
            <span className="week-grid__weekday">{weekdayInitial(date, locale)}</span>
          </div>
        ))}
      </div>
      <div className="legend">
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: ALL_CATS_GRADIENT }} />
          {t("week.legend.both")}
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: CATS[0].dotColor }} />
          {t("week.legend.one")}
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: "var(--pill-missed)" }} />
          {t("week.legend.missed")}
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: "var(--pill-unknown)" }} />
          {t("week.legend.unknown")}
        </span>
      </div>
    </div>
  );
}
