import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import CatAvatar from "../components/CatAvatar";
import GearButton from "../components/GearButton";
import MealCard from "../components/MealCard";
import { CATS } from "../cats";
import { getMeals, isoDaysAgo, todayISO } from "../api";
import { formatDate } from "../labels";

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

export default function History() {
  const [daysBack, setDaysBack] = useState(WINDOW_DAYS);
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);
  const dayRefs = useRef(new Map());
  const pendingScrollTo = useRef(null);
  const today = todayISO();

  useEffect(() => {
    getMeals({ from: isoDaysAgo(daysBack - 1), to: today })
      .then((data) => setMeals(data.meals))
      .catch((err) => setError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daysBack]);

  const days = useMemo(() => (meals ? groupByDate(meals) : []), [meals]);

  useEffect(() => {
    const target = pendingScrollTo.current;
    if (!target) return;
    const el = dayRefs.current.get(target);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      pendingScrollTo.current = null;
    }
  }, [days]);

  function handleDatePick(e) {
    const val = e.target.value;
    if (!val) return;
    const offset = Math.round((new Date(today) - new Date(val)) / 86_400_000);
    if (offset > daysBack - 1) {
      pendingScrollTo.current = val;
      setDaysBack(offset + 1);
    } else {
      const el = dayRefs.current.get(val);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <section className="screen">
      <header className="screen__header">
        <h1 className="screen__title screen__title--small">HISTÓRICO</h1>
        <div className="screen__cats">
          {CATS.map((cat) => (
            <CatAvatar key={cat.id} cat={cat} size={34} />
          ))}
          <GearButton />
        </div>
      </header>

      <div className="jump-row">
        <input type="date" className="date-picker" max={today} onChange={handleDatePick} />
        <Link className="hoje-chip" to="/">
          HOJE
        </Link>
      </div>

      {error && <p className="error">Não consegui carregar o histórico.</p>}
      {!meals && !error && <p className="loading">A carregar…</p>}
      {meals && (
        <>
          <div className="history-days">
            {days.map(([date, dayMeals]) => (
              <div className="history-day" key={date} ref={(el) => dayRefs.current.set(date, el)}>
                <div className="history-day__label">{formatDate(date)}</div>
                <div className="history-day__meals">
                  {dayMeals.map((meal) => (
                    <MealCard key={meal.time} meal={meal} compact />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="load-more" onClick={() => setDaysBack((n) => n + WINDOW_DAYS)}>
            Ver mais
          </button>
        </>
      )}
    </section>
  );
}
