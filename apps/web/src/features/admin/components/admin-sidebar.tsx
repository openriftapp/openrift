import { Link, useMatches } from "@tanstack/react-router";
import {
  BanIcon,
  BookOpenIcon,
  ActivityIcon,
  CalendarClockIcon,
  CameraIcon,
  ChevronRightIcon,
  GaugeIcon,
  SquareDashedIcon,
  CloudIcon,
  CopyIcon,
  CrownIcon,
  FileWarningIcon,
  GalleryVerticalIcon,
  DatabaseIcon,
  FlagIcon,
  GlobeIcon,
  HashIcon,
  ImageIcon,
  InboxIcon,
  KeyRoundIcon,
  LanguagesIcon,
  LayoutDashboardIcon,
  LayoutListIcon,
  ListChecksIcon,
  PackageIcon,
  PackageSearchIcon,
  PaintbrushIcon,
  PaletteIcon,
  LayersIcon,
  ScrollTextIcon,
  SendIcon,
  ShapesIcon,
  SparklesIcon,
  SwordsIcon,
  MapIcon,
  SpellCheckIcon,
  SwatchBookIcon,
  TagIcon,
  TagsIcon,
  TrophyIcon,
  UsersIcon,
} from "lucide-react";
import { useState } from "react";
import type { ReactElement } from "react";

import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  NestedSidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import { useReviewQueueWhen } from "@/features/admin/hooks/use-catalog-review";
import { adminSectionsForPathname, hasAdminSection } from "@/features/admin/lib/admin-sections";
import type { WorkspaceWorkCounts } from "@/features/catalog-workspace/hooks/use-workspace-work-counts";
import { useWorkspaceWorkCounts } from "@/features/catalog-workspace/hooks/use-workspace-work-counts";
import { useFeatureEnabled } from "@/hooks/use-feature-flags";

const REVIEW_PATH = "/admin/review" as const;

const overviewPages = [{ to: "/admin" as const, icon: LayoutDashboardIcon, title: "Dashboard" }];

const WORKSPACE_CARDS_PATH = "/admin/workspace/cards" as const;
const WORKSPACE_PRINTINGS_PATH = "/admin/workspace/printings" as const;
const WORKSPACE_FACES_PATH = "/admin/workspace/faces" as const;

const workspacePages = [
  { to: WORKSPACE_CARDS_PATH, icon: GalleryVerticalIcon, title: "Cards" },
  { to: WORKSPACE_PRINTINGS_PATH, icon: LayersIcon, title: "Printings" },
  { to: WORKSPACE_FACES_PATH, icon: CopyIcon, title: "Faces" },
];

const WORKSPACE_RECORD_ROOTS: readonly string[] = [
  "/admin/workspace/cards",
  "/admin/workspace/printings",
  "/admin/workspace/faces",
];

const catalogPages = [
  { to: REVIEW_PATH, icon: InboxIcon, title: "Review" },
  { to: "/admin/sets" as const, icon: DatabaseIcon, title: "Sets" },
  { to: "/admin/cards" as const, icon: GalleryVerticalIcon, title: "Cards" },
  { to: "/admin/sources" as const, icon: DatabaseIcon, title: "Sources" },
  { to: "/admin/images" as const, icon: ImageIcon, title: "Images" },
  { to: "/admin/ignored-sources" as const, icon: BanIcon, title: "Review Decisions" },
  { to: "/admin/printing-desk" as const, icon: CameraIcon, title: "Printing Desk" },
];

const taxonomyPages = [
  { to: "/admin/markers" as const, icon: TagIcon, title: "Markers" },
  { to: "/admin/card-tags" as const, icon: TagsIcon, title: "Card Tags" },
  { to: "/admin/custom-tags" as const, icon: TagIcon, title: "Custom Tags" },
  { to: "/admin/distribution-channels" as const, icon: MapIcon, title: "Distribution Channels" },
  { to: "/admin/booster-pools" as const, icon: PackageIcon, title: "Booster Pools" },
  { to: "/admin/domains" as const, icon: PaletteIcon, title: "Domains" },
  { to: "/admin/card-types" as const, icon: ShapesIcon, title: "Card Types" },
  { to: "/admin/super-types" as const, icon: CrownIcon, title: "Supertypes" },
  { to: "/admin/deck-zones" as const, icon: LayoutListIcon, title: "Deck Zones" },
  { to: "/admin/deck-formats" as const, icon: SwordsIcon, title: "Deck Formats" },
  { to: "/admin/rarities" as const, icon: SparklesIcon, title: "Rarities" },
  { to: "/admin/finishes" as const, icon: PaintbrushIcon, title: "Finishes" },
  { to: "/admin/art-variants" as const, icon: ImageIcon, title: "Art Variants" },
  { to: "/admin/languages" as const, icon: LanguagesIcon, title: "Languages" },
  { to: "/admin/keywords" as const, icon: HashIcon, title: "Keywords" },
];

