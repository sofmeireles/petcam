// A native <select> with the same chevron as PickerInput (Android otherwise draws its arrow
// flush against the border).
export default function Select({ wrapClassName, children, ...selectProps }) {
  return (
    <label className={wrapClassName ? `picker ${wrapClassName}` : "picker"}>
      <select {...selectProps}>{children}</select>
    </label>
  );
}
