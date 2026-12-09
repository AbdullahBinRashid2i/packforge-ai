import { notFound } from "next/navigation";
import VarietyContactSheet from "../../../components/VarietyContactSheet";

export default function DevVarietyPage() {
  // Never reachable in production
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  return <VarietyContactSheet />;
}
