import type { AdminEventsTable } from "./tables/admin-events.js";
import type {
  AccountsTable,
  AdminGrantsTable,
  AdminsTable,
  ApiKeysTable,
  SessionsTable,
  UsersTable,
  VerificationsTable,
} from "./tables/auth.js";
import type { BoardStatesTable } from "./tables/board-states.js";
import type {
  CandidateCardsTable,
  CandidateFingerprintFailuresTable,
  CandidatePrintingsTable,
  CardSubmissionsTable,
  IgnoredCandidateCardsTable,
  IgnoredCandidatePrintingsTable,
  PrintingLinkOverridesTable,
  SubmissionUploadsTable,
} from "./tables/candidates.js";
import type {
  CardBansTable,
  CircuitsTable,
  FormatSetsTable,
  CardCardTypesTable,
  CardCustomTagsTable,
  CardDomainsTable,
  CardErrataTable,
  ErrataAnnouncementsTable,
  CardNameAliasesTable,
  CardSuperTypesTable,
  CardTokensTable,
  CardsTable,
  CatalogVersionsTable,
  CustomTagCategoriesTable,
  CustomTagsTable,
  DistributionChannelsTable,
  BanFormatsTable,
  ImageFilesTable,
  ImageRehostFailuresTable,
  KeywordTranslationsTable,
  KeywordsTable,
  LanguagesTable,
  MarkersTable,
  PrintingCitationsTable,
  PrintingDistributionChannelsTable,
  PrintingEventsTable,
  FaceImagesTable,
  FacesTable,
  PrintingsTable,
  RuleVersionsTable,
  RulesTable,
  SetReleasesTable,
  SetsTable,
  TagCategoriesTable,
  TagDefinitionsTable,
  TagTranslationsTable,
} from "./tables/catalog.js";
import type {
  CollectionDeckbuildingPrefsTable,
  CollectionEventsTable,
  CollectionSidebarPrefsTable,
  CollectionsTable,
  CopiesTable,
  CopyDeletionSweepTable,
  CopyDeletionsTable,
} from "./tables/collections.js";
import type {
  DeckCardsTable,
  DeckFamiliesTable,
  DeckFolderEntriesTable,
  DeckFoldersTable,
  DeckMatchupPlansTable,
  DeckMatchupSwapsTable,
  DeckPlansTable,
  DecksTable,
} from "./tables/decks.js";
import type {
  FriendGroupCalendarFeedsTable,
  FriendGroupCollectionSharesTable,
  FriendGroupDiscordLinksTable,
  FriendGroupInvitesTable,
  FriendGroupListSharesTable,
  FriendGroupMemberContactsTable,
  FriendGroupMembersTable,
  FriendGroupShopsTable,
  FriendGroupStoreOffersTable,
  FriendGroupsTable,
  UserContactMethodsTable,
} from "./tables/friend-groups.js";
import type { ListEntriesTable, ListsTable } from "./tables/lists.js";
import type { LoanCopiesTable, LoansTable } from "./tables/loans.js";
import type {
  MarketplaceGroupsTable,
  MarketplaceIgnoredProductsTable,
  MarketplaceIgnoredVariantsTable,
  MarketplaceProductCardOverridesTable,
  MarketplaceProductPricesTable,
  MarketplaceProductVariantsTable,
  MarketplaceProductsTable,
  ProductPrintingsTable,
  ProductsTable,
} from "./tables/marketplace.js";
import type {
  IgnoredMetaSourceEventsTable,
  IgnoredMetaSourcePlayersTable,
  MetaHeldSourceEventsTable,
  PlayloltcgDecklistCardsTable,
  PlayloltcgDecklistsTable,
  PlayloltcgEventChecksTable,
  PlayloltcgEventStandingsTable,
  PlayloltcgEventsTable,
  PlayloltcgShopsTable,
  PlayriftboundEventChecksTable,
  PlayriftboundEventMatchesTable,
  PlayriftboundEventPhasesTable,
  PlayriftboundEventStandingsTable,
  PlayriftboundEventsTable,
  PlayriftboundOrganizersTable,
  TopdeckDecklistCardsTable,
  TopdeckDecklistsTable,
  TopdeckEventStandingsTable,
  TopdeckEventsTable,
  UvsgamesDecklistCardsTable,
  UvsgamesDecklistsTable,
  UvsgamesEventChecksTable,
  UvsgamesEventMatchesTable,
  UvsgamesEventPhasesTable,
  UvsgamesEventStandingsTable,
  UvsgamesEventTemplatesTable,
  UvsgamesEventsTable,
  UvsgamesFormatMappingsTable,
  UvsgamesIdProbesTable,
  UvsgamesPlayersTable,
  UvsgamesStoresTable,
} from "./tables/meta-sources.js";
import type {
  MetaCreditsTable,
  MetaDeckInferenceNeighboursTable,
  MetaDeckInferencesTable,
  MetaEventMatchesTable,
  MetaEventOverlayMatchesTable,
  MetaEventOverlayPhasesTable,
  MetaEventOverlaysTable,
  MetaEventPhasesTable,
  MetaEventPlayerOverlayCardsTable,
  MetaEventPlayerOverlaysTable,
  MetaEventPlayersTable,
  MetaEventSourcesTable,
  MetaEventsTable,
  MetaPlayerLinksTable,
  MetaSubmissionsTable,
  MetaSyncSettingsTable,
} from "./tables/meta.js";
import type { OrganizationMembersTable, OrganizationsTable } from "./tables/organizations.js";
import type {
  ArtVariantsTable,
  CardSizesTable,
  CardTypesTable,
  ConditionsTable,
  DeckFormatsTable,
  DeckZonesTable,
  DomainsTable,
  FinishesTable,
  GradersTable,
  RaritiesTable,
  SuperTypesTable,
} from "./tables/reference.js";
import type {
  FeatureFlagsTable,
  JobRunsTable,
  JobSchedulesTable,
  ProviderSettingsTable,
  ScanIndexTable,
  ScanReportsTable,
  SiteSettingsTable,
  UserFeatureFlagsTable,
  UserPreferencesTable,
} from "./tables/settings.js";
import type { OverlayChannelsTable, StagePresetsTable, TierListsTable } from "./tables/stage.js";
import type {
  MetaEventStoresView,
  StoreAccountsTable,
  StoreMemberChoicesTable,
  StoreUsageTable,
  StoreClaimsTable,
  StoreDistinctionsTable,
  StoreProfilesTable,
  StoreSlugRedirectsTable,
  StoresTable,
} from "./tables/stores.js";
import type {
  DeckCheckEntriesTable,
  DeckCheckEntryCardsTable,
  DeckCheckKeysTable,
  PodByesTable,
  PodMembersTable,
  PodRoundsTable,
  PodsTable,
  TournamentGroupsTable,
  TournamentLegendMetaSharesTable,
  TournamentParticipantsTable,
  TournamentStaffTable,
  TournamentTeamsTable,
  TournamentsTable,
} from "./tables/tournaments.js";
import type {
  CardTradeCopiesTable,
  CardTradeRequestedCopiesTable,
  CardTradesTable,
  CardTradeSettlementRequestsTable,
  TradeSuggestionDismissalsTable,
} from "./tables/trades.js";
import type {
  MvCardAggregatesView,
  MvDailyPrintingPricesView,
  MvLatestPrintingPricesView,
  MvPrintingFoilTwinsView,
  PrintingSidesOrderedView,
  PublicImageFilesView,
} from "./tables/views.js";

