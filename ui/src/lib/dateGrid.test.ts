import { describe, expect, it } from "vitest";
import { addMonths, clampDay, monthGrid } from "./dateGrid";

describe("dateGrid", () => {
  it("handles leap years, month boundaries and min/max clamping", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2023-01-31", 1)).toBe("2023-02-28");
    expect(addMonths("2024-01-15", -1)).toBe("2023-12-15");
    expect(addMonths("2024-12-31", 1)).toBe("2025-01-31");

    const feb = monthGrid("2024-02", "2024-02-10", "2024-02-20");
    expect(feb).toHaveLength(42);
    expect(feb[0].iso).toBe("2024-01-28");
    expect(feb.filter((d) => d.inMonth).at(-1)?.iso).toBe("2024-02-29");
    expect(monthGrid("2023-02").filter((d) => d.inMonth)).toHaveLength(28);
    expect(monthGrid("2024-09")[0].iso).toBe("2024-09-01");
    expect(feb.find((d) => d.iso === "2024-02-09")?.disabled).toBe(true);
    expect(feb.find((d) => d.iso === "2024-02-10")?.disabled).toBe(false);
    expect(feb.find((d) => d.iso === "2024-02-21")?.disabled).toBe(true);

    expect(clampDay("2024-01-01", "2024-02-10", "2024-02-20")).toBe("2024-02-10");
    expect(clampDay("2024-03-01", "2024-02-10", "2024-02-20")).toBe("2024-02-20");
    expect(clampDay("2024-02-15")).toBe("2024-02-15");
  });
});
