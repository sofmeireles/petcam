import { Link, useParams } from "react-router-dom";
import DayMeals from "../components/DayMeals";
import { formatDate } from "../labels";

export default function Day() {
  const { date } = useParams();
  return (
    <section>
      <Link className="back-link" to="/history">
        ← Histórico
      </Link>
      <h1>{formatDate(date)}</h1>
      <DayMeals date={date} />
    </section>
  );
}
