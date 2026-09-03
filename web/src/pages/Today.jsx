import DayMeals from "../components/DayMeals";
import { todayISO } from "../api";

export default function Today() {
  const date = todayISO();
  return (
    <section>
      <h1>Hoje</h1>
      <DayMeals date={date} />
    </section>
  );
}
