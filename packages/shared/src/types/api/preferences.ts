import type {
  completionScopePreferenceSchema,
  emailNotificationPreferenceSchema,
  userPreferencesResponseSchema,
} from "@openrift/shared/contracts/preferences";
import type { z } from "zod";

import { WellKnown } from "../../well-known.js";
import { ALL_MARKETPLACES } from "../pricing.js";
import type { Marketplace } from "../pricing.js";
import type { Currency } from "./trade-preferences.js";

export type Theme = "light" | "dark" | "auto";

/** Must stay in step with `locales` in apps/web/project.inlang/settings.json. */
export const DISPLAY_LOCALES = ["en", "de", "fr", "zh-Hans", "zh-Hant", "ko"] as const;

export type DisplayLocale = (typeof DISPLAY_LOCALES)[number];

/**
 * Orthogonal to Theme: Theme picks light/dark, Palette picks the variable set
 * inside it. Adding one needs a `[data-palette="X"]` block in index.css too.
 */
export type Palette = (typeof PALETTES)[number];

export const PALETTES = ["default", "minimal"] as const;

export type DefaultCardView = "cards" | "printings";

export type CompletionScopePreference = z.infer<typeof completionScopePreferenceSchema>;

type CompletionScopeKey = keyof CompletionScopePreference;

type ScopeKeyKind = "array" | "scalar";

/**
 * `satisfies` forces every field added to `completionScopeFields` to be
 * classified here before the build passes.
 */
const COMPLETION_SCOPE_KEY_KINDS = {
  sets: "array",
  languages: "array",
  domains: "array",
  types: "array",
  rarities: "array",
  finishes: "array",
  artVariants: "array",
  keywords: "array",
  tags: "array",
  customTags: "array",
  cardSizes: "array",
  setsExclude: "array",
  languagesExclude: "array",
  domainsExclude: "array",
  typesExclude: "array",
  raritiesExclude: "array",
  finishesExclude: "array",
  artVariantsExclude: "array",
  keywordsExclude: "array",
  tagsExclude: "array",
  customTagsExclude: "array",
  promos: "scalar",
  signed: "scalar",
  overnumbered: "scalar",
  banned: "scalar",
  errata: "scalar",
  standard: "scalar",
  keywordsPresence: "scalar",
  tagsPresence: "scalar",
  customTagsPresence: "scalar",
} as const satisfies Record<CompletionScopeKey, ScopeKeyKind>;

type ScopeKeysOfKind<K extends ScopeKeyKind> = {
  [P in CompletionScopeKey]: (typeof COMPLETION_SCOPE_KEY_KINDS)[P] extends K ? P : never;
}[CompletionScopeKey];

function scopeKeysOfKind<K extends ScopeKeyKind>(kind: K): readonly ScopeKeysOfKind<K>[] {
  const keys = Object.keys(COMPLETION_SCOPE_KEY_KINDS) as CompletionScopeKey[];
  return keys.filter((key) => COMPLETION_SCOPE_KEY_KINDS[key] === kind) as ScopeKeysOfKind<K>[];
}

export const COMPLETION_SCOPE_ARRAY_KEYS = scopeKeysOfKind("array");

export const COMPLETION_SCOPE_SCALAR_KEYS = scopeKeysOfKind("scalar");

/**
 * `emailNotifications`'s two channels default differently (digest off,
 * request on) via the read-side gates below, not the stored data.
 */
export type UserPreferencesResponse = z.infer<typeof userPreferencesResponseSchema>;

/** `instant` sends immediately; `Nmin` debounces a burst into one email N minutes after the last request. */
export const TRADE_REQUEST_EMAIL_CADENCES = ["instant", "5min", "15min", "30min", "60min"] as const;
export type TradeRequestEmailCadence = (typeof TRADE_REQUEST_EMAIL_CADENCES)[number];

export const TRADE_REQUEST_EMAIL_CADENCE_MINUTES: Record<TradeRequestEmailCadence, number> = {
  instant: 0,
  "5min": 5,
  "15min": 15,
  "30min": 30,
  "60min": 60,
};

export const DEFAULT_TRADE_REQUEST_EMAIL_CADENCE: TradeRequestEmailCadence = "5min";

/**
 * `tradeMatches`/`tradeRequests` are opt-in; `tradeStatus` is opt-out (on
 * unless `false`); `tradeRequestCadence` covers request and status emails.
 */
export type EmailNotificationPreference = z.infer<typeof emailNotificationPreferenceSchema>;

/** Pinned to the boolean opt-in keys, not `keyof EmailNotificationPreference`, so the cadence field stays out of the toggle path. */
export type EmailNotificationChannel =
  | "tradeMatches"
  | "tradeRequests"
  | "tradeStatus"
  | "cardSubmissions"
  | "metaSubmissions"
  | "storeClaims"
  | "storeRequests"
  | "storeStock"
  | "groupJoinRequests"
  | "groupApprovals"
  | "submissionAccepted";

