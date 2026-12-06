import { runReportedMutation } from "@/lib/run-reported-mutation";

type PairedFaceWrite = (input: { printingId: string; faceId: string }) => Promise<unknown>;

export type ReplacePairedFaceOutcome = "replaced" | "unchanged" | "restored" | "lost";

/** The API refuses a second face while one is set, so the old face goes first
 *  and is set again when the new one is refused. */
export async function replacePairedFace({
  remove,
  set,
  printingId,
  oldFaceId,
  newFaceId,
}: {
  remove: PairedFaceWrite;
  set: PairedFaceWrite;
  printingId: string;
  oldFaceId: string;
  newFaceId: string;
}): Promise<ReplacePairedFaceOutcome> {
  if (!(await runReportedMutation(() => remove({ printingId, faceId: oldFaceId })))) {
    return "unchanged";
  }
  if (await runReportedMutation(() => set({ printingId, faceId: newFaceId }))) {
    return "replaced";
  }
  return (await runReportedMutation(() => set({ printingId, faceId: oldFaceId })))
    ? "restored"
    : "lost";
}