export interface Database {
  sets: SetsTable;
  setReleases: SetReleasesTable;
  cards: CardsTable;
  cardErrata: CardErrataTable;
  errataAnnouncements: ErrataAnnouncementsTable;
  printings: PrintingsTable;
  faces: FacesTable;

  marketplaceGroups: MarketplaceGroupsTable;
  marketplaceProducts: MarketplaceProductsTable;
  marketplaceProductVariants: MarketplaceProductVariantsTable;
  marketplaceProductPrices: MarketplaceProductPricesTable;
  marketplaceIgnoredProducts: MarketplaceIgnoredProductsTable;
  marketplaceIgnoredVariants: MarketplaceIgnoredVariantsTable;
  marketplaceProductCardOverrides: MarketplaceProductCardOverridesTable;

  admins: AdminsTable;
  adminGrants: AdminGrantsTable;

  users: UsersTable;
  sessions: SessionsTable;
  accounts: AccountsTable;
  verifications: VerificationsTable;
  apiKeys: ApiKeysTable;

  collections: CollectionsTable;
  copies: CopiesTable;
  copyDeletions: CopyDeletionsTable;
  copyDeletionSweep: CopyDeletionSweepTable;
  collectionDeckbuildingPrefs: CollectionDeckbuildingPrefsTable;
  collectionSidebarPrefs: CollectionSidebarPrefsTable;
  collectionEvents: CollectionEventsTable;

