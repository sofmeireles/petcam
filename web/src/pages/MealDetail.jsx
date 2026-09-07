import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import CatAvatar from "../components/CatAvatar";
import Lightbox from "../components/Lightbox";
import Snapshot from "../components/Snapshot";
import { getMealsForDate, saveOverride, deleteOverride } from "../api";
import { plateLabel, formatDate } from "../labels";
import { badgeText, catRows } from "../mealState";
import useMinuteTick from "../useMinuteTick";

const BOWLS = ["left_bowl", "right_bowl"];

// catRows(meal) already gives one row per known cat (CATS order) with the currently-derived
// ate/bowl — the override form just needs a mutable copy of that to start from, so only what's
// actually wrong needs changing before submitting the whole corrected set (see
// api/app/models/override_repository.rb's docstring for why it's full-slot replace, not a
// per-cat patch).
function initOverrideRows(cats) {
  return cats.map((cat) => ({
    apiValue: cat.apiValue,
    name: cat.name,
    ate: cat.ate,
    bowl: cat.bowl || BOWLS[0],
  }));
}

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

  const [editingOverride, setEditingOverride] = useState(false);
  const [overrideRows, setOverrideRows] = useState(null);
  const [overrideNote, setOverrideNote] = useState("");
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [overrideError, setOverrideError] = useState(null);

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

  function startOverrideEdit() {
    setOverrideRows(initOverrideRows(cats));
    setOverrideNote(meal.override_note || "");
    setOverrideError(null);
    setEditingOverride(true);
  }

  function updateOverrideRow(index, patch) {
    setOverrideRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  // Swaps the freshly (un)corrected meal straight into local state — the API always returns
  // the recomputed slot (see Api::OverridesController#recomputed_meal), so no refetch needed.
  function applyUpdatedMeal(updated) {
    setMeals((ms) => ms.map((m) => (m.time === updated.time ? updated : m)));
  }

  async function submitOverride() {
    setOverrideSaving(true);
    setOverrideError(null);
    try {
      const diners = overrideRows.filter((r) => r.ate).map((r) => ({ cat: r.apiValue, bowl: r.bowl }));
      const { meal: updated } = await saveOverride(date, time, { ate: diners.length > 0, diners, note: overrideNote });
      applyUpdatedMeal(updated);
      setEditingOverride(false);
    } catch (err) {
      setOverrideError(err.message);
    } finally {
      setOverrideSaving(false);
    }
  }

  async function revertOverride() {
    setOverrideSaving(true);
    setOverrideError(null);
    try {
      const { meal: updated } = await deleteOverride(date, time);
      applyUpdatedMeal(updated);
    } catch (err) {
      setOverrideError(err.message);
    } finally {
      setOverrideSaving(false);
    }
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

      {meal.manual_override && !editingOverride && (
        <div className="override-banner">
          <span>corrigido à mão{meal.override_note ? ` · ${meal.override_note}` : ""}</span>
          <button type="button" className="override-banner__revert" onClick={revertOverride} disabled={overrideSaving}>
            reverter
          </button>
        </div>
      )}

      {!editingOverride && (
        <button type="button" className="override-edit-btn" onClick={startOverrideEdit} disabled={overrideSaving}>
          {meal.manual_override ? "editar correção" : "não foi bem assim? corrigir à mão"}
        </button>
      )}

      {editingOverride && (
        <div className="override-form">
          {overrideRows.map((row, i) => (
            <div className="override-form__row" key={row.apiValue}>
              <label className="override-form__ate">
                <input type="checkbox" checked={row.ate} onChange={(e) => updateOverrideRow(i, { ate: e.target.checked })} />
                {row.name} comeu
              </label>
              {row.ate && (
                <select
                  className="override-form__bowl"
                  value={row.bowl}
                  onChange={(e) => updateOverrideRow(i, { bowl: e.target.value })}
                >
                  <option value="left_bowl">prato esquerdo</option>
                  <option value="right_bowl">prato direito</option>
                </select>
              )}
            </div>
          ))}
          <input
            type="text"
            className="override-form__note"
            placeholder="nota (opcional)"
            value={overrideNote}
            onChange={(e) => setOverrideNote(e.target.value)}
          />
          {overrideError && <p className="error">{overrideError}</p>}
          <div className="override-form__actions">
            <button type="button" className="save-btn" onClick={submitOverride} disabled={overrideSaving}>
              {overrideSaving ? "a guardar…" : "guardar correção"}
            </button>
            <button type="button" className="cancel-btn" onClick={() => setEditingOverride(false)} disabled={overrideSaving}>
              cancelar
            </button>
          </div>
        </div>
      )}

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
