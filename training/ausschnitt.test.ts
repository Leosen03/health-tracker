import { describe, expect, it } from "vitest";
import { boxOf, cropOf, partFor } from "./ausschnitt";
import { planLoad } from "./last";
import { daysOf, programs } from "./programme";

describe("Ausschnitt der Figur auf kleinen Bildern", () => {
  it("zeigt bei jedem fertigen Training die Muskeln, um die es geht", () => {
    const parts = programs.map((program) => daysOf(program).map(({ items }) => partFor(planLoad(items))));
    expect(parts).toEqual([
      ["upper", "lower", "upper", "lower", "whole", "whole"],
      ["upper", "lower", "upper", "whole", "whole", "upper"],
    ]);
  });

  it("zeigt ohne Muskeln die ganze Figur", () => {
    expect(partFor({})).toBe("whole");
  });

  it("schneidet nie außerhalb der Figur", () => {
    for (const part of ["upper", "lower", "whole"] as const) {
      const { full, top } = cropOf(part, 236, 156);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top + 156).toBeLessThanOrEqual(full);
    }
  });

  it("zeigt in der einfachen Figur denselben Teil", () => {
    expect(boxOf("whole", 118, 78)).toBe("-6.316 -8.23 12.632 8.35");
    const [upper, lower] = [boxOf("upper", 118, 78), boxOf("lower", 118, 78)].map((box) => box.split(" ").map(Number));
    expect(upper![1]).toBeLessThan(lower![1]!);
    expect(lower![1]! + lower![3]!).toBeCloseTo(0.12, 1);
  });
});