  adminEvents: AdminEventsTable;
  decks: DecksTable;
  deckCards: DeckCardsTable;
  deckPlans: DeckPlansTable;
  deckMatchupPlans: DeckMatchupPlansTable;
  deckMatchupSwaps: DeckMatchupSwapsTable;
  deckFamilies: DeckFamiliesTable;

  deckFolders: DeckFoldersTable;
  deckFolderEntries: DeckFolderEntriesTable;

  uvsgamesEvents: UvsgamesEventsTable;
  uvsgamesEventTemplates: UvsgamesEventTemplatesTable;
  uvsgamesFormatMappings: UvsgamesFormatMappingsTable;
  uvsgamesStores: UvsgamesStoresTable;
  uvsgamesPlayers: UvsgamesPlayersTable;
  uvsgamesIdProbes: UvsgamesIdProbesTable;
  uvsgamesEventChecks: UvsgamesEventChecksTable;
  uvsgamesEventStandings: UvsgamesEventStandingsTable;
  uvsgamesEventPhases: UvsgamesEventPhasesTable;
  uvsgamesEventMatches: UvsgamesEventMatchesTable;
  uvsgamesDecklists: UvsgamesDecklistsTable;
  uvsgamesDecklistCards: UvsgamesDecklistCardsTable;
  playloltcgShops: PlayloltcgShopsTable;
  playloltcgEvents: PlayloltcgEventsTable;
  playloltcgEventChecks: PlayloltcgEventChecksTable;
  playloltcgEventStandings: PlayloltcgEventStandingsTable;
  playloltcgDecklists: PlayloltcgDecklistsTable;
  playloltcgDecklistCards: PlayloltcgDecklistCardsTable;
  topdeckEvents: TopdeckEventsTable;
  topdeckEventStandings: TopdeckEventStandingsTable;
  topdeckDecklists: TopdeckDecklistsTable;
  topdeckDecklistCards: TopdeckDecklistCardsTable;
  playriftboundOrganizers: PlayriftboundOrganizersTable;
  playriftboundEvents: PlayriftboundEventsTable;
  playriftboundEventChecks: PlayriftboundEventChecksTable;
  playriftboundEventStandings: PlayriftboundEventStandingsTable;
  playriftboundEventPhases: PlayriftboundEventPhasesTable;
  playriftboundEventMatches: PlayriftboundEventMatchesTable;
  metaSyncSettings: MetaSyncSettingsTable;
  metaEvents: MetaEventsTable;
  metaEventPlayers: MetaEventPlayersTable;
  metaEventMatches: MetaEventMatchesTable;
  metaEventPhases: MetaEventPhasesTable;
  metaEventOverlays: MetaEventOverlaysTable;
  metaEventPlayerOverlays: MetaEventPlayerOverlaysTable;
  metaEventPlayerOverlayCards: MetaEventPlayerOverlayCardsTable;
  metaEventOverlayPhases: MetaEventOverlayPhasesTable;
  metaEventOverlayMatches: MetaEventOverlayMatchesTable;
  ignoredMetaSourceEvents: IgnoredMetaSourceEventsTable;
  ignoredMetaSourcePlayers: IgnoredMetaSourcePlayersTable;
  metaHeldSourceEvents: MetaHeldSourceEventsTable;
  metaEventSources: MetaEventSourcesTable;
  metaPlayerLinks: MetaPlayerLinksTable;
  metaCredits: MetaCreditsTable;
  metaSubmissions: MetaSubmissionsTable;
  metaDeckInferences: MetaDeckInferencesTable;
  metaDeckInferenceNeighbours: MetaDeckInferenceNeighboursTable;

  tierLists: TierListsTable;

  boardStates: BoardStatesTable;

  overlayChannels: OverlayChannelsTable;

  stagePresets: StagePresetsTable;

  lists: ListsTable;
  listEntries: ListEntriesTable;

  friendGroups: FriendGroupsTable;
  friendGroupMembers: FriendGroupMembersTable;
  friendGroupInvites: FriendGroupInvitesTable;
  friendGroupDiscordLinks: FriendGroupDiscordLinksTable;
  friendGroupListShares: FriendGroupListSharesTable;
  friendGroupCollectionShares: FriendGroupCollectionSharesTable;
  friendGroupShops: FriendGroupShopsTable;
  friendGroupStoreOffers: FriendGroupStoreOffersTable;
  friendGroupCalendarFeeds: FriendGroupCalendarFeedsTable;

  userContactMethods: UserContactMethodsTable;
  friendGroupMemberContacts: FriendGroupMemberContactsTable;

