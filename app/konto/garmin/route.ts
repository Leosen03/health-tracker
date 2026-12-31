import { reply } from "../../../empfang/zugang";
import { logGarmin, runGarmin } from "../../../garmin/lauf";
import { garminReady } from "../../../garmin/schloss";
import { requirePerson } from "../../../konto/sitzung";

/** Die App ruft das beim Öffnen auf. Geholt wird nur für die angemeldete Person und höchstens alle 30 Minuten, das vergibt die Datenbank. */
export async function POST() {
  const { id } = await requirePerson();
  if (!garminReady()) return reply(200, { tried: false });
  try {
    const { done, failed } = await runGarmin(id);
    return reply(200, { tried: done + failed > 0 });
  } catch (error) {
    logGarmin(error);
    return reply(503, { tried: false });
  }
}
