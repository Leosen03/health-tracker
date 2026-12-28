import { expect, test } from "vitest";
import { createDatabase } from "../support/supabase";

test("jede Testdatei bekommt ihre eigene Kopie der fertigen Datenbank", async () => {
  // Ohne die Vorlage baute jede Datei alles neu auf. Auf ausgelasteten Rechnern dauerte das länger, als Vitest wartet.
  expect(process.env.TESTDATENBANK).toBeTruthy();
  const [one, two] = await Promise.all([createDatabase(), createDatabase()]);
  try {
    await one.query("insert into public.settings (person_id, watch) values ('00000000-0000-4000-8000-00000000000a', 'apple')");
    expect((await one.query("select watch from public.settings")).rows).toEqual([{ watch: "apple" }]);
    expect((await two.query("select watch from public.settings")).rows).toEqual([]);
  } finally {
    await Promise.all([one.close(), two.close()]);
  }
});