/**
 * Must read naturally in "You'll no longer receive {label}." and
 * "Unsubscribe from {label}?"; shared across the unsubscribe page and email copy.
 */
export const EMAIL_NOTIFICATION_CHANNEL_LABELS: Record<EmailNotificationChannel, string> = {
  tradeMatches: "the daily match digest",
  tradeRequests: "trade-request emails",
  tradeStatus: "trade status updates",
  cardSubmissions: "card submission alerts",
  metaSubmissions: "meta deck submission alerts",
  storeClaims: "store claim alerts",
  storeRequests: "emails about requests to your store",
  storeStock: "emails about new cards at the stores of your groups",
  groupJoinRequests: "group join requests",
  groupApprovals: "group welcome emails",
  submissionAccepted: "emails about your reviewed submissions",
};

export function isTradeMatchDigestEnabled(prefs: EmailNotificationPreference | undefined): boolean {
  return prefs?.tradeMatches === true;
}

export function isTradeRequestEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.tradeRequests !== false;
}

export function isTradeStatusEmailEnabled(prefs: EmailNotificationPreference | undefined): boolean {
  return prefs?.tradeStatus !== false;
}

/** Default-off on purpose: promoting an admin must not auto-subscribe them to another admin's review mail. */
export function isCardSubmissionEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.cardSubmissions === true;
}

/** Opt-in like {@link isCardSubmissionEmailEnabled}, for the same reason. */
export function isMetaSubmissionEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.metaSubmissions === true;
}

/** Opt-in like {@link isCardSubmissionEmailEnabled}, for the same reason. */
export function isStoreClaimEmailEnabled(prefs: EmailNotificationPreference | undefined): boolean {
  return prefs?.storeClaims === true;
}

export function isStoreRequestEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.storeRequests !== false;
}

/** On unless switched off: the member opts in for each store, and this stops all of them at once. */
export function isStoreStockEmailEnabled(prefs: EmailNotificationPreference | undefined): boolean {
  return prefs?.storeStock !== false;
}

/** Default-on, unlike {@link isCardSubmissionEmailEnabled}: creating the group made you the addressee of the request. */
export function isGroupJoinRequestEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.groupJoinRequests !== false;
}

/** Default-on: the recipient is waiting on this answer; without it, approval is silent until their next visit. */
export function isGroupApprovalEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.groupApprovals !== false;
}

/** Default-on: the contributor asked for the change and is waiting to hear whether it landed. */
export function isSubmissionAcceptedEmailEnabled(
  prefs: EmailNotificationPreference | undefined,
): boolean {
  return prefs?.submissionAccepted !== false;
}

export function getTradeRequestEmailCadence(
  prefs: EmailNotificationPreference | undefined,
): TradeRequestEmailCadence {
  return prefs?.tradeRequestCadence ?? DEFAULT_TRADE_REQUEST_EMAIL_CADENCE;
}

export interface ResolvedPreferences {
  showImages: boolean;
  fancyFan: boolean;
  foilEffect: boolean;
  theme: Theme;
  palette: Palette;
  displayLocale: DisplayLocale;
  marketplaceOrder: [Marketplace, ...Marketplace[]];
  languages: string[];
  defaultCardView: DefaultCardView;
  defaultCurrency: Currency;
  topLevelFilters: string[];
  countExcludedCollections: boolean;
  playCircuit: string;
}

export const GLOBAL_CIRCUIT = "global";

/**
 * Excludes `theme`/`palette`: the theme store applies them before React
 * mounts, so they can't wait on this store's hydration.
 */
export const DISPLAY_PREFERENCE_KEYS = [
  "showImages",
  "fancyFan",
  "foilEffect",
  "marketplaceOrder",
  "languages",
  "defaultCardView",
  "defaultCurrency",
  "topLevelFilters",
  "countExcludedCollections",
  "playCircuit",
] as const satisfies readonly (keyof ResolvedPreferences)[];

export type DisplayPreferenceKey = (typeof DISPLAY_PREFERENCE_KEYS)[number];

export type DisplayPreferences = Pick<ResolvedPreferences, DisplayPreferenceKey>;

/** Null falls back to {@link PREFERENCE_DEFAULTS}. Persisted to localStorage and synced to the account. */
export type DisplayPreferenceOverrides = {
  [K in DisplayPreferenceKey]: ResolvedPreferences[K] | null;
};

export const PREFERENCE_DEFAULTS: ResolvedPreferences = {
  showImages: true,
  fancyFan: true,
  foilEffect: false,
  theme: "dark",
  palette: "default",
  displayLocale: "en",
  marketplaceOrder: [...ALL_MARKETPLACES],
  languages: [WellKnown.language.EN],
  defaultCardView: "cards",
  defaultCurrency: "EUR",
  topLevelFilters: [
    "languages",
    "sets",
    "domains",
    "rarities",
    "types",
    "superTypes",
    "variant",
    "promo",
    "stats",
  ],
  countExcludedCollections: false,
  playCircuit: GLOBAL_CIRCUIT,
};
