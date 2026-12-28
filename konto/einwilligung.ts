/**
 * Fassung des Textes auf /einwilligung. Ändert sich dort inhaltlich etwas, bekommt sie das Datum der Änderung.
 * Dann fragt die App jeden noch einmal.
 */
export const CONSENT_VERSION = "2026-12-27";

/**
 * Ob die App nach der Einwilligung fragt: sobald `REGISTRIERUNG` auf dem Server gesetzt ist, egal worauf.
 * „zu“ schließt also nur die Registrierung, wer schon ein Konto hat, muss weiter zugestimmt haben.
 */
export const isConsentRequired = () => Boolean(process.env.REGISTRIERUNG);

/** Ob die Person mit diesem Vermerk in der Anmeldung (`app_metadata`) die App nutzen darf. */
export const hasConsent = (metadata?: Record<string, unknown>) => !isConsentRequired() || metadata?.consent === CONSENT_VERSION;
