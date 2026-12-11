import { TaskIcon, type TaskIconKey } from "@/components/site/BenchArt";
import { offerJobTypeDrawing, type JobDrawingKind } from "@/lib/jobDrawings";
import type { OfferJobType } from "@/lib/pilotOffers";

/**
 * Bench's six job icons (2026-12-11) stand for every kind of job on a deployment company's pages: each kind gets the
 * icon nearest to it (Bench itself draws Cleaning with the moving-totes icon). Decoration only: the kind is always said in
 * words beside it.
 */
const ICON_OF: Readonly<Record<JobDrawingKind, TaskIconKey>> = {
  palletizing: "stack-cases", depalletizing: "stack-cases", unloading: "stack-cases",
  case_packing: "pack-orders", kitting: "pack-orders", labeling: "pack-orders", machine_tending: "pack-orders", assembly: "pack-orders",
  welding: "pack-orders", painting: "pack-orders", finishing: "pack-orders", other: "pack-orders",
  laundry_folding: "fold-towels",
  food_handling: "portion-food", dish_handling: "portion-food", harvesting: "portion-food",
  transport: "move-totes", floor_delivery: "move-totes", shelf_stocking: "move-totes", cleaning: "move-totes",
  pick_and_place: "sort-items", bin_picking: "sort-items", sorting: "sort-items", inspection: "sort-items", lab_samples: "sort-items",
};

export const taskIconOf = (kind: JobDrawingKind): TaskIconKey => ICON_OF[kind] ?? "pack-orders";

/** A kind of job's Bench icon, 32 px by default (`bench-task`), named by its picture (`bench-task-stack-cases`). */
export function JobKindIcon({ kind, className }: { kind: JobDrawingKind; className?: string }) {
  const key = taskIconOf(kind);
  return <TaskIcon kind={key} className={`bench-task bench-task-${key}${className ? ` ${className}` : ""}`} />;
}

/** The icon for a kind of job a deployment offer names (the offer form's tiles). */
export function OfferKindIcon({ kind, className }: { kind: OfferJobType; className?: string }) {
  return <JobKindIcon kind={offerJobTypeDrawing(kind)} className={className} />;
}
