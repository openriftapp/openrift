import { errorMessage } from "@openrift/shared/strings";

import { record, recordCapped } from "../../../../lib/json-coerce.js";
import { shiftDays } from "../../lib/meta-durations.js";
import type { PlayriftboundOrganizerContact } from "../../lib/playriftbound-catalog.js";
import { projectOrganizerContact } from "../../lib/playriftbound-catalog.js";
import { clock } from "./deps.js";
import {
  isRunStopping,
  PlayriftboundBlockedError,
  PlayriftboundUnavailableError,
} from "./playriftbound-client.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import { RunDeadlineError } from "./source-http.js";

const CONTACT_QUERY = "OrganizerSummary";
const CONTACT_REFRESH_DAYS = 90;
const CONTACT_RETRY_DAYS = 7;
const CONTACT_READS_PER_RUN = 1000;
const MAX_FAILURES_IN_A_ROW = 5;

export interface OrganizerContactReads {
  read: number;
  /** Set only for a block; a refused contact query does not stop the source's other jobs. */
  block: PlayriftboundBlockedError | null;
}

async function readContact(
  deps: PlayriftboundSyncDeps,
  id: string,
): Promise<PlayriftboundOrganizerContact> {
  const data = await deps.client.query<unknown>(CONTACT_QUERY, { id });
  const contact = projectOrganizerContact(record(data)?.organizerSummary, id);
  if (contact === null) {
    throw new Error("the source returned no organizer");
  }
  return contact;
}

/** Must be the last use of the client in a run: a refused query makes it refuse every later call. */
export async function readOrganizerContacts(
  deps: PlayriftboundSyncDeps,
  errors: string[],
  mayContinue: () => boolean,
): Promise<OrganizerContactReads> {
  const repo = deps.repos.playriftboundEvents;
  const ids = await repo.organizersDueForContact(clock(deps), CONTACT_READS_PER_RUN);
  const result: OrganizerContactReads = { read: 0, block: null };
  let failuresInARow = 0;
  for (const id of ids) {
    if (!mayContinue() || failuresInARow >= MAX_FAILURES_IN_A_ROW) {
      break;
    }
    let contact;
    try {
      contact = await readContact(deps, id);
    } catch (error) {
      if (error instanceof RunDeadlineError) {
        break;
      }
      recordCapped(errors, [`Organizer ${id} contact: ${errorMessage(error)}`]);
      if (error instanceof PlayriftboundBlockedError) {
        result.block = error;
        break;
      }
      if (error instanceof PlayriftboundUnavailableError) {
        break;
      }
      // Without the deferral, organizers that always fail would stay at the head of the queue.
      await repo.deferOrganizerContact(id, shiftDays(clock(deps), CONTACT_RETRY_DAYS));
      if (isRunStopping(error)) {
        break;
      }
      failuresInARow++;
      continue;
    }
    await repo.setOrganizerContact(id, contact, shiftDays(clock(deps), CONTACT_REFRESH_DAYS));
    result.read++;
    failuresInARow = 0;
  }
  return result;
}
