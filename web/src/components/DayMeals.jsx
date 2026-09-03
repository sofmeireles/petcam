import { useEffect, useState } from "react";
import { getMealsForDate } from "../api";
import MealCard from "./MealCard";

export default function DayMeals({ date }) {
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setMeals(null);
    setError(null);
    getMealsForDate(date)
      .then((data) => setMeals(data.meals))
      .catch((err) => setError(err.message));
  }, [date]);

  if (error) return <p className="error">Não consegui carregar as refeições de {date}.</p>;
  if (!meals) return <p className="loading">A carregar…</p>;

  return (
    <div className="day-meals">
      {meals.map((meal) => (
        <MealCard key={meal.time} meal={meal} />
      ))}
    </div>
  );
}
