import { ButtonLink } from "../../ui/bausteine";

const day = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" });

/** Kopf von „Heute“, für die Seite und ihren Platzhalter gleich, damit beim Wechsel nichts springt. */
export const header = () => ({ title: "Heute", eyebrow: day.format(new Date()), action: <ButtonLink look="plain" href="/anpassen">Anpassen</ButtonLink> });
