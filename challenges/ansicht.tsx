import Link from "next/link";
import { Avatar } from "../freunde/bild";
import { Card, List, Row, Section } from "../ui/bausteine";
import { Dot, Hero } from "./bild";
import { type Challenge, afterOf, amount, isOver, metricNames, outcome, ranking, remaining, timing, titleOf } from "./challenge";
import styles from "./challenges.module.css";

export const challengeHref = (id: string) => `/wir/challenges/${id}`;
const badge = { icon: "trophy", color: "#b25e00" } as const;
const nameOf = ({ me, username }: { me: boolean; username: string }) => (me ? "Du" : username);

/** Laufende Challenges als Bild. */
export const Running = ({ challenges, today }: { challenges: Challenge[]; today: string }) => (
  <ul role="list" className={styles.cards} aria-label="Laufende Challenges">
    {challenges.map((challenge) => <li key={challenge.id}><Link className={styles.link} href={challengeHref(challenge.id)}><Hero challenge={challenge} today={today} title /></Link></li>)}
  </ul>
);

export const Past = ({ challenges, today }: { challenges: Challenge[]; today: string }) => (
  <List label="Beendete Challenges">
    {challenges.map((challenge) => <Row key={challenge.id} name={titleOf(challenge)} detail={[challenge.group_name, metricNames[challenge.metric], outcome(challenge), timing(challenge, today)].filter(Boolean).join(" · ")} badge={badge} href={challengeHref(challenge.id)} />)}
  </List>
);

/** Kurz, für „Wir“ und die Seite einer Gruppe. `group` ist die Gruppe, für die man hier eine neue startet. */
export function ChallengeRows({ challenges, today, group }: { challenges: Challenge[] | "unreachable"; today: string; group?: string }) {
  if (challenges === "unreachable") return <List label="Challenges"><Row name="Challenges" detail="Gerade nicht erreichbar" badge={badge} href="/wir/challenges" /></List>;
  const running = challenges.filter((challenge) => !isOver(challenge, today));
  return (
    <List label="Challenges">
      {running.map((challenge) => {
        const where = [!group && challenge.group_name, metricNames[challenge.metric], timing(challenge, today)].filter(Boolean).join(" · ");
        return <Row key={challenge.id} name={titleOf(challenge)} detail={where} tag={challenge.joined ? undefined : "Mitmachen?"} badge={badge} href={challengeHref(challenge.id)} />;
      })}
      {group || running.length === 0
        ? <Row name="Challenge starten" detail="Gegeneinander oder zusammen auf den Gipfel" badge={{ icon: "add", color: "#1b7d92" }} href={group ? `/wir/challenges/neu?gruppe=${group}` : "/wir/challenges"} />
        : <Row name="Alle Challenges" detail="Neue starten und beendete ansehen" badge={{ icon: "archive", color: "#1b7d92" }} href="/wir/challenges" />}
    </List>
  );
}

/** Rangliste oder die Anteile am gemeinsamen Weg. Ohne Teilnahme stehen hier nur Namen. */
export function Standings({ challenge, today }: { challenge: Challenge; today: string }) {
  const { kind, metric, joined, people, goal } = challenge;
  const value = (sum: number | null | undefined) => joined && (sum == null ? <span className={styles.missing}>noch nichts</span> : <span className={styles.value}>{amount(metric, sum)}</span>);
  const missing = joined && kind === "together" ? remaining(challenge, today) : null;
  const ranked = joined && kind === "race";
  const list = ranked ? ranking(people) : people.map((one) => ({ ...one, place: 0 }));
  const title = ranked ? "Rangliste" : joined ? "Eure Anteile" : "Schon dabei";
  const start = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${challenge.start}T00:00:00Z`));
  return (
    <>
      {missing && <div className={styles.first}><Card><div className={styles.left}><span>Noch bis zum Gipfel</span><strong>{missing.big}</strong>{missing.detail && <span>{missing.detail}</span>}</div></Card></div>}
      <Section title={title} footnote={`Der Gipfel liegt bei ${afterOf(metric, goal)}${kind === "race" ? " pro Person" : ""}. Gezählt ${isOver(challenge, today) ? "wurde" : "wird"} ab dem ${start}, auch wenn jemand später einsteigt.`}>
        {people.length === 0 ? <Card><p>Gerade macht niemand mit.</p></Card> : (
          <ol role="list" className={styles.people} aria-label={title}>
            {list.map((one, index) => (
              <li key={one.id} data-me={one.me || undefined}>
                {ranked ? <span className={styles.place}>{one.value == null ? "–" : one.place}</span> : joined && <Dot index={index} />}
                <Avatar person={one} />
                <span className={styles.who}><span>{nameOf(one)}</span>{value(one.value)}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}
