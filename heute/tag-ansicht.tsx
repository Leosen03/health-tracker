import Form from "next/form";
import Link from "next/link";
import { parsePeriod, periodTitle } from "../diagramme/zeitraum";
import { getWatch } from "../konto/uhr";
import { Badge, Button, ButtonLink, Card, Empty, Field, Section } from "../ui/bausteine";
import type { IconName } from "../ui/symbole";
import { shiftDay } from "./rechnen";
import { type StoredHour, type Tile, dialOf, pulseByDay, tilesOf } from "./tag-rechnen";
import { getDay, getSpan } from "./tag-werte";
import styles from "./tag.module.css";
import { DayDial } from "./tagesring";

export const TIME_ZONE = "Europe/Berlin";

const shown: Record<string, { name: string; unit: string; digits?: number; icon: IconName; color: string }> = {
  heart_rate: { name: "Puls im Schnitt", unit: "Schläge/min", icon: "pulse", color: "#d7263d" },
  active_kcal: { name: "Aktive Kalorien", unit: "kcal", icon: "flame", color: "#b84300" },
  exercise_minutes: { name: "Training", unit: "Min.", icon: "run", color: "#2b7a4f" },
  stand_minutes: { name: "Stehen", unit: "Min.", icon: "person", color: "#0b7285" },
  distance_km: { name: "Gehen und Laufen", unit: "km", digits: 1, icon: "steps", color: "#2b7a4f" },
  flights_climbed: { name: "Stockwerke", unit: "", icon: "up", color: "#5856d6" },
  oxygen_saturation: { name: "Blutsauerstoff", unit: "%", icon: "drop", color: "#1768ac" },
  respiratory_rate: { name: "Atemfrequenz", unit: "pro Minute", digits: 1, icon: "wind", color: "#0b7285" },
  wrist_temperature: { name: "Handgelenk im Schlaf", unit: "°C", digits: 1, icon: "moon", color: "#5856d6" },
  vo2max: { name: "VO₂max", unit: "ml/kg/min", digits: 1, icon: "chart", color: "#a046b8" },
  walking_heart_rate: { name: "Puls beim Gehen", unit: "Schläge/min", icon: "heart", color: "#d7263d" },
};
const shortDay = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
const address = (day: string) => `/trends/tag?tag=${day}`;

export async function DayView({ wanted, today }: { wanted: string | string[] | undefined; today: string }) {
  const [span, watch] = await Promise.all([getSpan(), getWatch()]);
  if (!span) return watch === "garmin" ? (
    <Empty icon="pulse" title="Noch keine Stundenwerte">Garmin liefert der App bisher keine Werte je Stunde. Deine Tageswerte stehen unter „Herz und Körper“.</Empty>
  ) : (
    <Empty icon="pulse" title="Noch keine Stundenwerte" action={<ButtonLink look="primary" href="/trends/archiv">Alte Daten holen</ButtonLink>}>Sobald dein iPhone Werte schickt, siehst du hier jeden Tag rund um die Uhr. Alte Tage holst du mit dem Export aus Apple Health.</Empty>
  );
  // Uhr und Kurzbefehl liefern einen Tag erst, wenn er vorbei ist.
  const end = [span.last, shiftDay(today, -1)].sort()[1]!;
  // Ohne Tag in der Adresse, oder mit einem unmöglichen, zählt der letzte mit Werten.
  const { day } = parsePeriod({ ansicht: "tag", tag: wanted }, end);
  const chosen = day === wanted ? day : span.last;
  const { hours, days, pulse } = await getDay(chosen);
  const whole = days.filter((row) => row.day === chosen);
  const averages = pulseByDay(pulse);
  const tiles = tilesOf(days, averages, chosen);
  // Bricht die Zeile um, dann hinter dem Wochentag.
  const [weekday, date] = periodTitle({ view: "tag", day: chosen }).split(", ");
  return (
    <>
      <section className={styles.stage} aria-labelledby="tag">
        <div className={styles.days}>
          <Step day={chosen > span.first ? shiftDay(chosen, -1) : null} from={chosen} name="Voriger Tag" path="M15 5l-7 7 7 7" />
          <h2 id="tag">{weekday}, <span>{date}</span></h2>
          <Step day={chosen < end ? shiftDay(chosen, 1) : null} from={chosen} name="Nächster Tag" path="M9 5l7 7-7 7" />
        </div>
        <DayDial key={chosen} hours={dialOf(hours)} day={wholeOf(whole, averages.get(chosen) ?? null)} />
        {!hours.length && <p className={styles.hint}>{whole.length ? "Puls und Bewegung je Stunde fehlen für diesen Tag. Was es für den ganzen Tag gibt, steht hier." : "An diesem Tag hat deine Uhr nichts geschickt."}</p>}
      </section>
      {hours.length > 0 && <p className={styles.foot}>Außen dein Puls vom tiefsten bis zum höchsten Schlag, innen deine Bewegung. Zieh über den Ring, um jede Stunde zu sehen.</p>}
      {tiles.length > 0 && (
        <Section title="Alle Messwerte" footnote="Der graue Streifen zeigt, wo die mittlere Hälfte deiner Tage davor lag. Er vergleicht nur mit dir selbst und sagt nichts über deine Gesundheit.">
          <ul role="list" className={styles.tiles}>{tiles.map((tile) => <MetricTile key={tile.metric} tile={tile} />)}</ul>
        </Section>
      )}
      <Section title="Anderer Tag" footnote={`Deine Werte beginnen am ${shortDay.format(new Date(span.first))} ${span.first.slice(0, 4)}.`}>
        <Card>
          <Form action="/trends/tag" className={styles.jump}>
            <Field key={chosen} label="Datum" type="date" name="tag" min={span.first} max={end} defaultValue={chosen} required />
            <Button type="submit">Anzeigen</Button>
          </Form>
        </Card>
      </Section>
    </>
  );
}

