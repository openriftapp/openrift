import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import { bindEmailDeps } from "../../email.js";
import type { EmailDeps } from "../../email.js";
import { candidateCardsRepo } from "./repositories/candidate-cards.js";
import { cardSubmissionsRepo } from "./repositories/card-submissions.js";
import { ignoredCandidatesRepo } from "./repositories/ignored-candidates.js";
import { ingestRepo } from "./repositories/ingest.js";
import { submissionUploadsRepo } from "./repositories/submission-uploads.js";
import { workspaceBatchRepo } from "./repositories/workspace-batch.js";
import { workspaceQueueRepo } from "./repositories/workspace-queue.js";
import { workspaceRecordsRepo } from "./repositories/workspace-records.js";
import { notifyAdminsOfCardSubmission } from "./services/card-submission-notifications.js";
import {
  notifySubmitterOfCardAcceptance,
  notifySubmitterOfCardRejection,
} from "./services/card-submission-outcome-emails.js";

export interface CandidatesRepos {
  cardSubmissions: ReturnType<typeof cardSubmissionsRepo>;
  candidateCards: ReturnType<typeof candidateCardsRepo>;
  ignoredCandidates: ReturnType<typeof ignoredCandidatesRepo>;
  ingest: ReturnType<typeof ingestRepo>;
  submissionUploads: ReturnType<typeof submissionUploadsRepo>;
  workspaceBatch: ReturnType<typeof workspaceBatchRepo>;
  workspaceQueue: ReturnType<typeof workspaceQueueRepo>;
  workspaceRecords: ReturnType<typeof workspaceRecordsRepo>;
}

export interface CandidatesServices {
  notifyAdminsOfCardSubmission: typeof notifyAdminsOfCardSubmission;
  notifySubmitterOfCardAcceptance: typeof notifySubmitterOfCardAcceptance;
  notifySubmitterOfCardRejection: typeof notifySubmitterOfCardRejection;
}

export function createCandidatesRepos(db: Kysely<Database>): CandidatesRepos {
  return {
    cardSubmissions: cardSubmissionsRepo(db),
    candidateCards: candidateCardsRepo(db),
    ignoredCandidates: ignoredCandidatesRepo(db),
    ingest: ingestRepo(db),
    submissionUploads: submissionUploadsRepo(db),
    workspaceBatch: workspaceBatchRepo(db),
    workspaceQueue: workspaceQueueRepo(db),
    workspaceRecords: workspaceRecordsRepo(db),
  };
}

export function createCandidatesServices(emailDeps?: EmailDeps): CandidatesServices {
  return {
    notifyAdminsOfCardSubmission: bindEmailDeps(notifyAdminsOfCardSubmission, emailDeps),
    notifySubmitterOfCardAcceptance: bindEmailDeps(notifySubmitterOfCardAcceptance, emailDeps),
    notifySubmitterOfCardRejection: bindEmailDeps(notifySubmitterOfCardRejection, emailDeps),
  };
}
