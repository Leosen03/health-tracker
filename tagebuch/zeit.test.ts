import { expect, test, vi } from "vitest";
import { localTime } from "./zeit";

test("legt je Zeitzone nur einen Formatierer an, denn das ist teuer und passierte sonst bei jedem Tippen hundertfach", () => {
  const create = vi.spyOn(Intl, "DateTimeFormat");
  for (let minute = 0; minute < 50; minute++) {
    expect(localTime(new Date(Date.UTC(2026, 0, 15, 7, minute)), "Asia/Tokyo")).toBe(`2026-01-15T16:${String(minute).padStart(2, "0")}`);
    expect(localTime(new Date(Date.UTC(2026, 0, 15, 7, minute)), "America/Lima")).toBe(`2026-01-15T02:${String(minute).padStart(2, "0")}`);
  }
  expect(create).toHaveBeenCalledTimes(2);
  create.mockRestore();
});

test("merkt sich auch bei vielen Schreibweisen einer Zeitzone nur begrenzt viele, sonst liefe der Server voll", () => {
  const set = vi.spyOn(Map.prototype, "set");
  const letters = "europe/berlin";
  for (let bits = 0; bits < 250; bits++) {
    const zone = [...letters].map((letter, index) => ((bits >> index) & 1 ? letter.toUpperCase() : letter)).join("");
    expect(localTime(new Date(Date.UTC(2026, 0, 15, 7, 5)), zone)).toBe("2026-01-15T08:05");
  }
  const formats = set.mock.contexts.find((map) => (map as Map<string, unknown>).has(letters.toUpperCase()) || [...(map as Map<string, unknown>).keys()].some((key) => String(key).toLowerCase() === letters)) as Map<string, unknown>;
  expect(formats.size).toBeGreaterThan(0);
  expect(formats.size).toBeLessThanOrEqual(100);
  set.mockRestore();
});
