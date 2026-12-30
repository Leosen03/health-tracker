import { expect, test } from "vitest";
import { readKilometres } from "./eingabe";

test.each([["6,2", 6200], [" 6.2 ", 6200], ["5,23 km", 5230], ["10", 10_000], ["0,1", 100], ["42,195", 42_195], ["100", 100_000], ["0", 0], ["", null], ["  ", null], ["abc", undefined], ["6,2,1", undefined], ["-5", undefined], ["1e2", undefined], ["6,2345", undefined], ["1000", undefined]])("„%s“ sind %s Meter", (text, meters) => {
  expect(readKilometres(text)).toBe(meters);
});