const contentPages = [
  { to: "/admin/rules" as const, icon: BookOpenIcon, title: "Rules" },
  { to: "/admin/errata" as const, icon: FileWarningIcon, title: "Errata" },
  { to: "/admin/meta" as const, icon: TrophyIcon, title: "Meta Archive" },
  { to: "/admin/board-states" as const, icon: ShapesIcon, title: "Board States" },
];

const marketplacePages = [
  { to: "/admin/marketplace-overview" as const, icon: LayoutDashboardIcon, title: "Overview" },
  { to: "/admin/marketplace-groups" as const, icon: LayersIcon, title: "Groups" },
  { to: "/admin/products" as const, icon: PackageIcon, title: "Products" },
  { to: "/admin/unmatched" as const, icon: PackageSearchIcon, title: "Unmatched products" },
  { to: "/admin/ignored-products" as const, icon: BanIcon, title: "Ignored Products" },
];

const operationsPages = [
  { to: "/admin/status" as const, icon: ActivityIcon, title: "Status" },
  { to: "/admin/jobs" as const, icon: CalendarClockIcon, title: "Jobs" },
  { to: "/admin/job-runs" as const, icon: ListChecksIcon, title: "Job Runs" },
  { to: "/admin/printing-events" as const, icon: SendIcon, title: "Printing Events" },
  { to: "/admin/audit" as const, icon: ScrollTextIcon, title: "Audit Log" },
  { to: "/admin/cache" as const, icon: CloudIcon, title: "Cache" },
];

const peoplePages = [
  { to: "/admin/users" as const, icon: UsersIcon, title: "Users" },
  { to: "/admin/organizations" as const, icon: CrownIcon, title: "Organizations" },
  { to: "/admin/group-banners" as const, icon: ImageIcon, title: "Group Banners" },
  { to: "/admin/api-keys" as const, icon: KeyRoundIcon, title: "API Keys" },
];

const configPages = [
  { to: "/admin/feature-flags" as const, icon: FlagIcon, title: "Feature Flags" },
  { to: "/admin/site-settings" as const, icon: GlobeIcon, title: "Site Settings" },
];

const devToolPages = [
  { to: "/admin/design" as const, icon: SwatchBookIcon, title: "Design" },
  { to: "/admin/typography-review" as const, icon: SpellCheckIcon, title: "Typography" },
  { to: "/admin/scan" as const, icon: CameraIcon, title: "Scan Test" },
  ...(import.meta.env.DEV
    ? [
        { to: "/admin/scan-bench" as const, icon: GaugeIcon, title: "Scan Bench" },
        { to: "/admin/outline-labels" as const, icon: SquareDashedIcon, title: "Outline Labels" },
      ]
    : []),
];

const otherGroups = [
  { label: "Content", pages: contentPages },
  { label: "Taxonomy", pages: taxonomyPages, collapsible: true },
  { label: "Operations", pages: operationsPages },
  { label: "People", pages: peoplePages },
  { label: "Config", pages: configPages },
  { label: "Dev Tools", pages: devToolPages, collapsible: true },
];

const groups = [
  { label: "Overview", pages: overviewPages },
  { label: "Catalog", pages: catalogPages },
  { label: "Marketplaces", pages: marketplacePages },
  ...otherGroups,
];

const workspaceGroups = [
  { label: "Overview", pages: overviewPages },
  { label: "Workspace", pages: workspacePages },
  { label: "Catalog", pages: catalogPages },
  { label: "Marketplaces", pages: marketplacePages },
  ...otherGroups,
];

/** The dashboard is an index route, so its match reports "/admin/" while the link is "/admin". */
function isCurrent(currentPath: string | undefined, to: string): boolean {
  if (currentPath === to || currentPath === `${to}/`) {
    return true;
  }
  return WORKSPACE_RECORD_ROOTS.includes(to) && currentPath?.startsWith(`${to}/`) === true;
}

const BADGE_LINK_CLASS = "ring-sidebar-ring rounded-md outline-hidden focus-visible:ring-2";

