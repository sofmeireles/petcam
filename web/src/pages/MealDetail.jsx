import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import CatAvatar from "../components/CatAvatar";
import { catByApiValue } from "../cats";
import Lightbox from "../components/Lightbox";
import Select from "../components/Select";
import Snapshot from "../components/Snapshot";
import { getMealsForDate, saveOverride, deleteOverride } from "../api";
import { useConfig } from "../config";
import { useT } from "../i18n";
import { BOWLS, catSubtitle, formatDate, plateLabel } from "../labels";
import { badgeText, catRows, mealState } from "../mealState";
import useMinuteTick from "../useMinuteTick";

// catRows(meal, cats) already gives one row per cat with the currently-derived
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

// Caption for the all-events grid. Shows the zone even when it's missing: a real meal whose
// zone never matched is invisible to the detected diners, however confident the cat guess.
function eventAuditLabel(event, cats, t) {
  const cat = event.estimated_cat ? catByApiValue(cats, event.estimated_cat) : null;
  const catPart = cat
    ? t("detail.eventCat", { name: cat.name, confidence: Math.round((event.confidence || 0) * 100) })
    : t("detail.eventUnidentified");
  const zonePart = event.zone ? plateLabel(event.zone, t) : t("lightbox.noZone");
  return `${catPart} · ${zonePart}`;
}

