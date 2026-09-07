import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Toggle from "../components/Toggle";
import { getSchedule, saveSchedule } from "../api";
import {
  pushSupported,
  getExistingSubscription,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from "../push";

// Fixed preset slots offered in the time picker (see SETTINGS_HANDOFF.md — "fixed time-of-day
// options"). The backend accepts any HH:MM (ScheduleRepository::TIME_RE), so a row loaded with a
// time outside this list still needs to show correctly — see timeOptionsFor below.
const TIME_OPTIONS = ["06:00", "06:30", "07:00", "07:30", "08:00", "12:00", "15:00", "16:00", "16:30", "17:00", "20:00", "22:00"];

function timeOptionsFor(time) {
  return TIME_OPTIONS.includes(time) ? TIME_OPTIONS : [...TIME_OPTIONS, time].sort();
}

function emptyRow() {
  return { id: null, time: "07:00", dated: false, from: "", to: "", note: "" };
}

// API shape ({time, from?, to?, note?}) -> form row shape ("dated" flag derived from from/to).
function toFormRow(entry) {
  return {
    id: entry.id,
    time: entry.time,
    dated: !!(entry.from || entry.to),
    from: entry.from || "",
    to: entry.to || "",
    note: entry.note || "",
  };
}

// Form row shape -> API shape — drops from/to/note when the row isn't dated/empty, rather
// than sending empty strings the backend would have to also treat as "absent".
function toApiEntry(row) {
  const entry = { time: row.time };
  if (row.id) entry.id = row.id;
  if (row.dated) {
    entry.from = row.from;
    entry.to = row.to;
  }
  if (row.note.trim()) entry.note = row.note.trim();
  return entry;
}

export default function Settings() {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  // checking | unsupported | off | on — unsupported is knowable synchronously, so it's derived
  // straight into the initial state rather than set from inside the effect below.
  const [pushState, setPushState] = useState(() => (pushSupported() ? "checking" : "unsupported"));
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState(null);

  useEffect(() => {
    getSchedule()
      .then((data) => setRows(data.meal_times.map(toFormRow)))
      .catch((err) => setLoadError(err.message));
  }, []);

  useEffect(() => {
    if (!pushSupported()) return; // already reflected in the initial state above

    getExistingSubscription()
      .then((sub) => setPushState(sub ? "on" : "off"))
      .catch(() => setPushState("off"));
  }, []);

  function updateRow(index, patch) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((rs) => [...rs, emptyRow()]);
  }

  function removeRow(index) {
    setRows((rs) => rs.filter((_, i) => i !== index));
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      await saveSchedule(rows.map(toApiEntry));
      navigate(-1);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function togglePush() {
    setPushBusy(true);
    setPushError(null);
    try {
      if (pushState === "on") {
        await unsubscribeFromPushNotifications();
        setPushState("off");
      } else {
        await subscribeToPushNotifications();
        setPushState("on");
      }
    } catch (err) {
      setPushError(err.message);
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <section className="screen detail">
      <div className="detail__header">
        <button type="button" className="back-btn" onClick={() => navigate(-1)} aria-label="Voltar">
          ←
        </button>
        <h1 className="screen__title screen__title--settings">Definições</h1>
      </div>

      <div className="settings-section">
        <h2 className="settings-section__title">Horários das refeições</h2>

        {!rows && !loadError && <p className="loading">A carregar…</p>}
        {loadError && <p className="error">Não consegui carregar os horários: {loadError}</p>}

        {rows && (
          <>
            <div className="schedule-rows">
              {rows.map((row, i) => (
                <div className="schedule-row" key={row.id || `new-${i}`}>
                  <div className="schedule-row__main">
                    <select
                      className="schedule-row__time"
                      value={row.time}
                      onChange={(e) => updateRow(i, { time: e.target.value })}
                    >
                      {timeOptionsFor(row.time).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="schedule-row__remove"
                      onClick={() => removeRow(i)}
                      aria-label="Remover horário"
                    >
                      ✕
                    </button>
                  </div>

                  <Toggle checked={row.dated} onChange={(v) => updateRow(i, { dated: v })} label="só temporariamente" />

                  {row.dated && (
                    <div className="schedule-row__temp">
                      <div className="schedule-row__range">
                        <input type="date" value={row.from} onChange={(e) => updateRow(i, { from: e.target.value })} />
                        <span>até</span>
                        <input type="date" value={row.to} onChange={(e) => updateRow(i, { to: e.target.value })} />
                      </div>
                      <input
                        type="text"
                        className="schedule-row__note"
                        placeholder="nota (opcional)"
                        value={row.note}
                        onChange={(e) => updateRow(i, { note: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {saveError && <p className="error">{saveError}</p>}

            <div className="settings-actions">
              <button type="button" className="add-row-btn" onClick={addRow}>
                + adicionar horário
              </button>
              <button type="button" className="save-btn" onClick={handleSave} disabled={saving}>
                {saving ? "a guardar…" : "guardar"}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="settings-section">
        <h2 className="settings-section__title">Notificações</h2>

        {pushState === "unsupported" && (
          <p className="settings-note">O teu navegador não suporta notificações push.</p>
        )}
        {pushState === "checking" && <p className="loading">A verificar…</p>}

        {(pushState === "on" || pushState === "off") && (
          <>
            <p className="settings-note">Vais receber um aviso quando uma refeição não for detetada.</p>
            {pushError && <p className="error">{pushError}</p>}
            <Toggle
              checked={pushState === "on"}
              onChange={togglePush}
              disabled={pushBusy}
              label={pushBusy ? "…" : pushState === "on" ? "notificações ativadas" : "notificações desativadas"}
            />
          </>
        )}
      </div>
    </section>
  );
}
