import "server-only";
import { Fragment, type ReactNode, Suspense } from "react";
import { localDay } from "../diagramme/zeitraum";
import { TodayFood } from "../ernaehrung/heute-karte";
import { getGoals, getLog } from "../ernaehrung/protokoll-daten";
import { TodayHabits, loadHabits } from "../gewohnheiten/heute";
import { explain } from "../konto/fehler";
import { requirePerson } from "../konto/sitzung";
import { getBody, getPlans, getTrainingGoals, getWeights, getWorkouts } from "../training/daten";
import { TodayTraining, TrainingWeek, WeightNow } from "../training/heute-karte";
import { ButtonLink, Empty, Loading, Notice, Section, Skeleton } from "../ui/bausteine";
import { ReportCard, currentMoment } from "./berichte";
import { OrbBlock } from "./kugel-karte";
import { type Block, usualHome } from "./startseite";
import { getHome } from "./startseite-daten";
import { LastTransfer } from "./uebertragung";
import { HintBlock, MetricsBlock, RecoveryBlock } from "./uebersicht";

const berlin = () => localDay(new Date(), "Europe/Berlin");

/** Fällt ein Baustein aus, bleiben die anderen stehen. Suspense allein fängt keine Fehler. */
async function Safe({ what, quiet, view }: { what: string; quiet?: boolean; view: () => Promise<ReactNode> }) {
  try {
    return await view();
  } catch (error) {
    explain("Startseite", error);
    return quiet ? null : <Notice tone="low">{what} sich gerade nicht laden.</Notice>;
  }
}

// Diese vier fangen Störungen schon beim Laden ab.
async function Training() {
  const { id } = await requirePerson();
  const [tab, workouts, plans, goals] = await Promise.all([getBody(id), getWorkouts(), getPlans(), getTrainingGoals()]);
  return <TodayTraining person={id} first={berlin()} tab={tab} workouts={workouts} plans={plans} goals={goals} />;
}
async function Food() {
  const today = berlin();
  const loaded = await Promise.all([getLog(today), getGoals()]).catch((error: unknown) => explain("Tagesprotokoll", error));
  return "error" in loaded ? <Notice tone="low">Dein Tagesprotokoll lässt sich gerade nicht laden.</Notice> : <TodayFood entries={loaded[0]} goals={loaded[1]} first={today} />;
}
async function Week() {
  const { id } = await requirePerson();
  const [workouts, goals] = await Promise.all([getWorkouts(), getTrainingGoals()]);
  return <TrainingWeek person={id} first={berlin()} workouts={workouts} goals={goals} />;
}
async function Weight() {
  const { id } = await requirePerson();
  return <WeightNow first={berlin()} weights={await getWeights(id)} />;
}

const waiting = (height: number) => <Loading><Skeleton height={height} /></Loading>;

/** „Heute“ aus den Bausteinen, die sich die Person ausgesucht hat. */
export async function Home() {
  const stored = await getHome();
  const home = stored?.home ?? usualHome;
  // Beginnt sofort, nicht erst, wenn der Baustein an der Reihe ist.
  const habits = home.includes("orb") || home.includes("report") || home.includes("habits") ? loadHabits() : undefined;
  const top = home.find((block) => block !== "report");
  const views: Record<Block, () => ReactNode> = {
    orb: () => <Suspense fallback={waiting(640)}><Safe what="Deine Kugel lässt" view={() => OrbBlock({ habits: habits! })} /></Suspense>,
    report: () => <ReportCard moment={currentMoment()} habits={habits!} />,
    training: () => <Suspense fallback={waiting(620)}><Training /></Suspense>,
    food: () => <Suspense fallback={waiting(560)}><Food /></Suspense>,
    recovery: () => <Suspense fallback={waiting(440)}><Safe what="Deine Erholung lässt" view={() => RecoveryBlock({ wash: top === "recovery" })} /></Suspense>,
    hints: () => <Suspense><Safe what="Auffälligkeiten lassen" quiet={home.includes("recovery") || home.includes("values")} view={HintBlock} /></Suspense>,
    habits: () => <Suspense><TodayHabits loading={habits!} /></Suspense>,
    values: () => <Suspense fallback={waiting(320)}><Safe what="Die Werte deiner Uhr lassen" view={MetricsBlock} /></Suspense>,
    week: () => <Suspense fallback={waiting(180)}><Week /></Suspense>,
    weight: () => <Suspense fallback={waiting(150)}><Weight /></Suspense>,
    transfer: () => <Section title="Übertragung"><Suspense fallback={waiting(76)}><Safe what="Deine letzte Übertragung lässt" view={LastTransfer} /></Suspense></Section>,
  };
  return (
    <>
      {!stored && <Notice tone="low">Deine Auswahl für diese Seite lässt sich gerade nicht laden. So lange steht hier die übliche.</Notice>}
      {home.map((block) => <Fragment key={block}>{views[block]()}</Fragment>)}
      {!home.length && <Empty icon="sun" title="Hier ist noch nichts" action={<ButtonLink look="primary" href="/anpassen">Startseite anpassen</ButtonLink>}>Such dir aus, was du hier sehen möchtest.</Empty>}
    </>
  );
}
