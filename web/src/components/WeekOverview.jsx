import { catByApiValue } from "../cats";
import { useConfig } from "../config";
import { groupByDate } from "../dates";
import { useT } from "../i18n";
import { weekdayInitial } from "../labels";
import { mealState } from "../mealState";

// Equal hard-edged stripes, one per cat (the "both ate" pill and legend swatch).
function allCatsGradient(cats) {
  const stops = cats.map((cat, i) => `${cat.color} ${(i * 100) / cats.length}% ${((i + 1) * 100) / cats.length}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

function pillBackground(meal, cats) {
  const state = mealState(meal);
  if (state === "pending") return "var(--pill-pending)";
  if (state === "unknown") return "var(--pill-unknown)";
  if (state === "missed") return "var(--pill-missed)";
  if (state === "both") return allCatsGradient(cats);
  const diner = (meal.diners || [])[0];
  return (catByApiValue(cats, diner?.cat) || cats[0]).color;
}

// `meals` = the flat summary list from GET /api/meals for the last 7 days (2 entries/day).
// `today` (YYYY-MM-DD) is passed in so it rolls over with the parent's refresh.
export default function WeekOverview({ meals, today }) {
  const { t, locale } = useT();
  const { cats } = useConfig();
  const days = groupByDate(meals);

  return (
    <div className="week-overview">
      <div className="week-overview__label">{t("week.title")}</div>
      <div className="week-grid">
        {days.map(([date, dayMeals]) => (
          <div className={`week-grid__day${date === today ? " week-grid__day--today" : ""}`} key={date}>
            <div className="week-grid__pills">
              {dayMeals.map((meal) => (
                <div
                  className="week-grid__pill"
                  key={meal.time}
                  style={{ background: pillBackground(meal, cats) }}
                />
              ))}
            </div>
            <span className="week-grid__weekday">{weekdayInitial(date, locale)}</span>
          </div>
        ))}
      </div>
      <div className="legend">
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: allCatsGradient(cats) }} />
          {t("week.legend.both")}
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: cats[0].color }} />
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
