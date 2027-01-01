import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { legendDisplayName } from "@openrift/shared/card-name";
import { DEVELOPERS_SHOWCASE } from "@openrift/shared/developers-showcase";
import { imageUrl } from "@openrift/shared/image-url";
import { useQuery } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Heading } from "@/components/heading";
import { externalLinkMarkup, linkMarkup, PROSE_MARKUP } from "@/components/message-markup";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Code, CodeBlock } from "@/components/ui/code";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cardDetailQueryOptions } from "@/features/cards/lib/card-detail-queries";
import { DevelopersHero } from "@/features/marketing/components/developers-hero";
import type { DevelopersShowcaseCard } from "@/features/marketing/components/developers-hero";
import { HelpPageLayout } from "@/features/marketing/components/help-article-page";
import { DEVELOPER_ENDPOINT_PATHS } from "@/features/marketing/lib/developer-endpoints";
import type { DeveloperEndpointPath } from "@/features/marketing/lib/developer-endpoints";
import { useHydrated } from "@/hooks/use-hydrated";
import { getSiteUrl } from "@/lib/site-config";
import { SOCIAL_LINKS } from "@/lib/social-links";
import { m } from "@/paraglide/messages.js";

// Paths stay relative to the site origin: getSiteUrl() reads window.location.origin
// on the client and can mismatch the SSR value, causing a hydration error.
const ENDPOINT_DESCRIPTIONS: Record<DeveloperEndpointPath, () => string> = {
  "/api/v1/catalog": m.developers_endpoint_catalog,
  "/api/v1/cards/{cardSlug}": m.developers_endpoint_card,
  "/api/v1/search": m.developers_endpoint_search,
  "/api/v1/search/named": m.developers_endpoint_named,
  "/api/v1/search/random": m.developers_endpoint_random,
  "/api/v1/sets": m.developers_endpoint_sets,
  "/api/v1/prices": m.developers_endpoint_prices,
  "/api/v1/prices/{printingId}": m.developers_endpoint_printing_prices,
  "/api/v1/prices/links": m.developers_endpoint_links,
  "/api/v1/rules": m.developers_endpoint_rules,
  "/api/v1/rules/versions": m.developers_endpoint_rule_versions,
};

function endpoints(): { path: string; description: string }[] {
  return DEVELOPER_ENDPOINT_PATHS.map((path) => ({
    path,
    description: ENDPOINT_DESCRIPTIONS[path](),
  }));
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <Heading>{heading}</Heading>
      {children}
    </section>
  );
}

