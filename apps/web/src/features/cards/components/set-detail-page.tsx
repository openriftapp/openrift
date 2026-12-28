import { imageUrl } from "@openrift/shared/image-url";
import { EMPTY_PRICE_LOOKUP } from "@openrift/shared/price-lookup";
import { deduplicateByCard } from "@openrift/shared/printing-select";
import { countPrintings, sideKey } from "@openrift/shared/printing-side";
import type { Printing } from "@openrift/shared/types/catalog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, getRouteApi } from "@tanstack/react-router";

import {
  PAGE_HERO_EYEBROW_CLASS,
  PageHero,
  PageHeroCardFan,
  PageHeroStats,
} from "@/components/layout/page-hero";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { CardGridSkeleton } from "@/features/cards/components/card-grid-skeleton";
import { CardThumbnail } from "@/features/cards/components/card-thumbnail";
import { useCardThumbnailDisplayWith } from "@/features/cards/hooks/use-card-thumbnail-display";
import { usePricesOnDemand } from "@/features/cards/hooks/use-prices";
import { publicSetDetailQueryOptions } from "@/features/cards/lib/public-sets-queries";
import { setReleaseSentence } from "@/features/cards/lib/set-hero-copy";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { useLanguageLabels } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { cn, PAGE_PADDING_NO_TOP } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

const routeApi = getRouteApi("/_app/sets_/$setSlug");

// Must mirror SET_GRID's breakpoints; fixed px above the container width cap.
const SETS_CARD_SIZES =
  "(min-width: 2560px) 291px, (min-width: 2160px) 240px, (min-width: 1720px) 186px, (min-width: 1536px) 131px, (min-width: 1280px) 184px, (min-width: 1024px) calc((100vw - 88px) / 5 - 12px), (min-width: 768px) calc((100vw - 72px) / 4 - 12px), (min-width: 640px) calc((100vw - 56px) / 3 - 12px), calc((100vw - 40px) / 2 - 12px)";

const SET_GRID =
  "grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8";

export function SetDetailPage() {
  const { setSlug } = routeApi.useParams();
  const { data } = useSuspenseQuery(publicSetDetailQueryOptions(setSlug));
  const navigate = useNavigate();
  const router = useRouter();
  const showImages = useDisplayStore((s) => s.showImages);
  const hydrated = useHydrated();
  // Read after hydration so the price map stays out of the server-rendered HTML.
  const display = useCardThumbnailDisplayWith(usePricesOnDemand(hydrated) ?? EMPTY_PRICE_LOOKUP);
  const effectiveLanguageOrder = useEffectiveLanguageOrder();
  const languageLabels = useLanguageLabels();

  const uniquePrintings = deduplicateByCard(data.printings, effectiveLanguageOrder);
  const printingsByCardId = Map.groupBy(data.printings, (printing) => printing.cardId);
  const fanUrls = uniquePrintings
    .flatMap((printing) =>
      printing.images[0] ? [imageUrl(printing.images[0].imageId, "400w")] : [],
    )
    .slice(0, 3);

  const cardPage = (printing: Printing) =>
    ({
      to: "/cards/$cardSlug/{-$printingSlug}",
      params: { cardSlug: printing.card.slug },
    }) as const;
  const handleCardClick = (printing: Printing) => {
    void navigate(cardPage(printing));
  };

  return (
    <>
      <PageHero
        width="full"
        eyebrow={
          <span className={cn(PAGE_HERO_EYEBROW_CLASS, "flex items-center gap-1.5")}>
            <TextLink variant="inherit" render={<Link to="/sets" />}>
              {m.sets_title()}
            </TextLink>
            <span aria-hidden="true" className="text-muted-foreground">
              /
            </span>
            {data.set.slug} ·{" "}
            {data.set.setType === "main" ? m.set_type_main_set() : m.set_type_supplemental_set()}
          </span>
        }
        title={data.set.name}
        lead={setReleaseSentence(data.set.releases, languageLabels) ?? undefined}
        aside={<PageHeroCardFan urls={fanUrls} />}
      >
        <PageHeroStats
          stats={[
            { key: "cards", label: m.hero_stat_cards(), value: uniquePrintings.length },
            {
              key: "printings",
              label: m.hero_stat_printings(),
              value: countPrintings(data.printings),
            },
          ]}
        />
        <Link
          to="/cards"
          search={{ sets: [setSlug] }}
          className={buttonVariants({ className: "mt-3" })}
        >
          {m.sets_open_in_browser()}
        </Link>
      </PageHero>

      <div className={cn("pt-3", PAGE_PADDING_NO_TOP)}>
        <div className={SET_GRID}>
          {uniquePrintings.map((printing) => (
            <CardThumbnail
              key={sideKey(printing)}
              printing={printing}
              onClick={handleCardClick}
              href={router.buildLocation(cardPage(printing)).href}
              showImages={showImages}
              display={display}
              sizes={SETS_CARD_SIZES}
              view="cards"
              siblings={printingsByCardId.get(printing.cardId)}
            />
          ))}
        </div>
      </div>
    </>
  );
}

export function SetDetailPending() {
  return (
    <>
      <PageHero width="full" title={<Skeleton className="h-12 w-64" />} />
      <div className={cn("pt-3", PAGE_PADDING_NO_TOP)}>
        <CardGridSkeleton count={20} padded gridClassName={SET_GRID} />
      </div>
    </>
  );
}
