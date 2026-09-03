import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getMeals, isoDaysAgo, todayISO } from "../api";
import { bowlLabel, catLabel, formatDate, statusLabel } from "../labels";

const WINDOW_DAYS = 14;

function groupByDate(meals) {
  const byDate = new Map();
  for (const meal of meals) {
    if (!byDate.has(meal.date)) byDate.set(meal.date, []);
    byDate.get(meal.date).push(meal);
  }
  // newest day first, meals within a day in their natural (chronological) order
  return [...byDate.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
}

function MealSummary({ meal }) {
  if (meal.status === "eaten") {
    return (
      <span className={meal.mismatch ? "history-meal history-meal--mismatch" : "history-meal"}>
        {meal.time} {catLabel(meal.cat)} · {bowlLabel(meal.bowl)}
        {meal.mismatch && " ⚠"}
      </span>
    );
  }
  return (
    <span className={`history-meal history-meal--${meal.status}`}>
      {meal.time} {statusLabel(meal.status)}
    </span>
  );
}

export default function History() {
  const [daysBack, setDaysBack] = useState(WINDOW_DAYS);
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMeals({ from: isoDaysAgo(daysBack - 1), to: todayISO() })
      .then((data) => setMeals(data.meals))
      .catch((err) => setError(err.message));
  }, [daysBack]);

  return (
    <section>
      <h1>Histórico</h1>
      {error && <p className="error">Não consegui carregar o histórico.</p>}
      {!meals && !error && <p className="loading">A carregar…</p>}
      {meals && (
        <>
          <ul className="history-list">
            {groupByDate(meals).map(([date, dayMeals]) => (
              <li key={date}>
                <Link className="history-row" to={`/day/${date}`}>
                  <span className="history-row__date">{formatDate(date)}</span>
                  <span className="history-row__meals">
                    {dayMeals.map((meal) => (
                      <MealSummary key={meal.time} meal={meal} />
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="load-more" onClick={() => setDaysBack((n) => n + WINDOW_DAYS)}>
            Ver mais
          </button>
        </>
      )}
    </section>
  );
}
