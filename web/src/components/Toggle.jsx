// Shared pill toggle switch (track + sliding thumb) — see SETTINGS_HANDOFF.md: "All toggles are
// custom-styled switches ... this is a deliberate revision from an earlier button-based draft."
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
