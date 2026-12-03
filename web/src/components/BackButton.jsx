import { useNavigate } from "react-router-dom";
import { useT } from "../i18n";

// An SVG arrow rather than "←", which sits off-center in the app's fonts.
export default function BackButton() {
  const navigate = useNavigate();
  const { t } = useT();
  return (
    <button type="button" className="back-btn" onClick={() => navigate(-1)} aria-label={t("common.back")}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 12H5M11 6l-6 6 6 6" />
      </svg>
    </button>
  );
}
