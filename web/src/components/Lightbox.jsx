import Snapshot from "./Snapshot";
import { useT } from "../i18n";
import { plateLabel } from "../labels";

// Photo + clip viewer opened from a meal-detail photo grid. Shows the event's snapshot and
// its video clip inline (with controls) plus download links for both — same-origin URLs via
// the /media/frigate proxy (see web/nginx.conf), so `download` anchors work without CORS.
export default function Lightbox({ event, catName, onClose }) {
  const { t } = useT();
  if (!event) return null;
  const alt = t("photo.alt", { name: catName });

  return (
    <div className="lightbox-overlay" onClick={onClose}>
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="lightbox-close" onClick={onClose} aria-label={t("lightbox.close")}>
          ×
        </button>
        <Snapshot className="lightbox-photo" src={event.snapshot_url} alt={alt} />
        <video className="lightbox-video" src={event.clip_url} controls preload="none" />
        <div className="lightbox-label">{alt}</div>
        <div className="lightbox-meta">
          {t("lightbox.meta", {
            zone: event.zone ? plateLabel(event.zone, t) : t("lightbox.noZone"),
            duration: event.duration_s,
            confidence: Math.round((event.confidence || 0) * 100),
            mode: event.mode,
          })}
        </div>
        <div className="lightbox-downloads">
          <a className="btn-download" href={event.snapshot_url} download>
            {t("lightbox.downloadPhoto")}
          </a>
          <a className="btn-download" href={event.clip_url} download>
            {t("lightbox.downloadClip")}
          </a>
        </div>
      </div>
    </div>
  );
}
