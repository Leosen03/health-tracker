import { afterEach, expect, test, vi } from "vitest";
import { CONSENT_VERSION } from "../../konto/einwilligung";
import { requirePerson } from "../../konto/sitzung";

const state = vi.hoisted(() => ({ metadata: undefined as { consent?: string } | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`weiter zu ${path}`);
  },
}));
vi.mock("../../konto/supabase", () => ({
  answerInTime: (answer: Promise<unknown>) => answer,
  createAuthClient: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "a", email: "a@example.test", app_metadata: state.metadata } } }) } }),
}));
afterEach(() => vi.unstubAllEnvs());

const missing = [undefined, {}, { consent: "2026-01-01" }];

// „zu“ schließt nur die Registrierung. Wer schon ein Konto hat, muss weiter zugestimmt haben.
test.each(["offen", "zu"].flatMap((value) => missing.map((metadata) => [value, metadata] as const)))("REGISTRIERUNG=%s, Vermerk %o: ohne aktuelle Einwilligung geht nur, was auch ohne sie gehen muss", async (value, metadata) => {
  vi.stubEnv("REGISTRIERUNG", value);
  state.metadata = metadata;
  await expect(requirePerson()).rejects.toThrow("weiter zu /einwilligung");
  expect(await requirePerson({ withoutConsent: true })).toMatchObject({ id: "a", consent: false, marked: Boolean(metadata?.consent) });
  state.metadata = { consent: CONSENT_VERSION };
  expect(await requirePerson()).toMatchObject({ id: "a", consent: true, marked: true });
});

// Bis zur Freischaltung gibt es in health-echt die Tabelle dafür vielleicht noch nicht. Fragte die App trotzdem, käme niemand mehr an seine Werte.
test.each([undefined, ""])("vor der Freischaltung fragt die App nicht danach: %j", async (value) => {
  vi.stubEnv("REGISTRIERUNG", value);
  state.metadata = {};
  expect(await requirePerson()).toMatchObject({ id: "a", consent: true });
});
