import { useEffect, useState } from "react";
import CatAvatar from "../components/CatAvatar";
import GearButton from "../components/GearButton";
import MealCard from "../components/MealCard";
import WeekOverview from "../components/WeekOverview";
import { CATS } from "../cats";
import { getMeals, isoDaysAgo, todayISO } from "../api";
import { fmtDateLabel } from "../labels";

export default function Today() {
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);
  const today = todayISO();

  useEffect(() => {
    getMeals({ from: isoDaysAgo(6), to: today })
      .then((data) => setMeals(data.meals))
      .catch((err) => setError(err.message));
    // today is stable for the component's lifetime (a new day means a remount via routing)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todayMeals = meals ? meals.filter((m) => m.date === today) : null;

  return (
    <section className="screen">
      <header className="screen__header">
        <h1 className="screen__title">HOJE</h1>
        <div className="screen__cats">
          {CATS.map((cat) => (
            <CatAvatar key={cat.id} cat={cat} size={34} />
          ))}
          <GearButton />
        </div>
      </header>
      <div className="screen__date">{fmtDateLabel(new Date())}</div>

      {error && <p className="error">Não consegui carregar as refeições de hoje.</p>}
      {!meals && !error && <p className="loading">A carregar…</p>}
      {todayMeals && (
        <div className="today-meals">
          {todayMeals.map((meal) => (
            <MealCard key={meal.time} meal={meal} />
          ))}
        </div>
      )}
      {meals && <WeekOverview meals={meals} />}
    </section>
  );
}
