import { expect, it } from "vitest";
import { clock, kilometres, pace, spoken } from "./zahlen";

it.each([
  [0, "0:00", "0 Minuten"], [59, "0:59", "59 Sekunden"], [2050, "34:10", "34 Minuten, 10 Sekunden"], [3600, "1:00:00", "1 Stunde"],
  [3661, "1:01:01", "1 Stunde, 1 Minute, 1 Sekunde"], [11_232, "3:07:12", "3 Stunden, 7 Minuten, 12 Sekunden"], [3_600_000, "1.000:00:00", "1.000 Stunden"],
])("%i Sekunden stehen da als %s und klingen wie „%s“", (seconds, shown, said) => {
  expect([clock(seconds), spoken(seconds)]).toEqual([shown, said]);
});

it.each([[6200, 2050, "6,2", "5:31"], [5230, 1800, "5,23", "5:44"], [100, 7200, "0,1", "20:00:00"], [100_000, 7200, "100,0", "1:12"]])("%i Meter in %i Sekunden sind %s km und %s Min. je km", (meters, seconds, km, tempo) => {
  expect([kilometres(meters), pace(meters, seconds)]).toEqual([km, tempo]);
});
