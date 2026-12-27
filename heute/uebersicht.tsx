import { cache } from "react";
import { localDay } from "../diagramme/zeitraum";
import { Recovery } from "./erholung";
import { Hint } from "./hinweis";
import { Metrics } from "./karten";
import { judge } from "./rechnen";
import { getValues } from "./werte";

const load = cache(async () => {
  const today = localDay(new Date(), "Europe/Berlin");
  return { today, judged: judge(await getValues(), today) };
});

export const RecoveryBlock = async ({ wash }: { wash: boolean }) => <Recovery {...await load()} wash={wash} />;

export async function HintBlock() {
  const { judged, today } = await load();
  return judged && <Hint judged={judged} today={today} />;
}

export async function MetricsBlock() {
  const { judged, today } = await load();
  return judged && <Metrics judged={judged} today={today} />;
}
