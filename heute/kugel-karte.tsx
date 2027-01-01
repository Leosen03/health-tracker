import "server-only";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { localDay } from "../diagramme/zeitraum";
import type { loadHabits } from "../gewohnheiten/heute";
import { Icon, type IconName } from "../ui/symbole";
import { discoveriesOf, discoveryOf } from "./entdeckung";
import { FULL, SPAN, type Spark, beadsOf, goalOf, nextOf, sparks, streakOf } from "./funken";
import { getSparks } from "./funken-daten";
import { Orb, Reveal } from "./kugel";
import styles from "./kugel.module.css";
import { shortWeekday } from "./texte";

const looks: Record<Spark, { name: string; action: string; icon: IconName; color: string; href: string; standalone?: true }> = {
  diary: { name: "Tagebuch", action: "Ins Tagebuch eintragen", icon: "book", color: "#ff5fa2", href: "/tagebuch" },
  water: { name: "Wasser", action: "Wasser eintragen", icon: "drop", color: "#38b6ff", href: "/eintragen/ernaehrung" },
  food: { name: "Essen", action: "Essen eintragen", icon: "fork", color: "#5fe08a", href: "/eintragen/ernaehrung" },
  habit: { name: "Gewohnheit", action: "Gewohnheit abhaken", icon: "check", color: "#9b7bff", href: "/eintragen/gewohnheiten" },
  move: { name: "Training", action: "Training starten", icon: "dumbbell", color: "#ff8a3d", href: "/eintragen/training" },
  weight: { name: "Gewicht", action: "Gewicht eintragen", icon: "scale", color: "#ffd24d", href: "/trends/gewicht", standalone: true },
};

const days = (count: number) => `${count} ${count === 1 ? "Tag" : "Tage"}`;
const leads = ["Bring deine Kugel zum Leuchten", "Sie glimmt schon", "Nur noch ein Eintrag"];

/** Die Kugel ganz oben auf „Heute“, mit der Kette der letzten sieben Tage und der Entdeckung des Tages. */
export async function OrbBlock({ habits: loading }: { habits: ReturnType<typeof loadHabits> }) {
  const today = localDay(new Date(), "Europe/Berlin");
  const loaded = await loading;
  // Fehlen die Gewohnheiten, wäre die Kugel zu leer und die Serie zu kurz. Dann lieber gar nichts.
  if ("error" in loaded) throw new Error("Gewohnheiten fehlen");
  const { person, days: all, facts } = await getSparks(today, loaded);
  const found = all.get(today) ?? new Set<Spark>();
  const full = found.size >= FULL;
  const streak = streakOf(all, today);
  const goal = goalOf(streak);
  const next = nextOf(found, loaded.some(({ archived }) => !archived));
  const discovery = discoveryOf(discoveriesOf(facts, today), today);
  const lead = found.size === sparks.length ? "Alle sechs Farben" : full ? "Dein Tag ist voll" : leads[found.size]!;
  const open = (spark: Spark, className: string, content: ReactNode, label?: string) => {
    const { href, standalone } = looks[spark];
    return standalone ? <a className={className} href={href} aria-label={label}>{content}</a> : <Link className={className} href={href} aria-label={label}>{content}</Link>;
  };
  return (
    <section className={styles.stage} aria-labelledby="kugel" data-full={full || undefined}>
      <Orb person={person} day={today} full={FULL} colors={sparks.filter((spark) => found.has(spark)).map((spark) => looks[spark].color)} />
      <h2 id="kugel">{lead}</h2>
      <p className={styles.text}>{found.size === sparks.length ? "Mehr geht heute nicht." : full ? "Jeder weitere Eintrag bringt eine neue Farbe hinein." : `${found.size} von ${FULL} Einträgen für einen vollen Tag`}</p>
      {!full && next && open(next, styles.action!, looks[next].action)}
      {discovery
        ? full ? <Reveal key={today} person={person} day={today} discovery={discovery} /> : (
          <div className={styles.found}>
            <p className={styles.question}>{discovery.question}</p>
            <p className={styles.detail}><Icon name="lock" />Die Antwort öffnet sich, sobald dein Tag voll ist.</p>
          </div>
        )
        : <div className={styles.found}><p className={styles.detail}><Icon name="lock" />Trag ein paar Tage etwas ein, dann wartet hier täglich eine Entdeckung aus deinen Daten.</p></div>}
      <ul role="list" className={styles.sparks}>
        {sparks.map((spark) => {
          const { name, icon, color } = looks[spark];
          return <li key={spark} style={{ "--spark": color } as CSSProperties} data-on={found.has(spark) || undefined}>{open(spark, styles.spark!, <><span><Icon name={found.has(spark) ? "tick" : icon} /></span>{name}</>, found.has(spark) ? `${name}, heute eingetragen` : name)}</li>;
        })}
      </ul>
      <div className={styles.chain}>
        <ol role="list" aria-label="Die letzten sieben Tage">
          {beadsOf(all, today).map(({ day, found: list, full: done }) => {
            const colors = list.map((spark) => looks[spark].color);
            return (
              <li key={day} data-full={done || undefined} data-today={day === today || undefined}>
                <i aria-hidden="true" style={colors.length ? { background: `conic-gradient(${[...colors, colors[0]].join()})` } : undefined} />
                <span aria-hidden="true">{shortWeekday(day).replace(".", "")}</span>
                <span className={styles.hidden}>{`${shortWeekday(day)} ${done ? "voll" : list.length ? `${list.length} von ${FULL}` : "leer"}`}</span>
              </li>
            );
          })}
        </ol>
        <p className={styles.streak}><strong>{streak === 0 ? "Deine Serie startet mit dem nächsten vollen Tag" : `Serie: ${streak === SPAN ? "über " : ""}${days(streak)}`}</strong>{streak === 0 ? "Ein Pausentag pro Woche ist frei." : goal ? `Noch ${days(goal.missing)} bis ${goal.at}. Ein Pausentag pro Woche ist frei.` : "Ein Pausentag pro Woche ist frei."}</p>
      </div>
    </section>
  );
}
