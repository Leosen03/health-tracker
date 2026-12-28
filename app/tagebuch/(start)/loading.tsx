import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function DiaryLoading() {
  return <Page title="Tagebuch" back={{ href: "/eintragen", name: "Eintragen" }} intro="Jeder Eintrag ist ein Tropfen. Farbe für Stimmung, Größe für Energie, Wellen für Stress. Nichts ist Pflicht."><Loading><Skeleton height={640} /></Loading></Page>;
}
