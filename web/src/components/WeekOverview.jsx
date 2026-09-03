import { CATS } from "../cats";
import { mealState } from "../mealState";
import { todayISO } from "../api";

const WEEKDAY_INITIAL = ["D", "S", "T", "Q", "Q", "S", "S"];

const [ZUKO, MOCHI] = CATS;

function pillBackground(meal) {
  const state = mealState(meal);
  if (state === "pending") return "var(--pill-pending)";
  if (state === "unknown") return "var(--pill-unknown)";
  if (state === "missed") return "var(--pill-missed)";
  if (state === "both") return `linear-gradient(90deg, ${ZUKO.dotColor} 0 50%, ${MOCHI.dotColor} 50% 100%)`;
  const diner = (meal.diners || [])[0];
  return diner?.cat === MOCHI.apiValue ? MOCHI.dotColor : ZUKO.dotColor;
}

// `meals` = the flat summary list from GET /api/meals for the last 7 days (2 entries/day).
export default function WeekOverview({ meals }) {
  const today = todayISO();
  const byDate = new Map();
  for (const meal of meals) {
    if (!byDate.has(meal.date)) byDate.set(meal.date, []);
    byDate.get(meal.date).push(meal);
  }
  const days = [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1));

  return (
    <div className="week-overview">
      <div className="week-overview__label">ESTA SEMANA</div>
      <div className="week-grid">
        {days.map(([date, dayMeals]) => {
          const [y, m, d] = date.split("-").map(Number);
          const weekday = new Date(y, m - 1, d).getDay();
          const isToday = date === today;
          const sorted = [...dayMeals].sort((a, b) => (a.time < b.time ? -1 : 1));
          return (
            <div className={`week-grid__day${isToday ? " week-grid__day--today" : ""}`} key={date}>
              {sorted.map((meal) => (
                <div
                  className="week-grid__pill"
                  key={meal.time}
                  style={{ background: pillBackground(meal) }}
                />
              ))}
              <span className="week-grid__weekday">{WEEKDAY_INITIAL[weekday]}</span>
            </div>
          );
        })}
      </div>
      <div className="legend">
        <span className="legend__item">
          <span
            className="legend__swatch"
            style={{ background: `linear-gradient(90deg, ${ZUKO.dotColor} 0 50%, ${MOCHI.dotColor} 50% 100%)` }}
          />
          ambos comeram
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: ZUKO.dotColor }} />
          só um
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: "var(--pill-missed)" }} />
          falhou
        </span>
        <span className="legend__item">
          <span className="legend__swatch" style={{ background: "var(--pill-unknown)" }} />
          sem dados
        </span>
      </div>
    </div>
  );
}
