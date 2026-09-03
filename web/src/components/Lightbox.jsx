import Snapshot from "./Snapshot";

// Photo + clip viewer opened from a meal-detail photo grid. Shows the event's snapshot and
// its video clip inline (with controls) plus download links for both — same-origin URLs via
// the /media/frigate proxy (see web/nginx.conf), so `download` anchors work without CORS.
export default function Lightbox({ event, catName, onClose }) {
  if (!event) return null;

  return (
    <div className="lightbox-overlay" onClick={onClose}>
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="lightbox-close" onClick={onClose} aria-label="Fechar">
          ×
        </button>
        <Snapshot className="lightbox-photo" src={event.snapshot_url} alt={`foto · ${catName}`} />
        <video className="lightbox-video" src={event.clip_url} controls preload="none" />
        <div className="lightbox-label">foto · {catName}</div>
        <div className="lightbox-meta">
          {event.duration_s}s · confiança {Math.round((event.confidence || 0) * 100)}% · modo {event.mode}
        </div>
        <div className="lightbox-downloads">
          <a className="btn-download" href={event.snapshot_url} download>
            ↓ Descarregar foto
          </a>
          <a className="btn-download" href={event.clip_url} download>
            ↓ Descarregar clip
          </a>
        </div>
      </div>
    </div>
  );
}
