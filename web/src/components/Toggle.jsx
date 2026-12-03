// Shared pill toggle switch (track + sliding thumb) — all toggles in the app use this rather
// than native checkboxes.
export default function Toggle({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="toggle-row"
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span className={checked ? "toggle-track toggle-track--on" : "toggle-track"}>
        <span className={checked ? "toggle-thumb toggle-thumb--on" : "toggle-thumb"} />
      </span>
      <span className="toggle-label">{label}</span>
    </button>
  );
}
