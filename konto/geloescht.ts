/** Kennung des eben gelöschten Kontos, eine Minute lang und nur für die Anmeldeseite. Anders als eine Angabe in der Adresse lässt es sich niemandem als Link schicken. */
export const DELETED_COOKIE = "konto-geloescht";

/**
 * Dieselbe Kennung für alle Seiten. Eine Anfrage im Hintergrund, die vor dem Löschen begann, kann die alte Anmeldung danach
 * zurückbringen. Ihr Token gilt noch bis zu einer Stunde, so lange weist proxy.ts sie damit ab.
 */
export const ENDED_COOKIE = "konto-beendet";
export const ENDED_MAX_AGE = 60 * 60;
