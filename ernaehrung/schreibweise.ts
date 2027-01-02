/** Klein, ohne Akzente und Umlautpunkte, damit „Müsli“ und „musli“ dasselbe sind. */
export const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ß", "ss");
