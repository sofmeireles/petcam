// Plays go2rtc's MSE stream (fragmented MP4 over a websocket — see nginx.conf) in a <video>.
// Video only: just H.264 codecs are offered, so go2rtc leaves the camera's audio out.
//
// Protocol: the client sends {"type": "mse", "value": "<codecs it can play>"}; go2rtc answers
// with {"type": "mse", "value": "<mime type>"} and then streams binary fMP4 segments.

const STREAM_PATH = "/media/frigate/live/ws";
const CODECS = ["avc1.640029", "avc1.64002A", "avc1.640033", "avc1.4D401F", "avc1.42E01E"];
const MAX_BUFFER_S = 10; // keep this much video in the SourceBuffer, drop the rest
const MAX_LAG_S = 0.8; // jump to the live edge when playback falls further behind
const STALL_MS = 10_000; // no data for this long counts as a failure

function mediaSourceClass() {
  return window.ManagedMediaSource || window.MediaSource || null;
}

export function liveVideoSupported() {
  const MS = mediaSourceClass();
  return !!MS && CODECS.some((c) => MS.isTypeSupported(`video/mp4; codecs="${c}"`));
}

// Starts streaming into `video`; calls `onFail` once if the stream can't start or stalls.
// Returns a function that stops everything.
export function startLiveVideo(video, { onFail, onPlaying }) {
  const MS = mediaSourceClass();
  const mediaSource = new MS();
  const codecs = CODECS.filter((c) => MS.isTypeSupported(`video/mp4; codecs="${c}"`));
  let ws = null;
  let sourceBuffer = null;
  let objectUrl = null;
  let stallTimer = null;
  let stopped = false;
  const queue = [];

  function fail() {
    if (stopped) return;
    stop();
    onFail();
  }

  function resetStallTimer() {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(fail, STALL_MS);
  }

  function pump() {
    if (!sourceBuffer || sourceBuffer.updating || queue.length === 0) return;
    try {
      sourceBuffer.appendBuffer(queue.shift());
    } catch {
      fail();
    }
  }

  function onUpdateEnd() {
    const { buffered } = sourceBuffer;
    if (buffered.length > 0) {
      const start = buffered.start(0);
      const end = buffered.end(buffered.length - 1);
      if (video.currentTime < end - MAX_LAG_S) video.currentTime = end - 0.1;
      if (end - start > MAX_BUFFER_S && !sourceBuffer.updating) {
        sourceBuffer.remove(start, end - MAX_BUFFER_S / 2);
        return; // pump() runs again on this remove's updateend
      }
    }
    pump();
  }

  function onMessage(event) {
    resetStallTimer();
    if (typeof event.data === "string") {
      const msg = JSON.parse(event.data);
      if (msg.type === "mse" && !sourceBuffer) {
        try {
          sourceBuffer = mediaSource.addSourceBuffer(msg.value);
        } catch {
          fail();
          return;
        }
        sourceBuffer.mode = "segments";
        sourceBuffer.addEventListener("updateend", onUpdateEnd);
      } else if (msg.type === "error") {
        fail();
      }
      return;
    }
    queue.push(event.data);
    pump();
  }

  mediaSource.addEventListener("sourceopen", () => {
    if (stopped) return;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${protocol}//${location.host}${STREAM_PATH}`);
    ws.binaryType = "arraybuffer";
    ws.onopen = () => ws.send(JSON.stringify({ type: "mse", value: codecs.join(",") }));
    ws.onmessage = onMessage;
    ws.onerror = fail;
    ws.onclose = fail;
    resetStallTimer();
  });

  video.addEventListener("playing", onPlaying, { once: true });

  // Safari's ManagedMediaSource must be attached via srcObject (with remote playback off).
  if (window.ManagedMediaSource && MS === window.ManagedMediaSource) {
    video.disableRemotePlayback = true;
    video.srcObject = mediaSource;
  } else {
    objectUrl = URL.createObjectURL(mediaSource);
    video.src = objectUrl;
  }
  video.play().catch(() => {}); // muted autoplay; a rejection just means it starts on data

  function stop() {
    stopped = true;
    clearTimeout(stallTimer);
    video.removeEventListener("playing", onPlaying);
    if (ws) {
      ws.onclose = null;
      ws.onerror = null;
      ws.close();
    }
    video.removeAttribute("src");
    video.srcObject = null;
    video.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  return stop;
}
