"use client";

import { unstable_rethrow } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import styles from "../konto/einstellungen.module.css";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, Button, Card, Field, List, Notice, Row, Section } from "../ui/bausteine";
import { connectGarmin, disconnectGarmin } from "./aktionen";
import type { GarminConnection } from "./verbindung";

const OFFLINE = "Keine Verbindung. Lade die Seite neu und sieh nach, ob es trotzdem geklappt hat.";
const WARNING = "Verbindung mit Garmin trennen? Die App löscht deinen Schlüssel und holt nichts Neues mehr. Deine Werte bleiben.";

/** Verbinden, Stand und Trennen. Der Schlüssel geht nur an den Server und kommt nie zurück. */
export function GarminSetting({ connection }: { connection: GarminConnection | null }) {
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [connecting, startConnecting] = useTransition();
  const [parting, startParting] = useTransition();
  const note = useRef<HTMLDivElement>(null);

  // Knopf und Feld verschwinden mit dem Wechsel. Ohne neuen Platz ginge der Tastaturfokus verloren.
  useEffect(() => {
    if (message?.tone === "good") note.current?.focus();
  }, [message]);

  async function run(work: () => ReturnType<typeof connectGarmin>, done: string, almost = done) {
    try {
      const result = await work();
      setMessage("error" in result ? { tone: "bad", text: result.error } : { tone: "good", text: result.incomplete ? almost : done });
    } catch (error) {
      unstable_rethrow(error); // Weiterleitungen zur Anmeldung sind für Next.js auch Fehler.
      setMessage({ tone: "bad", text: OFFLINE });
    }
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (connecting || parting) return;
    const key = String(new FormData(event.currentTarget).get("garmin"));
    setMessage(undefined);
    startConnecting(() => run(() => connectGarmin({ key, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }), 
      "Garmin ist verbunden, deine letzten 28 Tage sind da.", "Garmin ist verbunden. Einige Tage fehlen noch, die App holt sie von selbst nach."));
  }

  function part() {
    if (connecting || parting || !window.confirm(WARNING)) return;
    setMessage(undefined);
    startParting(() => run(disconnectGarmin, "Die Verbindung ist getrennt. Deine Werte sind noch da."));
  }

  return (
    <Section title="Garmin" footnote="Der Schlüssel gilt höchstens ein Jahr. Du kannst ihn jederzeit auch bei Garmin löschen.">
      <div className={styles.stack}>
        {connection && (
          <List>
            <Row name="Verbunden" detail={connection.fetched ? `Zuletzt geholt am ${connection.fetched}` : "Noch nicht alles geholt"} badge={{ icon: "sync", color: "#1a7f44" }}
              value={<Button look="danger" pending={parting} onClick={part}>Trennen</Button>} />
          </List>
        )}
        {connection?.problem === "key" && <Notice tone="low">Garmin nimmt deinen Schlüssel nicht mehr an. Erstelle bei Garmin einen neuen und füge ihn hier ein.</Notice>}
        {connection?.problem === "unreadable" && <Notice tone="low">Die App kann deinen Schlüssel nicht mehr öffnen. Füge ihn hier noch einmal ein.</Notice>}
        {connection?.problem === "wait" && <Notice>Beim letzten Mal kam von Garmin nicht alles an. Die App versucht es von selbst wieder.</Notice>}
        {(!connection || connection.problem === "key" || connection.problem === "unreadable") && (
          <Card>
            <WhenReady>
              <form onSubmit={connect}>
                <Field label="Dein Schlüssel von Garmin" name="garmin" type="password" required autoComplete="off" autoCapitalize="none" spellCheck={false}
                  hint="Damit holt die App jeden Tag Schlaf, Ruhepuls, HRV und Schritte. Sie speichert ihn verschlüsselt und zeigt ihn nie wieder an." />
                <Actions><Button type="submit" look="primary" pending={connecting}>Garmin verbinden</Button></Actions>
              </form>
            </WhenReady>
            {connecting && <p role="status" className={styles.note}>Die App holt deine letzten 28 Tage. Das kann eine halbe Minute dauern.</p>}
          </Card>
        )}
        {message && <div ref={note} tabIndex={-1} style={{ outline: "none" }}><Notice tone={message.tone}>{message.text}</Notice></div>}
      </div>
    </Section>
  );
}
