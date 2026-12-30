/** Mit TEST_PORT testen mehrere Arbeitskopien gleichzeitig, ohne sich zu stören. Belegt werden drei Ports ab dieser Zahl. */
export const port = Number(process.env.TEST_PORT ?? 3210);
export const authPort = port + 1;
/** Dieselbe App ohne REGISTRIERUNG, also wie vor der Freischaltung. Für tests/e2e/zugang-zu.spec.ts. */
export const closedPort = port + 2;
/** Nachgebaute Anmeldung und Datenbank, siehe anmeldung-server.mjs. */
export const API = `http://localhost:${authPort}`;
