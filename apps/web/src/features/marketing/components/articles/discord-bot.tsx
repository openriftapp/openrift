import { ParaglideMessage } from "@inlang/paraglide-js-react";
import {
  BookOpenTextIcon,
  CoinsIcon,
  LayoutGridIcon,
  MessageSquareTextIcon,
  SlashSquareIcon,
} from "lucide-react";

import { Heading } from "@/components/heading";
import { PROSE_MARKUP } from "@/components/message-markup";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { TextLink } from "@/components/ui/text-link";
import { ArticleFeatureCard, StepRow } from "@/features/marketing/components/article-cards";
import { marketplaceNames } from "@/features/marketing/lib/marketplace-copy";
import { SOCIAL_LINKS } from "@/lib/social-links";
import { m } from "@/paraglide/messages.js";

export default function DiscordBotArticle() {
  return (
    <div className="space-y-8">
      <p className="text-muted-foreground">{m.help_discord_bot_intro()}</p>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_add_heading()}</Heading>
        <p className="text-muted-foreground">
          <ParaglideMessage message={m.help_discord_bot_add_intro} markup={PROSE_MARKUP} />
        </p>
        <div className="mt-3 space-y-2">
          <StepRow
            step={1}
            title={m.help_discord_bot_step_1_title()}
            description={m.help_discord_bot_step_1_description()}
          />
          <StepRow
            step={2}
            title={m.help_discord_bot_step_2_title()}
            description={m.help_discord_bot_step_2_description()}
          />
          <StepRow
            step={3}
            title={m.help_discord_bot_step_3_title()}
            description={m.help_discord_bot_step_3_description()}
          />
        </div>
        <p className="mt-3">
          <TextLink
            className="font-medium"
            render={<ExternalAnchor href={SOCIAL_LINKS.discordBotInvite} />}
          >
            {m.help_discord_bot_invite_link()}
          </TextLink>
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_card_heading()}</Heading>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ArticleFeatureCard
            icon={<SlashSquareIcon className="size-4" />}
            title={m.help_discord_bot_card_name_title()}
            description={m.help_discord_bot_card_name_description()}
          />
          <ArticleFeatureCard
            icon={<MessageSquareTextIcon className="size-4" />}
            title={m.help_discord_bot_card_printing_title()}
            description={m.help_discord_bot_card_printing_description()}
          />
        </div>
        <p className="text-muted-foreground mt-3">
          <ParaglideMessage message={m.help_discord_bot_card_numbers} markup={PROSE_MARKUP} />
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_deck_heading()}</Heading>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ArticleFeatureCard
            icon={<SlashSquareIcon className="size-4" />}
            title={m.help_discord_bot_deck_code_title()}
            description={m.help_discord_bot_deck_code_description()}
          />
          <ArticleFeatureCard
            icon={<LayoutGridIcon className="size-4" />}
            title={m.help_discord_bot_deck_image_title()}
            description={m.help_discord_bot_deck_image_description()}
          />
        </div>
        <p className="text-muted-foreground mt-3">{m.help_discord_bot_deck_missing_cards()}</p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_rule_heading()}</Heading>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ArticleFeatureCard
            icon={<SlashSquareIcon className="size-4" />}
            title={m.help_discord_bot_rule_number_title()}
            description={m.help_discord_bot_rule_number_description()}
          />
          <ArticleFeatureCard
            icon={<BookOpenTextIcon className="size-4" />}
            title={m.help_discord_bot_rule_sources_title()}
            description={m.help_discord_bot_rule_sources_description()}
          />
        </div>
        <p className="text-muted-foreground mt-3">
          <ParaglideMessage message={m.help_discord_bot_rule_inline} markup={PROSE_MARKUP} />
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_search_heading()}</Heading>
        <p className="text-muted-foreground">
          <ParaglideMessage message={m.help_discord_bot_search} markup={PROSE_MARKUP} />
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_link_heading()}</Heading>
        <p className="text-muted-foreground">
          <ParaglideMessage message={m.help_discord_bot_link} markup={PROSE_MARKUP} />
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_discord_bot_mention_heading()}</Heading>
        <p className="text-muted-foreground">
          <ParaglideMessage message={m.help_discord_bot_mention} markup={PROSE_MARKUP} />
        </p>
      </section>

      <Alert>
        <CoinsIcon className="size-4" />
        <AlertDescription>
          {m.help_discord_bot_prices_alert({ marketplaces: marketplaceNames() })}
        </AlertDescription>
      </Alert>
    </div>
  );
}
