/**
 * The single implementation of "which live card and printing does this
 * candidate row point at?". Used by the batch provider ingest, the in-app
 * user-submission ingest, the relink pass, and the meta archive's promotion
 * and overlay ingest; the key and gate must not be duplicated elsewhere.
 */
import { normalizeNameForIdentity } from "@openrift/shared/card-name";
import { resolveFinish } from "@openrift/shared/printing-accept";

import type { CardNameIndex } from "../../../lib/card-names.js";
import { buildCardNameIndex, resolveCardIdByNorm } from "../../../lib/card-names.js";
import { buildPrintingLinkKey, buildSizedPrintingLinkKey } from "../../../lib/printing-link-key.js";
import { candidateAcceptKey } from "../lib/candidate-printing-accept.js";
import type { ingestRepo } from "../repositories/ingest.js";

/** Live catalog lookups the candidate link resolution reads. */
export interface CandidateLinkIndex extends CardNameIndex {
  printingIdByKey: Map<string, string>;
  printingIdBySizedKey: Map<string, string>;
  printingIdsByKey: Map<string, Set<string>>;
  printingIdsBySizedKey: Map<string, Set<string>>;
  printingIdsByFaceId: Map<string, Set<string>>;
  /**
   * `"<provider>:<externalId>:<finish>"` to the manually pinned live printing id.
   */
  printingIdByOverrideKey: Map<string, string>;
}

interface CardNameSources {
  cardNorms: readonly { id: string; normName: string }[];
  aliases: readonly { cardId: string; normName: string }[];
}

interface CandidateLinkSources extends CardNameSources {
  printings: readonly {
    id: string;
    faceId?: string;
    cardId: string;
    shortCode: string;
    finish: string;
    markerSlugs: string[];
    language: string;
    size: string;
  }[];
  linkOverrides: readonly {
    externalId: string;
    finish: string;
    provider: string;
    printingId: string;
  }[];
}

export type CardNameRepo = Pick<
  ReturnType<typeof ingestRepo>,
  "allCardNorms" | "allCardNameAliases"
>;

export type CandidateLinkRepo = CardNameRepo &
  Pick<ReturnType<typeof ingestRepo>, "allPrintingKeys" | "allPrintingLinkOverrides">;

function cardScoped(cardId: string, key: string): string {
  return `${cardId}|${key}`;
}

/** A side shared by several printings leaves its key unlinked: the candidate could be any of them. */
function printingIdsByUniqueKey(
  printings: CandidateLinkSources["printings"],
  keyOf: (printing: CandidateLinkSources["printings"][number]) => string,
): Map<string, string> {
  const idsByKey = Map.groupBy(printings, keyOf);
  const unique = new Map<string, string>();
  for (const [key, matches] of idsByKey) {
    const [first, ...rest] = new Set(matches.map((printing) => printing.id));
    if (first !== undefined && rest.length === 0) {
      unique.set(key, first);
    }
  }
  return unique;
}

function printingIdSets(
  printings: CandidateLinkSources["printings"],
  keyOf: (printing: CandidateLinkSources["printings"][number]) => string | undefined,
): Map<string, Set<string>> {
  const sets = new Map<string, Set<string>>();
  for (const printing of printings) {
    const key = keyOf(printing);
    if (key !== undefined) {
      sets.set(key, (sets.get(key) ?? new Set()).add(printing.id));
    }
  }
  return sets;
}

function sidesUnderEveryCard(
  printings: CandidateLinkSources["printings"],
): CandidateLinkSources["printings"] {
  return [...Map.groupBy(printings, (side) => side.id).values()].flatMap((sides) =>
    [...new Set(sides.map((side) => side.cardId))].flatMap((cardId) =>
      sides.map((side) => ({ ...side, cardId })),
    ),
  );
}

export function buildCandidateLinkIndex(sources: CandidateLinkSources): CandidateLinkIndex {
  const sides = sidesUnderEveryCard(sources.printings);
  return {
    ...buildCardNameIndex(sources),
    printingIdByKey: printingIdsByUniqueKey(sides, (p) =>
      cardScoped(p.cardId, buildPrintingLinkKey(p)),
    ),
    printingIdBySizedKey: printingIdsByUniqueKey(sides, (p) =>
      cardScoped(p.cardId, buildSizedPrintingLinkKey(p)),
    ),
    printingIdsByKey: printingIdSets(sides, (p) => cardScoped(p.cardId, buildPrintingLinkKey(p))),
    printingIdsBySizedKey: printingIdSets(sides, (p) =>
      cardScoped(p.cardId, buildSizedPrintingLinkKey(p)),
    ),
    printingIdsByFaceId: printingIdSets(sources.printings, (p) => p.faceId),
    printingIdByOverrideKey: new Map(
      sources.linkOverrides.map((r) => [`${r.provider}:${r.externalId}:${r.finish}`, r.printingId]),
    ),
  };
}

