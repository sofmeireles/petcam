// The sitting-cat silhouette (ear tufts) from the design, reused at every avatar size —
// see design_handoff_petcam/README.md > Assets.
function CatGlyph({ size }) {
  const w = size * 0.53;
  const h = size * 0.47;
  return (
    <svg width={w} height={h} viewBox="0 0 24 22">
      <path
        d="M12 3c-4 0-6 3-6 7 0 5 3 9 6 9s6-4 6-9c0-4-2-7-6-7z"
        fill="#fff"
      />
      <path d="M6 6L2 2l1 6M18 6l4-4-1 6" fill="#fff" />
    </svg>
  );
}

export default function CatAvatar({ cat, size = 32, dimmed = false }) {
  return (
    <div
      className="cat-avatar"
      style={{
        width: size,
        height: size,
        background: cat.furGradient,
        opacity: dimmed ? 0.45 : 1,
      }}
    >
      <CatGlyph size={size} />
    </div>
  );
}
