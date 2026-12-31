import { PATH } from "../../../../../training/programme";
import { Loading, Page, Skeleton } from "../../../../../ui/bausteine";

export default function WorkoutLoading() {
  return <Page title="Workout" back={{ href: PATH, name: "Training" }}><Loading><Skeleton height={640} /></Loading></Page>;
}
