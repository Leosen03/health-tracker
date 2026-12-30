import { Loading } from "../../../ui/bausteine";
import { TrendsView } from "./ansicht";

export default function TrendsLoading() {
  return <TrendsView><Loading>{null}</Loading></TrendsView>;
}
