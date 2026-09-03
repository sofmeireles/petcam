import EventClip from "./EventClip";
import { bowlLabel, catLabel, statusLabel } from "../labels";

export default function MealCard({ meal }) {
  return (
    <div className={`meal-card meal-card--${meal.status}`}>
      <div className="meal-card__header">
        <span className="meal-card__time">{meal.time}</span>
        <span className="meal-card__status">{statusLabel(meal.status)}</span>
      </div>

      {meal.status === "pending" && (
        <p className="meal-card__body">Ainda não chegou a hora desta refeição.</p>
      )}
      {meal.status === "missed" && <p className="meal-card__body">Ninguém comeu.</p>}
      {meal.status === "eaten" && (
        <p className="meal-card__body">
          {catLabel(meal.cat)} comeu do {bowlLabel(meal.bowl)}.
          {meal.mismatch && (
            <span className="meal-card__mismatch"> ⚠ contraria o padrão treinado</span>
          )}
        </p>
      )}

      {meal.events?.length > 0 && (
        <div className="meal-card__events">
          {meal.events.map((event) => (
            <EventClip key={event.event_id} event={event} mediaExpired={meal.media_expired} />
          ))}
        </div>
      )}
    </div>
  );
}