function Paragraph({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}

function useShowcaseCard(): DevelopersShowcaseCard | null {
  const { data } = useQuery(cardDetailQueryOptions(DEVELOPERS_SHOWCASE.cardSlug));
  if (!data) {
    return null;
  }
  const printing =
    data.printings.find(
      (row) => row.publicCode === DEVELOPERS_SHOWCASE.publicCode && row.language === "EN",
    ) ?? data.printings.find((row) => row.images.length > 0);
  if (!printing) {
    return null;
  }
  const imageId = printing.images.at(0)?.imageId;
  return {
    name: legendDisplayName(data.card),
    energy: data.card.energy,
    tags: data.card.tags,
    domains: data.card.domains,
    rulesText: printing.printedRulesText,
    publicCode: printing.publicCode,
    imageSrc: imageId ? imageUrl(imageId, "400w") : null,
  };
}

export function DevelopersPage() {
  const hydrated = useHydrated();
  const origin = hydrated ? getSiteUrl() : "";
  const showcase = useShowcaseCard();
  const userAgent = "MyDeckTool/1.0 (you@example.com)";

  return (
    <HelpPageLayout title={m.developers_title()}>
      <div className="space-y-8">
        <DevelopersHero
          origin={origin}
          card={showcase}
          lead={
            <ParaglideMessage
              message={m.developers_intro}
              markup={{
                link: externalLinkMarkup(SOCIAL_LINKS.githubRepo),
              }}
            />
          }
        />

        <Section heading={m.developers_quickstart_heading()}>
          <Paragraph>{m.developers_quickstart_p()}</Paragraph>
          <CodeBlock className="mt-3 text-sm">{`curl -A "${userAgent}" -o catalog.json ${origin}/api/v1/catalog`}</CodeBlock>
          <Paragraph>
            <ParaglideMessage message={m.developers_identify_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_docs_p}
              markup={{ link2: linkMarkup("/api/developers/ui") }}
            />
          </Paragraph>
        </Section>

        <Section heading={m.developers_read_heading()}>
          <Table>
            <TableHeader className="max-sm:sr-only">
              <TableRow>
                <TableHead>{m.developers_table_endpoint()}</TableHead>
                <TableHead>{m.developers_table_returns()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {endpoints().map((endpoint) => (
                <TableRow key={endpoint.path} className="max-sm:flex max-sm:flex-col">
                  <TableCell className="align-top max-sm:pb-0">
                    <Code>{endpoint.path}</Code>
                  </TableCell>
                  <TableCell className="text-muted-foreground align-top whitespace-normal">
                    {endpoint.description}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_identify_cors_p}
              markup={{
                link: externalLinkMarkup(SOCIAL_LINKS.discordInvite),
              }}
            />
          </Paragraph>
        </Section>

        <Section heading={m.developers_catalog_heading()}>
          <Paragraph>{m.developers_catalog_shape_p()}</Paragraph>
          <Paragraph>
            <ParaglideMessage message={m.developers_catalog_lookup_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_catalog_images_p}
              markup={{
                ...PROSE_MARKUP,
                imagepath: () => (
                  <Code>
                    {origin}/media/cards/{"{imageId}-{size}"}.webp
                  </Code>
                ),
              }}
            />
          </Paragraph>
          <Paragraph>{m.developers_catalog_images_terms_p()}</Paragraph>
        </Section>

        <Section heading={m.developers_search_heading()}>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_search_p}
              markup={{ ...PROSE_MARKUP, link: linkMarkup("/help/search-syntax") }}
            />
          </Paragraph>
          <CodeBlock className="mt-3 text-sm">{`curl -A "${userAgent}" "${origin}/api/v1/search?q=t%3Aunit%20d%3Afury%20e%3C%3D3&limit=20"`}</CodeBlock>
          <Paragraph>
            <ParaglideMessage message={m.developers_search_details_p} markup={PROSE_MARKUP} />
          </Paragraph>
        </Section>

        <Section heading={m.developers_account_heading()}>
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription className="text-wrap md:text-wrap">
              {m.developers_account_stability_p()}
            </AlertDescription>
          </Alert>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_account_p}
              markup={{
                ...PROSE_MARKUP,
                link: linkMarkup("/profile"),
                collections: linkMarkup("/api/developers/ui#/Collections"),
                copies: linkMarkup("/api/developers/ui#/Copies"),
                lists: linkMarkup("/api/developers/ui#/Lists"),
                decks: linkMarkup("/api/developers/ui#/Decks"),
              }}
            />
          </Paragraph>
          <Paragraph>
            <ParaglideMessage message={m.developers_account_example_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <CodeBlock className="mt-3 text-sm">
            {[
              `curl -A "${userAgent}" "${origin}/api/v1/search?q=OGN-202&unique=prints"`,
              "",
              `curl -A "${userAgent}" -H "x-api-key: orift_…" -H "content-type: application/json" \\`,
              `  -d '{"copies":[{"printingId":"…"}]}' ${origin}/api/v1/copies`,
            ].join("\n")}
          </CodeBlock>
          <Paragraph>{m.developers_account_limits_p()}</Paragraph>
        </Section>

        <Section heading={m.developers_store_heading()}>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_store_p}
              markup={{ ...PROSE_MARKUP, link: linkMarkup("/api/developers/ui#/Store%20lists") }}
            />
          </Paragraph>
          <Paragraph>
            <ParaglideMessage message={m.developers_store_lines_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <CodeBlock className="mt-3 text-sm">
            {[
              `curl -A "${userAgent}" -X PATCH -H "x-api-key: orift_…" -H "content-type: application/json" \\`,
              `  -d '{"lines":[{"card":"OGN-001","finish":"foil","language":"EN","condition":"near-mint","priceCents":400,"quantity":2}]}' \\`,
              `  ${origin}/api/v1/store-lists/selling`,
            ].join("\n")}
          </CodeBlock>
        </Section>

        <Section heading={m.developers_links_heading()}>
          <Paragraph>{m.developers_prices_p()}</Paragraph>
          <Paragraph>
            <ParaglideMessage message={m.developers_links_p} markup={PROSE_MARKUP} />
          </Paragraph>
        </Section>

        <Section heading={m.developers_caching_heading()}>
          <Paragraph>
            <ParaglideMessage message={m.developers_caching_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <CodeBlock className="mt-3 text-sm">
            {[
              `$ curl -si -A "${userAgent}" ${origin}/api/v1/sets`,
              "HTTP/2 200",
              "cache-control: public, max-age=3600, stale-while-revalidate=86400",
              'etag: "ef44dbbc"',
              "",
              `$ curl -si -A "${userAgent}" -H 'If-None-Match: "ef44dbbc"' ${origin}/api/v1/sets`,
              "HTTP/2 304",
            ].join("\n")}
          </CodeBlock>
          <Paragraph>
            <ParaglideMessage message={m.developers_caching_example_p} markup={PROSE_MARKUP} />
          </Paragraph>
          <Paragraph>{m.developers_limits_p()}</Paragraph>
        </Section>

        <Section heading={m.developers_attribution_heading()}>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_attribution_p}
              markup={{ code: () => <Code>/cards/{"{card-slug}"}</Code> }}
            />
          </Paragraph>
        </Section>

        <Section heading={m.developers_terms_heading()}>
          <Paragraph>{m.developers_license_p()}</Paragraph>
          <Paragraph>{m.developers_marketplace_terms_p()}</Paragraph>
          <Paragraph>{m.developers_stability_p()}</Paragraph>
        </Section>

        <Section heading={m.developers_contact_heading()}>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_contribute_p}
              markup={{ link: linkMarkup("/contribute") }}
            />
          </Paragraph>
          <Paragraph>
            <ParaglideMessage
              message={m.developers_contact_p}
              markup={{
                link: externalLinkMarkup(SOCIAL_LINKS.githubIssues),
                link2: externalLinkMarkup(SOCIAL_LINKS.discordInvite),
              }}
            />
          </Paragraph>
        </Section>
      </div>
    </HelpPageLayout>
  );
}
