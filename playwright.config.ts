import { generateKeyPairSync } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { authPort, closedPort, port } from "./tests/support/ports";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  // Läuft ein Service Worker, kann Playwright in WebKit keine Anfragen mehr abfangen. Geprüft wird er in homebildschirm.spec.ts.
  // Der Browser steht in Berlin wie die iPhones. Auf GitHub wäre er in UTC, und nach Mitternacht läge „heute“ dort noch einen Tag zurück.
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: "block", timezoneId: "Europe/Berlin" },
  // Nur gegen Hänger: Manche Tests prüfen mehrere Seiten nacheinander und brauchen auf langsamen Rechnern über 30 Sekunden. Einzelne Erwartungen warten weiter nur 5.
  timeout: 60_000,
  projects: [
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "pc", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    { command: `node tests/support/anmeldung-server.mjs ${authPort}`, url: `http://localhost:${authPort}/auth/v1/bereit`, reuseExistingServer: false },
    // Prüft den fertigen Build. Vorher muss `npm run build` gelaufen sein.
    ...[{ at: port, REGISTRIERUNG: "offen" }, { at: closedPort, REGISTRIERUNG: "" }].map(({ at, REGISTRIERUNG }) => ({
      command: `npm run start -- --port ${at}`,
      port: at,
      reuseExistingServer: false,
      // Gilt vor .env.local: Browsertests erreichen nie ein echtes Projekt und nie Open Food Facts.
      // Vercel rechnet in UTC, der Rechner zu Hause nicht.
      env: {
        TZ: "UTC", SUPABASE_URL: `http://localhost:${authPort}`, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_test", OPEN_FOOD_FACTS_URL: `http://localhost:${authPort}`, GARMIN_URL: `http://localhost:${authPort}`, GARMIN_SCHLUESSEL: Buffer.alloc(32, "garmin").toString("base64"), FOTO_SCHLUESSEL: Buffer.alloc(32, "test").toString("base64"),
        // Testschlüssel, bei jedem Lauf neu erzeugt. Echte Push-Dienste erreichen die Tests nie.
        MITTEILUNGEN_SCHLUESSEL: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
        REGISTRIERUNG,
        CRON_SECRET: "cron-geheimnis-nur-fuer-tests",
      },
    })),
  ],
});
