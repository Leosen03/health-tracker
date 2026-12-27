import { expect, test } from "vitest";
import { hashCode, newCode, readCode } from "../../konto/code";

test("neue Codes haben 20 leicht lesbare Zeichen und sind jedes Mal anders", () => {
  const codes = Array.from({ length: 200 }, newCode);
  for (const code of codes) expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(new Set(codes).size).toBe(200);
  // Jedes der 32 Zeichen kommt vor, sonst wäre der Zufall kleiner als gedacht.
  expect(new Set(codes.join("").replaceAll("-", "")).size).toBe(32);
});

test("Kleinbuchstaben, Leerzeichen und verwechselte Zeichen stören nicht", () => {
  expect(readCode(" 7k3m-oil0 abcd-efgh-jkmn ")).toBe("7K3M0110ABCDEFGHJKMN");
  const code = newCode();
  expect(readCode(code.toLowerCase())).toBe(code.replaceAll("-", ""));
});

test.each(["", "7K3M", "7K3M-0000-ABCD-EFGH-JKMNP", "7K3M-0000-ABCD-EFGH-JKMU", "7K3M-0000-ABCD-EFGH-JKM!"])("kein Code: %s", (text) => expect(readCode(text)).toBeNull());

test("die Prüfsumme passt zur Regel der Tabelle", () => expect(hashCode("7K3M0110ABCDEFGHJKMN")).toMatch(/^[0-9a-f]{64}$/));
