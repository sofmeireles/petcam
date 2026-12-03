import { Link } from "react-router-dom";
import CatAvatar from "./CatAvatar";
import { useConfig } from "../config";
import { useT } from "../i18n";
import { catSubtitle } from "../labels";
import { badgeText, catRows, mealState } from "../mealState";
import useMinuteTick from "../useMinuteTick";

function CompactBody({ meal, state }) {
  const { cats } = useConfig();
  const dashed = state === "pending" || state === "unknown";
  return (
    <div className="meal-card__compact-row">
      <span className="meal-card__compact-time">{meal.time}</span>
      <div className="meal-card__compact-cats">
        {dashed && <span className="meal-card__compact-dash">—</span>}
        {catRows(meal, cats).map((cat) =>
          cat.ate ? (
            <CatAvatar key={cat.id} cat={cat} size={18} />
          ) : !dashed ? (
            <span key={cat.id} className="meal-card__miss" style={{ borderColor: cat.color, color: cat.color }}>
              !
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

// Only the full card shows the time-dependent badge, so only it ticks.
function FullBody({ meal, state }) {
  useMinuteTick(); // keeps the overdue duration / checking-grace live
  const { t } = useT();
  const { cats } = useConfig();
  const badge = badgeText(meal, cats, t);
  const showCats = state === "both" || state === "one";

  return (
    <div className="meal-card__full">
      <div className="meal-card__header">
        <span className="meal-card__time">{meal.time}</span>
        {badge && (
          <span className={state === "unknown" ? "meal-card__badge meal-card__badge--unknown" : "meal-card__badge"}>
            {badge}
          </span>
        )}
      </div>
      {state === "missed" && <div className="meal-card__missed-title">{t("meal.missedTitle")}</div>}
      {state === "pending" && <div className="meal-card__pending-text">{t("meal.pending")}</div>}
      {state === "unknown" && <div className="meal-card__pending-text">{t("meal.noData")}</div>}
      {showCats && (
        <div className="meal-card__cats">
          {catRows(meal, cats).map((cat) =>
            cat.ate ? (
              <div className="cat-chip" key={cat.id}>
                <CatAvatar cat={cat} size={32} />
                <div className="cat-chip__text">
                  <span className="cat-chip__name">{cat.name}</span>
                  <span className={cat.mismatch ? "cat-chip__subtitle cat-chip__subtitle--mismatch" : "cat-chip__subtitle"}>
                    {catSubtitle(cat, t)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="cat-absent" key={cat.id}>
                <span className="cat-absent__name">{cat.name}</span>
                <span className="cat-absent__text">{t("cat.notYet")}</span>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export default function MealCard({ meal, compact = false }) {
  const state = mealState(meal);
  const className = [
    "meal-card",
    compact ? "meal-card--compact" : "meal-card--full",
    `meal-card--${state}`,
  ].join(" ");

  return (
    <Link className={className} to={`/meal/${meal.date}/${meal.time}`}>
      {compact ? <CompactBody meal={meal} state={state} /> : <FullBody meal={meal} state={state} />}
    </Link>
  );
}
