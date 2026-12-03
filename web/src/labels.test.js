import { describe, expect, it } from "vitest";
import { makeT } from "./i18n/translate";
import { catSubtitle, formatDate, plateLabel, weekdayInitial } from "./labels";

describe("labels", () => {
  it("formats dates per locale", () => {
    expect(formatDate("2026-09-03", "en")).toBe("THU · 3 SEP");
    expect(formatDate("2026-09-03", "pt")).toBe("QUI · 3 SET");
    expect(weekdayInitial("2026-09-06", "en")).toBe("S");
    expect(weekdayInitial("2026-09-06", "pt")).toBe("D");
  });

  it("labels bowls and cat subtitles", () => {
    const t = makeT("en");
    expect(plateLabel("left_bowl", t)).toBe("left bowl");
    expect(plateLabel(null, t)).toBe("unidentified bowl");
    expect(plateLabel("middle", t)).toBe("middle");
    expect(catSubtitle({ ate: false }, t)).toBe("hasn't eaten yet");
    expect(catSubtitle({ ate: true, bowl: "right_bowl", mismatch: true }, t)).toBe("swapped! ate from the right bowl");
    expect(catSubtitle({ ate: true, bowl: "left_bowl", mismatch: false }, makeT("pt"))).toBe("prato esquerdo · o dele");
  });
});
