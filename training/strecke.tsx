import Link from "next/link";
import { type ReactNode, useId } from "react";
import { type RoutePoint, splitsOf } from "../import/strecken";
import { Card, Section } from "../ui/bausteine";
import type { Workout } from "./eingabe";
import { Head } from "./kopf";
import { type Line, STEPS } from "./linie";
import { PATH } from "./programme";
import styles from "./strecke.module.css";
import { type Fact, Facts, Said, clock, dayText, kilometres, pace, spoken } from "./zahlen";

/** Eine Strecke für die Übersicht: nur noch Linie und Zahlen. */
export type Drawn = { id: string; startedAt: string; timeZone: string; meters: number; seconds: number; line: Line };

const mix = (a: number[], b: number[], share: number) => `rgb(${a.map((value, index) => Math.round(value + (b[index]! - value) * share)).join(" ")})`;
const [SLOW, MIDDLE, FAST] = [[106, 103, 240], [255, 122, 61], [255, 226, 138]];
const colors = Array.from({ length: STEPS }, (_, step) => step / (STEPS - 1)).map((share) => (share < 0.5 ? mix(SLOW!, MIDDLE!, share * 2) : mix(MIDDLE!, FAST!, share * 2 - 1)));
const paceText = (meters: number, seconds: number) => spoken(Math.round(seconds / (meters / 1000)));

/** Die leuchtende Linie. `draws` zeichnet sie beim Öffnen einmal nach. */
function Glow({ line: { width, height, start, whole, parts }, thick, draws }: { line: Line; thick: number; draws?: boolean }) {
  const id = useId();
  const strokes = parts.map(({ step, d }, index) => <path key={index} d={d} stroke={colors[step]} />);
  return (
    <svg className={styles.line} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {draws && <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}><path className={styles.draw} d={whole} pathLength={1} strokeWidth={thick * 7} /></mask>}
      <g mask={draws ? `url(#${id})` : undefined}>
        <g className={styles.glow} strokeWidth={thick * 3} style={{ filter: `blur(${thick * 1.6}px)` }}>{strokes}</g>
        <g strokeWidth={thick}>{strokes}</g>
      </g>
      <circle cx={start[0]} cy={start[1]} r={thick * 1.5} />
    </svg>
  );
}

/** Die neueste Strecke groß, ältere darunter. Ohne Strecken bleibt der Abschnitt weg. */
export function Routes({ routes: [newest, ...older], children }: { routes: Drawn[]; /** Steht neben der Überschrift. */ children: ReactNode }) {
  const id = useId();
  if (!newest) return null;
  const href = (one: Drawn) => `${PATH}/verlauf/${one.id}`;
  return (
    <section className={styles.routes} aria-labelledby={id}>
      <Head id={id} title="Deine Strecken">{children}</Head>
      <Link className={styles.stage} href={href(newest)}>
        <span className={styles.when}>{dayText(newest, "long")}</span>
        <strong className={styles.big}>{kilometres(newest.meters)} km</strong>
        <Glow line={newest.line} thick={4.5} draws />
      </Link>
      {older.length > 0 && (
        <ul role="list" className={styles.grid}>
          {older.map((one) => (
            <li key={one.id}><Link className={styles.tile} href={href(one)}>
              <Glow line={one.line} thick={3} />
              <span className={styles.text}><strong>{kilometres(one.meters)} km</strong><span><Said said={`${paceText(one.meters, one.seconds)} pro Kilometer`}>{`${pace(one.meters, one.seconds)} pro km`}</Said></span><small>{dayText(one)}</small></span>
            </Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Ein Lauf mit seiner Strecke. Zeit und Tempo stammen aus der Aufzeichnung, ohne Pausen. */
export function RouteView({ workout, line, points, climb, measured }: { workout: Workout; line: Line; points: RoutePoint[]; climb: number | null; /** Die Kalorien hat die Uhr gemessen. */ measured: boolean }) {
  const [, , meters, seconds] = points.at(-1)!;
  const splits = splitsOf(points);
  const fastest = Math.min(...splits);
  // Von Hand eingetragene Werte bleiben, wie sie sind. Weichen sie ab, steht das hier.
  const typed = (workout.seconds !== seconds || workout.distance !== meters) && [workout.distance !== undefined && `${kilometres(workout.distance)} km`, clock(workout.seconds)].filter(Boolean).join(" in ");
  const facts: Fact[] = [
    { label: "Zeit", value: clock(seconds), said: spoken(seconds) },
    { label: "pro km", value: pace(meters, seconds), said: paceText(meters, seconds) },
    ...(climb === null ? [] : [{ label: "Anstieg", value: `${climb} m`, said: `${climb} Meter` }]),
    ...(workout.kcal === null ? [] : [{ label: "kcal", value: workout.kcal.toLocaleString("de-DE") }]),
  ];
  return (
    <>
      <section className={styles.stage} aria-label="Strecke">
        <span className={styles.when}>{dayText(workout, "long")}</span>
        <Glow line={line} thick={6} draws />
        <Facts facts={facts} />
      </section>
      <p className={styles.foot}>Je heller die Linie, desto schneller warst du. Der Punkt ist dein Start. Gespeichert ist nur die Form der Strecke, keine Koordinaten.{typed && ` Eingetragen hattest du ${typed}, so steht es auch in deinen Summen.`}{workout.kcal !== null && !measured && " Kalorien geschätzt."}</p>
      {splits.length > 0 && (
        <Section title="Kilometer">
          <Card>
            <ol role="list" className={styles.splits}>
              {splits.map((split, index) => (
                <li key={index} data-fastest={(split === fastest && splits.length > 1) || undefined}>
                  <span><Said said={`Kilometer ${index + 1}:`}>{String(index + 1)}</Said></span>
                  <i style={{ width: `${(fastest / split) * 100}%` }} aria-hidden="true" />
                  <b><Said said={`${spoken(split)}${split === fastest && splits.length > 1 ? ", dein schnellster" : ""}`}>{clock(split)}</Said></b>
                </li>
              ))}
            </ol>
          </Card>
        </Section>
      )}
    </>
  );
}