function WorkspaceWorkBadges({ to, counts }: { to: string; counts: WorkspaceWorkCounts }) {
  const badges: ReactElement[] = [];
  if (to === WORKSPACE_CARDS_PATH && counts.cards > 0) {
    badges.push(
      <Link
        key="cards"
        to={WORKSPACE_CARDS_PATH}
        search={{ queue: "review" }}
        aria-label={`${counts.cards} cards to review`}
        className={BADGE_LINK_CLASS}
      >
        <Badge variant="count">{counts.cards}</Badge>
      </Link>,
    );
  }
  if (to === WORKSPACE_PRINTINGS_PATH && counts.printings > 0) {
    badges.push(
      <Link
        key="printings"
        to={WORKSPACE_PRINTINGS_PATH}
        search={{ filter: "needs-review" }}
        aria-label={`${counts.printings} printings to review`}
        className={BADGE_LINK_CLASS}
      >
        <Badge variant="count">{counts.printings}</Badge>
      </Link>,
    );
  }
  if (to === WORKSPACE_PRINTINGS_PATH && counts.listings !== undefined && counts.listings > 0) {
    badges.push(
      <Link
        key="listings"
        to={WORKSPACE_PRINTINGS_PATH}
        search={{ queue: "listings" }}
        aria-label={`${counts.listings} cards with listings to map`}
        title="Listings to map"
        className={BADGE_LINK_CLASS}
      >
        <Badge variant="neutral" size="sm">
          {counts.listings}
        </Badge>
      </Link>,
    );
  }
  if (to === WORKSPACE_FACES_PATH && counts.faces > 0) {
    badges.push(
      <Link
        key="faces"
        to={WORKSPACE_FACES_PATH}
        search={{ filter: "needs-review" }}
        aria-label={`${counts.faces} faces to review`}
        className={BADGE_LINK_CLASS}
      >
        <Badge variant="count">{counts.faces}</Badge>
      </Link>,
    );
  }
  if (badges.length === 0) {
    return null;
  }
  return (
    <div
      data-sidebar="menu-action"
      className="absolute top-1.5 right-1 flex items-center gap-1 group-data-[collapsible=icon]:hidden"
    >
      {badges}
    </div>
  );
}

export function AdminSidebar() {
  const matches = useMatches();
  const currentMatch = matches.at(-1);
  const { data: access } = useAdminAccess();
  const workspaceEnabled = useFeatureEnabled("catalog-workspace");

  // Partial admins (per-section grants, no full admin role) only see the
  // sections they hold; groups left empty disappear entirely.
  const isAdmin = access?.isAdmin === true;
  const sections = access?.sections ?? [];
  const canReview = hasAdminSection(access, "card-review");
  const { data: reviewQueue } = useReviewQueueWhen(canReview && !workspaceEnabled);
  const workCounts = useWorkspaceWorkCounts({ enabled: workspaceEnabled, listings: true });
  const openReviews = reviewQueue?.counts.open ?? 0;
  const currentPath = currentMatch?.fullPath;
  const [openGroups, setOpenGroups] = useState<Partial<Record<string, boolean>>>({});
  const visibleGroups = (workspaceEnabled ? workspaceGroups : groups)
    .map((group) => ({
      ...group,
      collapsible: "collapsible" in group && group.collapsible,
      pages: isAdmin
        ? group.pages
        : group.pages.filter((page) =>
            adminSectionsForPathname(page.to).some((section) => sections.includes(section)),
          ),
    }))
    .filter((group) => group.pages.length > 0);

  return (
    <NestedSidebar className="ml-safe">
      <SidebarContent>
        {visibleGroups.map((group) => {
          const menu = (
            <SidebarMenu className="gap-1">
              {group.pages.map((page) => (
                <SidebarMenuItem key={page.to}>
                  <SidebarMenuButton
                    isActive={isCurrent(currentPath, page.to)}
                    render={<Link to={page.to} />}
                  >
                    <page.icon />
                    <span>{page.title}</span>
                    {page.to === REVIEW_PATH && !workspaceEnabled && openReviews > 0 && (
                      <Badge variant="count" className="ml-auto">
                        {openReviews}
                      </Badge>
                    )}
                  </SidebarMenuButton>
                  {workCounts && <WorkspaceWorkBadges to={page.to} counts={workCounts} />}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          );
          if (!group.collapsible) {
            return (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                {menu}
              </SidebarGroup>
            );
          }
          const open =
            openGroups[group.label] ?? group.pages.some((page) => isCurrent(currentPath, page.to));
          return (
            <Collapsible
              key={group.label}
              open={open}
              onOpenChange={(next) => setOpenGroups((prev) => ({ ...prev, [group.label]: next }))}
            >
              <SidebarGroup>
                <SidebarGroupLabel
                  className="group hover:bg-sidebar-accent cursor-pointer gap-1.5 transition-colors"
                  render={<CollapsibleTrigger />}
                >
                  <ChevronRightIcon className="size-3! transition-transform group-data-[panel-open]:rotate-90" />
                  <span className="min-w-0 flex-1 truncate text-left">{group.label}</span>
                </SidebarGroupLabel>
                <CollapsibleContent className="overflow-hidden transition-[height] duration-200 data-[ending-style]:h-0 data-[starting-style]:h-0">
                  {menu}
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>
    </NestedSidebar>
  );
}
