import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import type { Repos } from "../../deps.js";
import { bindEmailDeps } from "../../email.js";
import type { EmailDeps } from "../../email.js";
import { metaInferencesRepo } from "./repositories/meta-inferences.js";
import { metaOverlaysRepo } from "./repositories/meta-overlays.js";
import { metaPlayerLinksRepo } from "./repositories/meta-player-links.js";
import { metaSubmissionsRepo } from "./repositories/meta-submissions.js";
import { metaRepo } from "./repositories/meta.js";
import { playloltcgEventsRepo } from "./repositories/playloltcg-events.js";
import { playloltcgResultsRepo } from "./repositories/playloltcg-results.js";
import { playriftboundEventsRepo } from "./repositories/playriftbound-events.js";
import { playriftboundResultsRepo } from "./repositories/playriftbound-results.js";
import { topdeckEventsRepo } from "./repositories/topdeck-events.js";
import { topdeckResultsRepo } from "./repositories/topdeck-results.js";
import { uvsgamesEventsRepo } from "./repositories/uvsgames-events.js";
import { uvsgamesResultsRepo } from "./repositories/uvsgames-results.js";
import { ingestMetaOverlays } from "./services/ingest-meta-overlays.js";
import {
  suggestMetaEventMatches,
  suggestMetaPlayerMatches,
} from "./services/meta-match-suggestions.js";
import { reopenMetaSubmission } from "./services/meta-overlay-ledger.js";
import {
  acceptMetaEventOverlay,
  acceptMetaPlayerOverlay,
  acceptMetaPlayerOverlays,
  applyMetaEventCorrection,
  rejectMetaOverlay,
} from "./services/meta-overlay-review.js";
import { promoteMetaEvent, promoteNewEvent } from "./services/meta-promote.js";
import { repromoteMetaEvents } from "./services/meta-repromote.js";
import { retierMetaEvents } from "./services/meta-retier.js";
import { notifyAdminsOfMetaSubmission } from "./services/meta-submission-notifications.js";
import { notifySubmitterOfMetaAcceptance } from "./services/meta-submission-thanks.js";
import { submitMetaDeck, submitMetaEventCorrection } from "./services/meta-submission.js";
import { runPlayriftboundImport } from "./services/meta-sync/playriftbound-import.js";
import { fetchUvsgamesEvent } from "./services/meta-sync/uvsgames-on-demand.js";
import { loadTournamentListTarget, sendTournamentLists } from "./services/meta-tournament-lists.js";

export interface MetaRepos {
  meta: ReturnType<typeof metaRepo<Repos>>;
  metaOverlays: ReturnType<typeof metaOverlaysRepo>;
  metaPlayerLinks: ReturnType<typeof metaPlayerLinksRepo>;
  uvsgamesEvents: ReturnType<typeof uvsgamesEventsRepo>;
  uvsgamesResults: ReturnType<typeof uvsgamesResultsRepo>;
  playloltcgEvents: ReturnType<typeof playloltcgEventsRepo>;
  playloltcgResults: ReturnType<typeof playloltcgResultsRepo>;
  topdeckEvents: ReturnType<typeof topdeckEventsRepo>;
  topdeckResults: ReturnType<typeof topdeckResultsRepo>;
  playriftboundEvents: ReturnType<typeof playriftboundEventsRepo>;
  playriftboundResults: ReturnType<typeof playriftboundResultsRepo>;
  metaSubmissions: ReturnType<typeof metaSubmissionsRepo>;
  metaInferences: ReturnType<typeof metaInferencesRepo>;
}

export interface MetaServices {
  ingestMetaOverlays: typeof ingestMetaOverlays;
  promoteMetaEvent: typeof promoteMetaEvent;
  promoteNewEvent: typeof promoteNewEvent;
  repromoteMetaEvents: typeof repromoteMetaEvents;
  retierMetaEvents: typeof retierMetaEvents;
  acceptMetaEventOverlay: typeof acceptMetaEventOverlay;
  acceptMetaPlayerOverlay: typeof acceptMetaPlayerOverlay;
  acceptMetaPlayerOverlays: typeof acceptMetaPlayerOverlays;
  applyMetaEventCorrection: typeof applyMetaEventCorrection;
  rejectMetaOverlay: typeof rejectMetaOverlay;
  reopenMetaSubmission: typeof reopenMetaSubmission;
  suggestMetaEventMatches: typeof suggestMetaEventMatches;
  suggestMetaPlayerMatches: typeof suggestMetaPlayerMatches;
  submitMetaDeck: typeof submitMetaDeck;
  submitMetaEventCorrection: typeof submitMetaEventCorrection;
  notifyAdminsOfMetaSubmission: typeof notifyAdminsOfMetaSubmission;
  notifySubmitterOfMetaAcceptance: typeof notifySubmitterOfMetaAcceptance;
  fetchUvsgamesEvent: typeof fetchUvsgamesEvent;
  runPlayriftboundImport: typeof runPlayriftboundImport;
  loadTournamentListTarget: typeof loadTournamentListTarget;
  sendTournamentLists: typeof sendTournamentLists;
}

export function createMetaRepos(
  db: Kysely<Database>,
  scopedRepos: (trx: Kysely<Database>) => Repos,
): MetaRepos {
  return {
    meta: metaRepo(db, scopedRepos),
    metaOverlays: metaOverlaysRepo(db),
    metaPlayerLinks: metaPlayerLinksRepo(db),
    uvsgamesEvents: uvsgamesEventsRepo(db),
    uvsgamesResults: uvsgamesResultsRepo(db),
    playloltcgEvents: playloltcgEventsRepo(db),
    playloltcgResults: playloltcgResultsRepo(db),
    topdeckEvents: topdeckEventsRepo(db),
    topdeckResults: topdeckResultsRepo(db),
    playriftboundEvents: playriftboundEventsRepo(db),
    playriftboundResults: playriftboundResultsRepo(db),
    metaSubmissions: metaSubmissionsRepo(db),
    metaInferences: metaInferencesRepo(db),
  };
}

export function createMetaServices(emailDeps?: EmailDeps): MetaServices {
  return {
    ingestMetaOverlays,
    promoteMetaEvent,
    promoteNewEvent,
    repromoteMetaEvents,
    retierMetaEvents,
    acceptMetaEventOverlay,
    acceptMetaPlayerOverlay,
    acceptMetaPlayerOverlays,
    applyMetaEventCorrection,
    rejectMetaOverlay,
    reopenMetaSubmission,
    suggestMetaEventMatches,
    suggestMetaPlayerMatches,
    submitMetaDeck,
    submitMetaEventCorrection,
    notifyAdminsOfMetaSubmission: bindEmailDeps(notifyAdminsOfMetaSubmission, emailDeps),
    notifySubmitterOfMetaAcceptance: bindEmailDeps(notifySubmitterOfMetaAcceptance, emailDeps),
    fetchUvsgamesEvent,
    runPlayriftboundImport,
    loadTournamentListTarget,
    sendTournamentLists,
  };
}