  stores: StoresTable;
  storeAccounts: StoreAccountsTable;
  storeMemberChoices: StoreMemberChoicesTable;
  storeUsage: StoreUsageTable;
  storeClaims: StoreClaimsTable;
  storeDistinctions: StoreDistinctionsTable;
  storeProfiles: StoreProfilesTable;
  storeSlugRedirects: StoreSlugRedirectsTable;
  metaEventStores: MetaEventStoresView;

  organizations: OrganizationsTable;
  organizationMembers: OrganizationMembersTable;

  tournaments: TournamentsTable;
  tournamentStaff: TournamentStaffTable;
  tournamentParticipants: TournamentParticipantsTable;
  tournamentTeams: TournamentTeamsTable;
  tournamentGroups: TournamentGroupsTable;
  tournamentLegendMetaShares: TournamentLegendMetaSharesTable;
  podRounds: PodRoundsTable;
  pods: PodsTable;
  podMembers: PodMembersTable;
  podByes: PodByesTable;

  cardTrades: CardTradesTable;
  cardTradeCopies: CardTradeCopiesTable;
  cardTradeRequestedCopies: CardTradeRequestedCopiesTable;
  cardTradeSettlementRequests: CardTradeSettlementRequestsTable;
  tradeSuggestionDismissals: TradeSuggestionDismissalsTable;

  loans: LoansTable;
  loanCopies: LoanCopiesTable;

  deckCheckEntries: DeckCheckEntriesTable;
  deckCheckEntryCards: DeckCheckEntryCardsTable;
  deckCheckKeys: DeckCheckKeysTable;

  candidateCards: CandidateCardsTable;
  candidatePrintings: CandidatePrintingsTable;
  candidateFingerprintFailures: CandidateFingerprintFailuresTable;
  cardNameAliases: CardNameAliasesTable;

  ignoredCandidateCards: IgnoredCandidateCardsTable;
  ignoredCandidatePrintings: IgnoredCandidatePrintingsTable;

  cardSubmissions: CardSubmissionsTable;
  submissionUploads: SubmissionUploadsTable;
  scanReports: ScanReportsTable;

  printingLinkOverrides: PrintingLinkOverridesTable;

  imageFiles: ImageFilesTable;
  faceImages: FaceImagesTable;
  imageRehostFailures: ImageRehostFailuresTable;
  publicImageFiles: PublicImageFilesView;

  languages: LanguagesTable;

  markers: MarkersTable;
  distributionChannels: DistributionChannelsTable;
  printingDistributionChannels: PrintingDistributionChannelsTable;

  printingCitations: PrintingCitationsTable;

  customTagCategories: CustomTagCategoriesTable;
  customTags: CustomTagsTable;
  cardCustomTags: CardCustomTagsTable;

  tagCategories: TagCategoriesTable;
  tagDefinitions: TagDefinitionsTable;
  tagTranslations: TagTranslationsTable;

  products: ProductsTable;
  productPrintings: ProductPrintingsTable;

  providerSettings: ProviderSettingsTable;

  featureFlags: FeatureFlagsTable;

  userFeatureFlags: UserFeatureFlagsTable;

  keywords: KeywordsTable;

  keywordTranslations: KeywordTranslationsTable;

  siteSettings: SiteSettingsTable;

  userPreferences: UserPreferencesTable;

  banFormats: BanFormatsTable;

  cardBans: CardBansTable;

  circuits: CircuitsTable;

  formatSets: FormatSetsTable;

  ruleVersions: RuleVersionsTable;
  rules: RulesTable;

  cardTypes: CardTypesTable;
  rarities: RaritiesTable;
  domains: DomainsTable;
  superTypes: SuperTypesTable;
  finishes: FinishesTable;
  artVariants: ArtVariantsTable;
  cardSizes: CardSizesTable;
  deckFormats: DeckFormatsTable;
  deckZones: DeckZonesTable;
  conditions: ConditionsTable;
  graders: GradersTable;

  cardDomains: CardDomainsTable;
  cardSuperTypes: CardSuperTypesTable;
  cardCardTypes: CardCardTypesTable;
  cardTokens: CardTokensTable;
  catalogVersions: CatalogVersionsTable;

  printingEvents: PrintingEventsTable;

  jobRuns: JobRunsTable;
  jobSchedules: JobSchedulesTable;

  scanIndex: ScanIndexTable;

  mvLatestPrintingPrices: MvLatestPrintingPricesView;
  mvDailyPrintingPrices: MvDailyPrintingPricesView;
  mvCardAggregates: MvCardAggregatesView;
  mvPrintingFoilTwins: MvPrintingFoilTwinsView;

  printingSidesOrdered: PrintingSidesOrderedView;
}
