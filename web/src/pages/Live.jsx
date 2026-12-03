import { useEffect, useRef, useState } from "react";
import GearButton from "../components/GearButton";
import Toggle from "../components/Toggle";
import { useT } from "../i18n";
import { liveVideoSupported, startLiveVideo } from "../liveVideo";

// Frigate's latest decoded frame of the camera, proxied by nginx (see nginx.conf).
const FRAME_URL = "/media/frigate/api/feeder/latest.jpg";
const REFRESH_MS = 1000;
const RETRY_MS = 5000;
const OVERLAY_KEY = "petcam.live.overlay";

// Opens the camera vendor's own app, which streams with less delay. An Android intent link
// (Chrome opens the Play Store if the app isn't installed); hidden on other platforms.
// Chrome only launches activities that accept browsable links, so this goes through the
// Tapo app's own tapo:// deep link (lands on its home screen). Change it for another camera.
const CAMERA_APP_URL = "intent://camera/ob#Intent;scheme=tapo;package=com.tplink.iot;end";
const showCameraAppLink = /Android/i.test(navigator.userAgent);

// `overlay` asks Frigate to draw the zones and the boxes of whatever it's tracking.
function frameUrl(overlay) {
  return `${FRAME_URL}?h=720${overlay ? "&zones=1&bbox=1" : ""}&t=${Date.now()}`;
}

function loadOverlayPref() {
  try {
    return localStorage.getItem(OVERLAY_KEY) === "1";
  } catch {
    return false;
  }
}

// Calls `onVisible` now and every time the page comes back to the foreground, and the
// cleanup it returns whenever the page is hidden, the component unmounts or `key` changes.
function useWhileVisible(onVisible, key) {
  const onVisibleRef = useRef(onVisible);
  useEffect(() => {
    onVisibleRef.current = onVisible;
  });

  useEffect(() => {
    let cleanup = null;
    function sync() {
      if (document.visibilityState === "visible") {
        if (!cleanup) cleanup = onVisibleRef.current() || (() => {});
      } else if (cleanup) {
        cleanup();
        cleanup = null;
      }
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      if (cleanup) cleanup();
    };
  }, [key]);
}

// Real video through go2rtc. Falls back (via onFail) if the browser or stream can't do it.
function LiveVideo({ onFail }) {
  const { t } = useT();
  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  useWhileVisible(() => {
    setPlaying(false);
    return startLiveVideo(videoRef.current, { onFail, onPlaying: () => setPlaying(true) });
  }, "video");

  return (
    <figure className="live">
      <video ref={videoRef} className="live__frame" muted autoPlay playsInline aria-label={t("live.alt")} />
      <figcaption className="live__caption">
        {playing ? <span className="live__status">● {t("live.badge")}</span> : <span>{t("common.loading")}</span>}
      </figcaption>
    </figure>
  );
}

// One JPEG at a time: the next request only starts once the previous frame has loaded, so a
// slow connection lowers the frame rate instead of piling up requests.
function LiveFrames({ overlay }) {
  const { t } = useT();
  const [frame, setFrame] = useState(null); // { src, at }
  const [failed, setFailed] = useState(false);

  useWhileVisible(() => {
    let active = true;
    let timer;

    function load() {
      const img = new Image();
      img.onload = () => {
        if (!active) return;
        setFrame({ src: img.src, at: new Date() });
        setFailed(false);
        timer = setTimeout(load, REFRESH_MS);
      };
      img.onerror = () => {
        if (!active) return;
        setFailed(true);
        timer = setTimeout(load, RETRY_MS);
      };
      img.src = frameUrl(overlay);
    }

    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, overlay);

  if (!frame) {
    return failed ? <p className="error">{t("live.unavailable")}</p> : <p className="loading">{t("common.loading")}</p>;
  }

  return (
    <figure className="live">
      <img className={failed ? "live__frame live__frame--stale" : "live__frame"} src={frame.src} alt={t("live.alt")} />
      <figcaption className="live__caption">
        {failed ? (
          <span className="live__status live__status--stale">{t("live.reconnecting")}</span>
        ) : (
          <span className="live__status">● {t("live.badge")}</span>
        )}
        <span>{frame.at.toLocaleTimeString()}</span>
      </figcaption>
    </figure>
  );
}

// Video by default. The zones overlay is drawn by Frigate onto still frames, so turning it on
// (or video not working on this browser) switches to frames.
export default function Live() {
  const { t } = useT();
  const [overlay, setOverlay] = useState(loadOverlayPref);
  const [videoFailed, setVideoFailed] = useState(() => !liveVideoSupported());

  function toggleOverlay(value) {
    setOverlay(value);
    try {
      localStorage.setItem(OVERLAY_KEY, value ? "1" : "0");
    } catch {
      // private mode etc. — the toggle still works for this visit
    }
  }

  return (
    <section className="screen">
      <header className="screen__header">
        <h1 className="screen__title screen__title--small">{t("live.title")}</h1>
        <div className="screen__cats">
          <GearButton />
        </div>
      </header>

      {overlay || videoFailed ? <LiveFrames overlay={overlay} /> : <LiveVideo onFail={() => setVideoFailed(true)} />}

      <Toggle checked={overlay} onChange={toggleOverlay} label={t("live.overlay")} />

      {showCameraAppLink && (
        <a className="add-row-btn live__app-link" href={CAMERA_APP_URL}>
          {t("live.openCameraApp")}
        </a>
      )}
    </section>
  );
}
