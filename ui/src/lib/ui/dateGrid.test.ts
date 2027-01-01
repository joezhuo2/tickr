import { describe, expect, it } from "vitest";
import { addMonths, clampDay, monthGrid, parseDateText, withDay } from "./dateGrid";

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

  it("clamps datetimes against date or datetime bounds", () => {
    expect(clampDay("2024-02-20T15:00", "2024-02-10", "2024-02-20")).toBe("2024-02-20T15:00");
    expect(clampDay("2024-02-21T15:00", undefined, "2024-02-20")).toBe("2024-02-20T15:00");
    expect(clampDay("2024-02-20T15:00", undefined, "2024-02-20T10:00")).toBe("2024-02-20T10:00");
    expect(clampDay("2024-02-10", "2024-02-10T09:30")).toBe("2024-02-10");
    expect(clampDay("2024-02-09", "2024-02-10T09:30")).toBe("2024-02-10");
    expect(monthGrid("2024-02", "2024-02-10T09:30", "2024-02-20T16:00").filter((d) => !d.disabled).map((d) => d.iso)).toHaveLength(11);
  });

  it("parses typed dates and datetimes into native values", () => {
    expect(parseDateText("2024-03-05", false)).toBe("2024-03-05");
    expect(parseDateText("2024-03-05 09:30", false)).toBeNull();
    expect(parseDateText(" 2024-03-05 09:30 ", true)).toBe("2024-03-05T09:30");
    expect(parseDateText("2024-03-05T23:59", true)).toBe("2024-03-05T23:59");
    expect(parseDateText("2024-03-05", true)).toBe("2024-03-05T09:30");
    expect(parseDateText("2024-03-05 24:00", true)).toBeNull();
    expect(parseDateText("2024-02-30 10:00", true)).toBeNull();
    expect(withDay("2024-03-05T14:15", "2024-03-08")).toBe("2024-03-08T14:15");
    expect(withDay("", "2024-03-08")).toBe("2024-03-08T09:30");
  });
});
