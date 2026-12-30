import { ButtonLink } from "../../ui/bausteine";

const day = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" });

/** Das Datum steht auf allen Tabs von „Heute“, damit sie an derselben Stelle bleiben. */
export const date = () => day.format(new Date());

/** Kopf von „Heute“, für die Seite und ihren Platzhalter gleich, damit beim Wechsel nichts springt. */
export const header = () => ({ tab: "/", eyebrow: date(), action: <ButtonLink look="plain" href="/anpassen">Anpassen</ButtonLink> });
