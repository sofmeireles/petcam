import { useState } from "react";

// A snapshot <img> that degrades gracefully instead of the browser's broken-image icon +
// sprawling alt text when the URL fails to load — happens for real once an event's media
// falls outside the 7-day Frigate retention window mid-request, or (only while testing
// without a real Frigate behind the proxy) a fixture event_id that was never real.
export default function Snapshot({ src, alt, className }) {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return <div className={`${className} snapshot--broken`}>{alt}</div>;
  }

  return (
    <img className={className} src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} />
  );
}
