import type { MetaEventTier } from "@openrift/shared/types/enums";

/**
 * `uvsgames_event_templates.tier` sets a floor {@link classifyMetaEventTier}
 * can raise but never lower.
 */

/** Order matters: side-event patterns (Pre-RQ, Regional Rebound) must claim their names before the premier/local needles do. */
const SUGGESTION_RULES: readonly { pattern: RegExp; tier: MetaEventTier }[] = [
  { pattern: /pre-?regional|pre-?rq|regional rebound|super nexus night/u, tier: "competitive" },
  {
    pattern: /regional (?:qualifier|championship)|national championship|world championship/u,
    tier: "premier",
  },
  { pattern: /showdown|city challenge|\b10k\b|invitational/u, tier: "competitive" },
  {
    pattern: /skirmish|nexus night|open play|learn[ -]?to[ -]?play|league night/u,
    tier: "local",
  },
];

/** Never stored and never classifies an event on its own; a human confirms it into the mapping. */
export function suggestTierForTemplateName(name: string | null): MetaEventTier | null {
  if (name === null) {
    return null;
  }
  const haystack = name.toLowerCase();
  for (const rule of SUGGESTION_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.tier;
    }
  }
  return null;
}

/** Most competitive first, so the lower number wins a comparison. */
const TIER_RANK: Record<MetaEventTier, number> = { premier: 0, competitive: 1, local: 2 };

/** Raises the mapped template tier to `competitive` when the field is large enough; size alone never reaches `premier`. */
export function classifyMetaEventTier(
  event: {
    templateTier?: MetaEventTier | null;
    playerCount?: number | null;
  },
  competitivePlayerFloor: number,
): MetaEventTier {
  const bySize = (event.playerCount ?? 0) >= competitivePlayerFloor ? "competitive" : "local";
  const mapped = event.templateTier ?? "local";
  return TIER_RANK[mapped] <= TIER_RANK[bySize] ? mapped : bySize;
}
