import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import CatAvatar from "../components/CatAvatar";
import Lightbox from "../components/Lightbox";
import Snapshot from "../components/Snapshot";
import { getMealsForDate } from "../api";
import { plateLabel, formatDate } from "../labels";
import { badgeText, catRows } from "../mealState";
import useMinuteTick from "../useMinuteTick";

// Triggers a browser download for each URL — staggered slightly so multiple simultaneous
// clicks on the same anchor-less <a download> don't get silently coalesced by the browser.
function downloadAll(urls) {
  urls.forEach((url, i) => {
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = url;
      a.download = "";
      a.click();
    }, i * 200);
  });
}

function catSubtitle(cat) {
  if (!cat.ate) return "ainda não comeu";
  if (cat.mismatch) return `trocou! comeu no ${plateLabel(cat.bowl)}`;
  return `${plateLabel(cat.bowl)} · o dele`;
}

export default function MealDetail() {
  const { date, time } = useParams();
  const navigate = useNavigate();
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);
  const [lightbox, setLightbox] = useState(null); // { event, catName }
  useMinuteTick();

  useEffect(() => {
    setMeals(null);
    setError(null);
    getMealsForDate(date)
      .then((data) => setMeals(data.meals))
      .catch((err) => setError(err.message));
  }, [date]);

  if (error) return <p className="error">Não consegui carregar esta refeição.</p>;
  if (!meals) return <p className="loading">A carregar…</p>;

  const meal = meals.find((m) => m.time === time);
  if (!meal) return <p className="error">Refeição não encontrada.</p>;

  const badge = badgeText(meal);
  const cats = catRows(meal);
  const unidentifiedEvents = (meal.events || []).filter((e) => !e.estimated_cat);

  function openLightbox(event, catName) {
    setLightbox({ event, catName });
  }

  return (
    <section className="screen detail">
      <div className="detail__header">
        <button type="button" className="back-btn" onClick={() => navigate(-1)} aria-label="Voltar">
          ←
        </button>
        <div className="detail__heading">
          <span className="detail__time">{meal.time}</span>
          <span className="detail__date">{formatDate(meal.date)}</span>
        </div>
      </div>

      {badge && <span className="detail__badge">{badge}</span>}

      {cats.map((cat) => {
        const catEvents = (meal.events || []).filter((e) => e.estimated_cat === cat.apiValue);
        const showPhotos = cat.ate && !meal.media_expired;
        const showExpiredNote = cat.ate && !!meal.media_expired;

        return (
          <div className={cat.ate ? "cat-section" : "cat-section cat-section--absent"} key={cat.id}>
            <div className="cat-section__header">
              <CatAvatar cat={cat} size={40} dimmed={!cat.ate} />
              <div className="cat-section__text">
                <span className={cat.ate ? "cat-section__name" : "cat-section__name cat-section__name--muted"}>
                  {cat.name}
                </span>
                <span className={cat.mismatch ? "cat-section__subtitle cat-section__subtitle--mismatch" : "cat-section__subtitle"}>
                  {catSubtitle(cat)}
                </span>
              </div>
            </div>

            {showPhotos && catEvents.length > 0 && (
              <>
                <div className="photo-grid">
                  {catEvents.map((event) => (
                    <button
                      type="button"
                      className="photo-thumb"
                      key={event.event_id}
                      onClick={() => openLightbox(event, cat.name)}
                    >
                      <Snapshot src={event.snapshot_url} alt={`foto · ${cat.name}`} />
                      <span className="photo-thumb__play" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="download-btn"
                  style={{ background: `linear-gradient(135deg, oklch(64% 0.19 ${cat.hue}), oklch(52% 0.19 ${cat.hue}))` }}
                  onClick={() => downloadAll(catEvents.map((e) => e.snapshot_url))}
                >
                  ↓ Descarregar fotos do {cat.name}
                </button>
              </>
            )}
            {showExpiredNote && (
              <div className="expired-note">Vídeo já não disponível — gravações guardadas só 7 dias.</div>
            )}
          </div>
        );
      })}

      {unidentifiedEvents.length > 0 && !meal.media_expired && (
        <div className="cat-section">
          <div className="cat-section__text">
            <span className="cat-section__subtitle">fotos sem gato identificado</span>
          </div>
          <div className="photo-grid">
            {unidentifiedEvents.map((event) => (
              <button
                type="button"
                className="photo-thumb"
                key={event.event_id}
                onClick={() => openLightbox(event, "?")}
              >
                <Snapshot src={event.snapshot_url} alt="foto · gato não identificado" />
                <span className="photo-thumb__play" />
              </button>
            ))}
          </div>
        </div>
      )}

      <Lightbox
        event={lightbox?.event}
        catName={lightbox?.catName}
        onClose={() => setLightbox(null)}
      />
    </section>
  );
}
