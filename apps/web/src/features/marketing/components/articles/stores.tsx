import { ParaglideMessage } from "@inlang/paraglide-js-react";
import {
  ClockIcon,
  HeartIcon,
  ImageIcon,
  InboxIcon,
  ListChecksIcon,
  MailIcon,
  PlugIcon,
  LinkIcon,
  PencilLineIcon,
  TagsIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";

import { Heading } from "@/components/heading";
import { PROSE_MARKUP, linkMarkup } from "@/components/message-markup";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ArticleFeatureCard, StepRow } from "@/features/marketing/components/article-cards";
import { m } from "@/paraglide/messages.js";

const STORES_LINK = { link: linkMarkup("/stores"), strong: PROSE_MARKUP.strong };

export default function StoresArticle() {
  return (
    <div className="space-y-8">
      <p className="text-muted-foreground">{m.help_stores_intro()}</p>

      <section>
        <Heading className="mb-2">{m.help_stores_claim_heading()}</Heading>
        <div className="mt-3 space-y-2">
          <StepRow
            step={1}
            title={m.help_stores_claim_step_1_title()}
            description={
              <ParaglideMessage message={m.help_stores_claim_step_1_desc} markup={STORES_LINK} />
            }
          />
          <StepRow
            step={2}
            title={m.help_stores_claim_step_2_title()}
            description={
              <ParaglideMessage
                message={m.help_stores_claim_step_2_desc}
                inputs={{ action: m.stores_claim_button() }}
                markup={PROSE_MARKUP}
              />
            }
          />
          <StepRow
            step={3}
            title={m.help_stores_claim_step_3_title()}
            description={m.help_stores_claim_step_3_desc()}
          />
          <StepRow
            step={4}
            title={m.help_stores_claim_step_4_title()}
            description={
              <ParaglideMessage
                message={m.help_stores_claim_step_4_desc}
                inputs={{ action: m.stores_edit_page(), mine: m.stores_mine_heading() }}
                markup={PROSE_MARKUP}
              />
            }
          />
        </div>
      </section>

      <section>
        <Heading className="mb-2">{m.help_stores_missing_heading()}</Heading>
        <p className="text-muted-foreground">
          <ParaglideMessage
            message={m.help_stores_missing_p}
            inputs={{ action: m.stores_propose_button() }}
            markup={STORES_LINK}
          />
        </p>
      </section>

      <section>
        <Heading className="mb-2">{m.help_stores_add_heading()}</Heading>
        <p className="text-muted-foreground">{m.help_stores_add_intro()}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ArticleFeatureCard
            icon={<ImageIcon className="size-4" />}
            title={m.help_stores_add_about_title()}
            description={m.help_stores_add_about_desc()}
          />
          <ArticleFeatureCard
            icon={<ClockIcon className="size-4" />}
            title={m.stores_hours_heading()}
            description={m.help_stores_add_hours_desc()}
          />
          <ArticleFeatureCard
            icon={<LinkIcon className="size-4" />}
            title={m.stores_links_heading()}
            description={m.help_stores_add_links_desc()}
          />
          <ArticleFeatureCard
            icon={<UserPlusIcon className="size-4" />}
            title={m.stores_people_title()}
            description={m.help_stores_add_people_desc()}
          />
          <ArticleFeatureCard
            icon={<UsersIcon className="size-4" />}
            title={m.stores_groups_heading()}
            description={m.help_stores_add_groups_desc()}
          />
          <ArticleFeatureCard
            icon={<TagsIcon className="size-4" />}
            title={m.stores_cards_title()}
            description={m.help_stores_add_cards_desc()}
          />
          <ArticleFeatureCard
            icon={<HeartIcon className="size-4" />}
            title={m.store_demand_title()}
            description={m.help_stores_add_demand_desc()}
          />
          <ArticleFeatureCard
            icon={<InboxIcon className="size-4" />}
            title={m.stores_requests_title()}
            description={m.help_stores_add_requests_desc()}
          />
          <ArticleFeatureCard
            icon={<ListChecksIcon className="size-4" />}
            title={m.help_stores_add_on_lists_title()}
            description={m.help_stores_add_on_lists_desc()}
          />
          <ArticleFeatureCard
            icon={<MailIcon className="size-4" />}
            title={m.help_stores_add_stock_emails_title()}
            description={m.help_stores_add_stock_emails_desc()}
          />
          <ArticleFeatureCard
            icon={<PlugIcon className="size-4" />}
            title={m.help_stores_add_api_title()}
            description={m.help_stores_add_api_desc()}
          />
        </div>
        <Alert className="mt-3">
          <PencilLineIcon className="text-primary" />
          <AlertTitle>{m.help_stores_cards_note_title()}</AlertTitle>
          <AlertDescription>
            <p>{m.help_stores_cards_note_p()}</p>
          </AlertDescription>
        </Alert>
      </section>

      <section>
        <Heading className="mb-2">{m.help_stores_platform_heading()}</Heading>
        <p className="text-muted-foreground">{m.help_stores_platform_p()}</p>
      </section>
    </div>
  );
}
