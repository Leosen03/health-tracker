import { Loading, Page, Skeleton } from "../../../ui/bausteine";

export default function ExerciseLoading() {
  return <Page tab="/eintragen/atemuebung" intro="Ein paar ruhige Minuten. Lass die Seite offen, dann stehen sie am Ende im Tagebuch."><Loading><Skeleton height={480} /></Loading></Page>;
}
