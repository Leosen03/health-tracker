import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function DiaryLoading() {
  return <Page tab="/tagebuch" intro="Jeder Tag ist ein Tropfen: Farbe für Stimmung, Größe für Energie, Wellen für Stress. Nichts ist Pflicht, und alles speichert von selbst."><Loading><Skeleton height={640} /></Loading></Page>;
}
