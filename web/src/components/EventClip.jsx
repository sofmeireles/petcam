import { catLabel } from "../labels";

export default function EventClip({ event, mediaExpired }) {
  return (
    <div className="event">
      {mediaExpired ? (
        <div className="event__expired">
          media expirada (evento com mais de 7 dias, o Frigate já não a guarda)
        </div>
      ) : (
        <>
          <img className="event__snapshot" src={event.snapshot_url} alt="" loading="lazy" />
          <video className="event__video" src={event.clip_url} controls preload="none" />
        </>
      )}
      <div className="event__meta">
        {catLabel(event.estimated_cat)} · {event.duration_s}s · confiança{" "}
        {Math.round((event.confidence || 0) * 100)}% · modo {event.mode}
      </div>
    </div>
  );
}
