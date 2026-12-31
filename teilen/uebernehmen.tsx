"use client";

import { useSteps } from "../freunde/schritte";
import { WhenReady } from "../tagebuch/bereit";
import { dayHref } from "../training/programme";
import { Actions, ButtonLink, Notice, Section } from "../ui/bausteine";
import { takeItem, withdrawItem } from "./aktionen";
import type { Kind } from "./geteilt";
import styles from "./teilen.module.css";

type Props = { id: string; name: string; kind: Kind; by: { me: boolean; username: string }; copy: string; taken: boolean };

/** Eine eigene Kopie anlegen. Gibt es sie schon, führt der Knopf dorthin. */
export function Take({ id, name, kind, by, copy, taken }: Props) {
  const { note, noteAt, button } = useSteps<"take">();
  if (by.me) return <div className={styles.take}><Notice>Das hast du geteilt. Die Gruppe sieht den Stand von damals. Änderst du dein Original, teil es noch einmal, das ersetzt diese Kopie.</Notice></div>;
  const plan = kind === "plan";
  return (
    <div className={styles.take}>
      <WhenReady>
        <Actions>
          {taken
            ? <ButtonLink look="primary" icon="check" href={plan ? dayHref(copy, 0) : `/eintragen/ernaehrung/rezept/${copy}`}>{plan ? "In deinen Plänen ansehen" : "In deinen Rezepten ansehen"}</ButtonLink>
            : button("take", { id, username: name }, plan ? "In meine Pläne übernehmen" : "Zu meinen Rezepten", () => takeItem(id), "primary")}
        </Actions>
      </WhenReady>
      {noteAt("take")}
      {!note && <p className={styles.foot}>{taken ? "Du hast schon eine eigene Kopie." : `Du bekommst eine eigene Kopie. Änderst du sie, bleibt ${plan ? "der Plan" : "das Rezept"} von ${by.username} gleich. Frühere Kopien behältst du.`}</p>}
    </div>
  );
}

export function Withdraw({ id, name, mine }: { id: string; name: string; mine: boolean }) {
  const { noteAt, button } = useSteps<"end">();
  return (
    <Section title={mine ? "Nicht mehr teilen" : "Aus der Gruppe entfernen"} footnote={`${mine ? "Dein Original bleibt." : "Du leitest die Gruppe, deshalb kannst du das."} Schon übernommene Kopien bleiben auch.`}>
      <WhenReady>
        <div className={styles.stack}>
          <Actions>{button("end", { id, username: name }, mine ? "Zurückziehen" : "Entfernen", () => withdrawItem(id), "danger", `„${name}“ für die Gruppe ${mine ? "zurückziehen" : "entfernen"}?`)}</Actions>
          {noteAt("end")}
        </div>
      </WhenReady>
    </Section>
  );
}
