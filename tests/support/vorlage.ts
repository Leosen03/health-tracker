import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "./supabase";

/** Baut die Testdatenbank einmal je Lauf auf. Jede Testdatei lädt danach nur noch eine Kopie davon. */
export default async function setup() {
  const db = await createDatabase();
  const folder = mkdtempSync(join(tmpdir(), "testdatenbank-"));
  const file = join(folder, "vorlage.tar");
  writeFileSync(file, new Uint8Array(await (await db.dumpDataDir("none")).arrayBuffer()));
  await db.close();
  process.env.TESTDATENBANK = file;
  return () => rmSync(folder, { recursive: true });
}