export default function MealDetail() {
  const { date, time } = useParams();
  const { t, locale } = useT();
  const config = useConfig();
  // Tagged with the date it was fetched for, so a route change to another date shows "loading"
  // straight away (derived below) instead of resetting state from inside the effect.
  const [loaded, setLoaded] = useState({ date: null, meals: null, error: null });
  const [lightbox, setLightbox] = useState(null); // { event, catName }
  useMinuteTick();

  const [editingOverride, setEditingOverride] = useState(false);
  const [overrideRows, setOverrideRows] = useState(null);
  const [overrideNote, setOverrideNote] = useState("");
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [overrideError, setOverrideError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getMealsForDate(date)
      .then((data) => {
        if (!cancelled) setLoaded({ date, meals: data.meals, error: null });
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ date, meals: null, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  const backButton = <BackButton />;
  // The tab bar is hidden on this page, so even the error states need a way back.
  const placeholder = (className, text) => (
    <section className="screen detail">
      <div className="detail__header">{backButton}</div>
      <p className={className}>{text}</p>
    </section>
  );

  const current = loaded.date === date ? loaded : null;
  if (current?.error) return placeholder("error", t("detail.error"));
  if (!current?.meals) return placeholder("loading", t("common.loading"));

  const meal = current.meals.find((m) => m.time === time);
  if (!meal) return placeholder("error", t("detail.notFound"));

  const state = mealState(meal);
  // Nothing to show per cat for a meal that hasn't happened or has no record: "hasn't eaten
  // yet" would be a guess.
  const noVerdict = state === "pending" || state === "unknown";
  const badge = badgeText(meal, config.cats, t);
  const cats = catRows(meal, config.cats);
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
    setLoaded((l) => ({ ...l, meals: l.meals.map((m) => (m.time === updated.time ? updated : m)) }));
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
        {backButton}
        <div className="detail__heading">
          <span className="detail__time">{meal.time}</span>
          <span className="detail__date">{formatDate(meal.date, locale)}</span>
        </div>
      </div>

      {badge && (
        <span className={state === "unknown" ? "detail__badge detail__badge--unknown" : "detail__badge"}>{badge}</span>
      )}
      {noVerdict && !meal.manual_override && (
        <p className="detail__note">{t(state === "pending" ? "meal.pending" : "meal.noData")}</p>
      )}

      {meal.manual_override && !editingOverride && (
        <div className="override-banner">
          <span>{t("detail.overridden")}{meal.override_note ? ` · ${meal.override_note}` : ""}</span>
          <button type="button" className="override-banner__revert" onClick={revertOverride} disabled={overrideSaving}>
            {t("detail.revert")}
          </button>
        </div>
      )}

      {!editingOverride && state !== "pending" && (
        <button type="button" className="override-edit-btn" onClick={startOverrideEdit} disabled={overrideSaving}>
          {meal.manual_override ? t("detail.editOverride") : t("detail.startOverride")}
        </button>
      )}

      {editingOverride && (
        <div className="override-form">
          {overrideRows.map((row, i) => (
            <div className="override-form__row" key={row.apiValue}>
              <label className="override-form__ate">
                <input type="checkbox" checked={row.ate} onChange={(e) => updateOverrideRow(i, { ate: e.target.checked })} />
                {t("detail.catAte", { name: row.name })}
              </label>
              {row.ate && (
                <Select
                  className="override-form__bowl"
                  value={row.bowl}
                  onChange={(e) => updateOverrideRow(i, { bowl: e.target.value })}
                >
                  {BOWLS.map((bowl) => (
                    <option key={bowl} value={bowl}>
                      {plateLabel(bowl, t)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          ))}
          <input
            type="text"
            className="override-form__note"
            placeholder={t("common.notePlaceholder")}
            value={overrideNote}
            onChange={(e) => setOverrideNote(e.target.value)}
          />
          {overrideError && <p className="error">{overrideError}</p>}
          <div className="override-form__actions">
            <button type="button" className="save-btn" onClick={submitOverride} disabled={overrideSaving}>
              {overrideSaving ? t("common.saving") : t("detail.saveOverride")}
            </button>
            <button type="button" className="cancel-btn" onClick={() => setEditingOverride(false)} disabled={overrideSaving}>
              {t("detail.cancel")}
            </button>
          </div>
        </div>
      )}

      {!noVerdict && cats.map((cat) => {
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
                  {catSubtitle(cat, t)}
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
                      <Snapshot src={event.snapshot_url} alt={t("photo.alt", { name: cat.name })} />
                      <span className="photo-thumb__play" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="download-btn"
                  style={{ background: `linear-gradient(135deg, ${cat.color}, color-mix(in oklch, ${cat.color} 70%, black))` }}
                  onClick={() => downloadAll(catEvents.map((e) => e.snapshot_url))}
                >
                  {t("detail.downloadPhotos", { name: cat.name })}
                </button>
              </>
            )}
            {showExpiredNote && (
              <div className="expired-note">{t("detail.mediaExpired", { days: config.media_retention_days })}</div>
            )}
          </div>
        );
      })}

      {unidentifiedEvents.length > 0 && !meal.media_expired && (
        <div className="cat-section">
          <div className="cat-section__text">
            <span className="cat-section__subtitle">{t("detail.unidentifiedPhotos")}</span>
          </div>
          <div className="photo-grid">
            {unidentifiedEvents.map((event) => (
              <button
                type="button"
                className="photo-thumb"
                key={event.event_id}
                onClick={() => openLightbox(event, "?")}
              >
                <Snapshot src={event.snapshot_url} alt={t("photo.altUnidentified")} />
                <span className="photo-thumb__play" />
              </button>
            ))}
          </div>
        </div>
      )}

      {meal.events?.length > 0 && !meal.media_expired && (
        <div className="cat-section">
          <div className="cat-section__text">
            <span className="cat-section__subtitle">{t("detail.allEvents", { count: meal.events.length })}</span>
          </div>
          <div className="photo-grid">
            {meal.events.map((event) => (
              <div className="event-audit-item" key={event.event_id}>
                <button
                  type="button"
                  className="photo-thumb"
                  onClick={() => openLightbox(event, catByApiValue(config.cats, event.estimated_cat)?.name || "?")}
                >
                  <Snapshot src={event.snapshot_url} alt={eventAuditLabel(event, config.cats, t)} />
                  <span className="photo-thumb__play" />
                </button>
                <span className="event-audit-item__meta">{eventAuditLabel(event, config.cats, t)}</span>
              </div>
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
