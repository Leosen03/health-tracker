import type { Metadata } from "next";
import type { ChallengeMetric } from "../../../../challenges/challenge";
import { metricsFor } from "../../../../challenges/challenge";
import { ChallengeForm } from "../../../../challenges/formular";
import { getCircle } from "../../../../freunde/daten";
import { requirePerson } from "../../../../konto/sitzung";
import { ButtonLink, Empty, Page } from "../../../../ui/bausteine";

export const metadata: Metadata = { title: "Neue Challenge – Health Tracker" };

export default async function NewChallengePage({ searchParams }: PageProps<"/wir/challenges/neu">) {
  await requirePerson();
  const [{ gruppe }, circle] = await Promise.all([searchParams, getCircle()]);
  const groups = circle.groups.map(({ id, name, metrics, members }) => ({ id, name, people: members.length, metrics: metricsFor.together.filter((metric) => (metrics as string[]).includes(metric)) satisfies ChallengeMetric[] }));
  const chosen = groups.find(({ id }) => id === gruppe) ?? groups[0];
  return (
    <Page title="Neue Challenge" back={{ href: "/wir/challenges", name: "Challenges" }}>
      {chosen ? <ChallengeForm groups={groups} chosen={chosen.id} /> : <Empty icon="circles" title="Zuerst eine Gruppe" action={<ButtonLink href="/wir/gruppe/neu">Gruppe erstellen</ButtonLink>}>Challenges laufen in einer Gruppe, mit bis zu vier Personen.</Empty>}
    </Page>
  );
}
