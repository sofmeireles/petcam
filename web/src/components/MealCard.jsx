import { Link } from "react-router-dom";
import CatAvatar from "./CatAvatar";
import { plateLabel } from "../labels";
import { badgeText, catRows, mealState } from "../mealState";
import useMinuteTick from "../useMinuteTick";

function catSubtitle(cat) {
  if (!cat.ate) return "ainda não comeu";
  if (cat.mismatch) return `trocou! comeu no ${plateLabel(cat.bowl)}`;
  return `${plateLabel(cat.bowl)} · o dele`;
}

export default function MealCard({ meal, compact = false }) {
  useMinuteTick(); // keeps the overdue duration / checking-grace live
  const state = mealState(meal);
  const badge = badgeText(meal);
  const cats = catRows(meal);
  const showCats = !compact && (state === "both" || state === "one");
  const dashed = state === "pending" || state === "unknown";

  const className = [
    "meal-card",
    compact ? "meal-card--compact" : "meal-card--full",
    `meal-card--${state}`,
  ].join(" ");

  return (
    <Link className={className} to={`/meal/${meal.date}/${meal.time}`}>
      {compact ? (
        <div className="meal-card__compact-row">
          <span className="meal-card__compact-time">{meal.time}</span>
          <div className="meal-card__compact-cats">
            {dashed && <span className="meal-card__compact-dash">—</span>}
            {cats.map((cat) =>
              cat.ate ? (
                <CatAvatar key={cat.id} cat={cat} size={18} />
              ) : !dashed ? (
                <span key={cat.id} className="meal-card__miss" style={{ borderColor: cat.dotColor, color: cat.dotColor }}>
                  !
                </span>
              ) : null,
            )}
          </div>
        </div>
      ) : (
        <div className="meal-card__full">
          <div className="meal-card__header">
            <span className="meal-card__time">{meal.time}</span>
            {badge && (
              <span className={state === "unknown" ? "meal-card__badge meal-card__badge--unknown" : "meal-card__badge"}>
                {badge}
              </span>
            )}
          </div>
          {state === "missed" && <div className="meal-card__missed-title">NINGUÉM APARECEU!</div>}
          {state === "pending" && <div className="meal-card__pending-text">A hora ainda não chegou.</div>}
          {state === "unknown" && <div className="meal-card__pending-text">Ainda sem dados desta refeição.</div>}
          {showCats && (
            <div className="meal-card__cats">
              {cats.map((cat) =>
                cat.ate ? (
                  <div className="cat-chip" key={cat.id}>
                    <CatAvatar cat={cat} size={32} />
                    <div className="cat-chip__text">
                      <span className="cat-chip__name">{cat.name}</span>
                      <span className={cat.mismatch ? "cat-chip__subtitle cat-chip__subtitle--mismatch" : "cat-chip__subtitle"}>
                        {catSubtitle(cat)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="cat-absent" key={cat.id}>
                    <span className="cat-absent__name">{cat.name}</span>
                    <span className="cat-absent__text">ainda não comeu</span>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      )}
    </Link>
  );
}
