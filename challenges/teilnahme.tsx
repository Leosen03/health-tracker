"use client";

import { useSteps } from "../freunde/schritte";
import { WhenReady } from "../tagebuch/bereit";
import { Actions, ButtonLink, Notice, Section } from "../ui/bausteine";
import type { ChallengeMetric } from "./challenge";
import { deleteChallenge, joinChallenge } from "./aktionen";
import styles from "./challenges.module.css";

/** Einsteigen, aussteigen, löschen. `over`: Die Challenge ist beendet. */
export function Participation({ id, title, metric, group, joined, mayDelete, over }: { id: string; title: string; metric: ChallengeMetric; group: string; joined: boolean; mayDelete: boolean; over: boolean }) {
  const { noteAt, button } = useSteps<"join" | "end">();
  const self = { id, username: title };
  return (
    <>
      {!joined && !over && (
        <Section title="Machst du mit?">
          <WhenReady>
            <div className={styles.stack}>
              <Notice>Alle, die mitmachen, sehen deine Summe seit dem Start. Wer täglich nachsieht, kann daraus ablesen, wie viel an einem Tag dazukam. Aussteigen kannst du jederzeit, dann ist deine Summe wieder weg.</Notice>
              <Actions>{button("join", self, "Mitmachen", () => joinChallenge(id, true, metric), "primary")}</Actions>
            </div>
          </WhenReady>
        </Section>
      )}
      {noteAt("join")}
      {over && <Section title="Und weiter?"><Actions><ButtonLink look="primary" href={`/wir/challenges/neu?gruppe=${group}`}>Neue Challenge starten</ButtonLink></Actions></Section>}
      {(joined || mayDelete) && (
        <Section title={over ? "Entfernen" : "Beenden"} footnote={mayDelete ? "Löschen entfernt die Challenge für die ganze Gruppe." : undefined}>
          <WhenReady>
            <div className={styles.stack}>
              <Actions>
                {joined && button("end", self, "Aussteigen", () => joinChallenge(id, false, metric), "secondary", over ? "Wirklich aussteigen? Dein Ergebnis verschwindet für alle, und du kannst nicht wieder einsteigen." : undefined)}
                {mayDelete && button("end", self, "Löschen", () => deleteChallenge(id), "danger", `„${title}“ für alle löschen? Das lässt sich nicht rückgängig machen.`)}
              </Actions>
              {noteAt("end")}
            </div>
          </WhenReady>
        </Section>
      )}
      {!joined && !mayDelete && noteAt("end")}
    </>
  );
}