function wholeOf(rows: StoredHour[], average: number | null) {
  const of = (metric: string) => rows.find((row) => row.metric === metric);
  const pulse = of("heart_rate");
  return { pulse: pulse ? { low: pulse.minimum, high: pulse.maximum, average } : null, kcal: of("active_kcal")?.total ?? null, km: of("distance_km")?.total ?? null };
}

/** Am Ende bleibt der Link stehen und führt zum selben Tag. Verschwände er, ginge der Tastatur die Stelle verloren. */
const Step = ({ day, from, name, path }: { day: string | null; from: string; name: string; path: string }) => (
  <Link href={address(day ?? from)} scroll={false} aria-label={name} aria-disabled={day ? undefined : true}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg></Link>
);

function MetricTile({ tile: { metric, value, last, history, usual, missing, sum } }: { tile: Tile }) {
  const { name, unit, digits = 0, icon, color } = shown[metric]!;
  const text = (number: number) => number.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (
    <li className={styles.tile} style={{ "--tone": color } as React.CSSProperties}>
      <div className={styles.name}><Badge icon={icon} color={color} /><h3>{name}</h3></div>
      <p className={styles.number}>{value === null ? <span>Kein Wert</span> : <><strong>{text(value)}</strong> {unit}</>}</p>
      <History history={history} usual={usual} sum={sum} />
      <p className={styles.usual}>
        {last ? `Zuletzt ${text(last.value)} am ${shortDay.format(new Date(last.day))}` : usual ? `Üblich ${text(usual[0]) === text(usual[1]) ? text(usual[0]) : `${text(usual[0])} bis ${text(usual[1])}`}` : `Üblicher Bereich nach ${missing} weiteren ${missing === 1 ? "Tag" : "Tagen"}`}
      </p>
    </li>
  );
}

const [WIDTH, HEIGHT] = [116, 44];
/** Vier Wochen: Mengen als Balken von 0 an, alles andere als Punkte auf eigener Skala. */
function History({ history, usual, sum }: Pick<Tile, "history" | "usual" | "sum">) {
  const values = [...history.filter((one) => one !== null), ...(usual ?? [])];
  const low = sum ? 0 : Math.min(...values);
  const spread = Math.max(...values) - low || 1;
  const y = (value: number) => Math.round((HEIGHT - 3 - ((value - low) / spread) * (HEIGHT - 6)) * 10) / 10;
  const x = (index: number) => index * 4 + 2;
  return (
    <svg className={styles.history} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      {usual && <rect className={styles.band} x="0" width={WIDTH} y={y(usual[1]) - 1} height={y(usual[0]) - y(usual[1]) + 2} rx="2" />}
      {history.map((value, index) => value !== null && (sum
        ? <line key={index} data-now={index === history.length - 1 || undefined} x1={x(index)} x2={x(index)} y1={HEIGHT - 1.5} y2={Math.min(y(value) + 1.5, HEIGHT - 1.6)} />
        : <circle key={index} data-now={index === history.length - 1 || undefined} cx={x(index)} cy={y(value)} r={index === history.length - 1 ? 2.6 : 1.5} />))}
    </svg>
  );
}