export async function loadCardNameIndex(repo: CardNameRepo): Promise<CardNameIndex> {
  const [cardNorms, aliases] = await Promise.all([repo.allCardNorms(), repo.allCardNameAliases()]);
  return buildCardNameIndex({ cardNorms, aliases });
}

export async function loadCandidateLinkIndex(repo: CandidateLinkRepo): Promise<CandidateLinkIndex> {
  const [cardNorms, aliases, printings, linkOverrides] = await Promise.all([
    repo.allCardNorms(),
    repo.allCardNameAliases(),
    repo.allPrintingKeys(),
    repo.allPrintingLinkOverrides(),
  ]);
  return buildCandidateLinkIndex({ cardNorms, aliases, printings, linkOverrides });
}

export function resolveCardIdByName(index: CardNameIndex, name: string): string | null {
  return resolveCardIdByNorm(index, normalizeNameForIdentity(name));
}

export function resolvePrintingLink(
  index: CandidateLinkIndex,
  candidate: {
    /** The candidate card's source provider, scoping which pins apply. */
    provider: string;
    externalId: string;
    shortCode: string;
    finish: string | null;
    rarity: string | null;
    markerSlugs: readonly string[];
    language: string | null;
    size?: string | null;
    cardId: string | null;
    pairedFaceId?: string | null;
    /** Trusted as-is: the caller must verify it belongs to the linked card. */
    claimedPrintingId?: string | null;
  },
): string | null {
  const override = index.printingIdByOverrideKey.get(
    `${candidate.provider}:${candidate.externalId}:${candidate.finish ?? ""}`,
  );
  if (override) {
    return override;
  }
  if (candidate.claimedPrintingId) {
    return candidate.claimedPrintingId;
  }
  const finish = resolveFinish(candidate.finish, candidate.rarity);
  if (candidate.cardId === null || !finish) {
    return null;
  }
  const identity = {
    shortCode: candidate.shortCode,
    finish,
    markerSlugs: candidate.markerSlugs,
    language: candidate.language,
    size: candidate.size ?? null,
  };
  if (candidate.pairedFaceId) {
    const withPaired = index.printingIdsByFaceId.get(candidate.pairedFaceId) ?? new Set<string>();
    const pairsUnder = (ids?: Set<string>) => [...(ids ?? [])].filter((id) => withPaired.has(id));
    const sizedPairs = pairsUnder(
      index.printingIdsBySizedKey.get(
        cardScoped(candidate.cardId, buildSizedPrintingLinkKey(identity)),
      ),
    );
    const pairs =
      sizedPairs.length > 0 || identity.size !== null
        ? sizedPairs
        : pairsUnder(
            index.printingIdsByKey.get(
              cardScoped(candidate.cardId, buildPrintingLinkKey(identity)),
            ),
          );
    return pairs.length === 1 ? (pairs[0] ?? null) : null;
  }
  const sized = index.printingIdBySizedKey.get(
    cardScoped(candidate.cardId, buildSizedPrintingLinkKey(identity)),
  );
  if (sized !== undefined || identity.size !== null) {
    return sized ?? null;
  }
  return (
    index.printingIdByKey.get(cardScoped(candidate.cardId, buildPrintingLinkKey(identity))) ?? null
  );
}

export function isPinnedLink(
  index: CandidateLinkIndex,
  candidate: { provider: string; externalId: string; finish: string | null },
): boolean {
  return index.printingIdByOverrideKey.has(
    `${candidate.provider}:${candidate.externalId}:${candidate.finish ?? ""}`,
  );
}

export type LinkIdentity = Parameters<typeof candidateAcceptKey>[0];

export function linkIdentityChanged(before: LinkIdentity, after: LinkIdentity): boolean {
  return candidateAcceptKey(before) !== candidateAcceptKey(after);
}
