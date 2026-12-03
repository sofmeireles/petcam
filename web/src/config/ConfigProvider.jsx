import { useEffect, useMemo, useState } from "react";
import { getConfig } from "../api";
import { toCats } from "../cats";
import { useT } from "../i18n";
import { ConfigContext } from "./context";

// The settings from config/petcam.yml (GET /api/config). The last copy is kept in
// localStorage so the app starts instantly, and offline; it's refreshed on every launch.
const STORAGE_KEY = "petcam.config";

function readCached() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveCached(config) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore — it just won't start offline
  }
}

export default function ConfigProvider({ children }) {
  const { t } = useT();
  const [config, setConfig] = useState(readCached);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getConfig()
      .then((fresh) => {
        if (cancelled) return;
        setConfig(fresh);
        saveCached(fresh);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(() => config && { ...config, cats: toCats(config.cats) }, [config]);

  if (!value) {
    if (!failed) return null;
    return (
      <div className="config-error">
        <p className="error">{t("config.error")}</p>
        <button type="button" className="save-btn" onClick={() => location.reload()}>
          {t("common.retry")}
        </button>
      </div>
    );
  }
  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}
