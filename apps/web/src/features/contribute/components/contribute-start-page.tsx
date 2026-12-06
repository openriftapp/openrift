import { Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";

import { Heading } from "@/components/heading";
import { buttonVariants } from "@/components/ui/button";
import { CatalogCardSearchField } from "@/features/cards/components/catalog-card-picker";
import { ContributeHero } from "@/features/contribute/components/contribute-hero";
import { MyMissingImagesSection } from "@/features/contribute/components/my-missing-images-section";
import { YourSubmissionsCard } from "@/features/contribute/components/your-submissions-card";
import { cn, PAGE_PADDING_NO_TOP, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

function steps(): { title: string; description: string }[] {
  return [
    { title: m.contribute_step_send_title(), description: m.contribute_step_send_desc() },
    { title: m.contribute_step_review_title(), description: m.contribute_step_review_desc() },
    { title: m.contribute_step_live_title(), description: m.contribute_step_live_desc() },
  ];
}

export function ContributeStartPage() {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-8">
      <ContributeHero
        title={m.contribute_chooser_hero_title()}
        lead={m.contribute_chooser_hero_lead()}
      />

      <div className={cn(PAGE_WIDTH.capped, PAGE_PADDING_NO_TOP, "flex flex-col gap-8")}>
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Heading level={2}>{m.contribute_wizard_start_title()}</Heading>
            <p className="text-muted-foreground">{m.contribute_wizard_start_lead()}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <CatalogCardSearchField
              className="w-full sm:w-80"
              onPick={(card) =>
                void navigate({
                  to: "/contribute/card/$cardSlug",
                  params: { cardSlug: card.slug },
                })
              }
            />
            <Link
              to="/contribute/card"
              className={cn(buttonVariants({ variant: "outline" }), "no-underline")}
            >
              <PlusIcon className="size-4" />
              {m.contribute_wizard_start_new_card()}
            </Link>
          </div>
        </section>

        <MyMissingImagesSection layout="tiles" />

        <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <Heading level={2}>{m.contribute_chooser_next_title()}</Heading>
            <ol className="flex flex-col gap-3">
              {steps().map((step, index) => (
                <li key={step.title} className="flex items-start gap-3">
                  <span className="bg-primary text-primary-foreground font-heading flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
                    {index + 1}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{step.title}</span>
                    <span className="text-muted-foreground text-sm">{step.description}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <YourSubmissionsCard className="lg:mt-10" />
        </section>
      </div>
    </div>
  );
}
