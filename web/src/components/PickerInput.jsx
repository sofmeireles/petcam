// A native date/time <input> with our own chevron. The browser's picker arrow is hidden
// because Android draws it flush against the border regardless of padding; tapping the field
// still opens the native picker (showPicker() does it on desktop, where the arrow was the
// only trigger). `children` render inside the wrapper, e.g. a placeholder.
function openPicker(e) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // not allowed here (e.g. no user gesture) — the browser's default behaviour still applies
  }
}

export default function PickerInput({ wrapClassName, children, ...inputProps }) {
  return (
    <label className={wrapClassName ? `picker ${wrapClassName}` : "picker"}>
      {children}
      <input {...inputProps} onClick={openPicker} />
    </label>
  );
}
