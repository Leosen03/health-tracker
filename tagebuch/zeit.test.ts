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
