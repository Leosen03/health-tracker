import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { savePhoto } from "../../gewicht/speicher";

vi.mock("../../konto/sitzung", () => ({ getAuthClient: vi.fn(), requirePerson: vi.fn() }));
afterEach(() => vi.unstubAllEnvs());

type Client = Parameters<typeof savePhoto>[0];
const save = (code: string | null) => {
  vi.stubEnv("FOTO_SCHLUESSEL", randomBytes(32).toString("base64"));
  return savePhoto({ from: () => ({ insert: async () => ({ data: null, error: code && { code } }) }) } as unknown as Client, randomUUID(), new Uint8Array([1]));
};

test("ist der Platz für Fotos voll, nennt die App den Grund und einen Ausweg", async () => {
  await expect(save("HT003")).rejects.toMatchObject({ status: 507, message: expect.stringMatching(/Platz für Fotos ist voll.*ältere Messungen mit Fotos löschst/) });
});

test("doppelt gesendet ist kein Fehler, alles andere schon", async () => {
  await expect(save("23505")).resolves.toBeUndefined();
  await expect(save("PGRST000")).rejects.toMatchObject({ code: "PGRST000" });
});
