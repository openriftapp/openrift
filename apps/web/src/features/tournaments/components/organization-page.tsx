import {
  PageDescription,
  PageTopBar,
  PageTopBarSticky,
  PageTopBarTitle,
} from "@/components/layout/page-top-bar";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/section-heading";
import { OrgDeckCheckKeysSection } from "@/features/tournaments/components/deck-check-keys-section";
import { OrganizationMembers } from "@/features/tournaments/components/organization-members";
import { useOrganization } from "@/features/tournaments/hooks/use-organizations";
import { cn, PAGE_PADDING_NO_TOP, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function OrganizationPage({ id }: { id: string }) {
  const { data } = useOrganization(id);
  const canManage = data.viewerRole === "owner" || data.viewerRole === "manager";

  return (
    <>
      <PageTopBarSticky width="capped">
        <PageTopBar>
          <PageTopBarTitle>{data.name}</PageTopBarTitle>
          <Badge variant="outline" className="shrink-0 font-mono">
            {data.slug}
          </Badge>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "flex flex-col gap-6 pt-3", PAGE_PADDING_NO_TOP)}>
        {data.description ? <PageDescription>{data.description}</PageDescription> : null}

        <section className="flex flex-col gap-3">
          <OrganizationMembers
            id={id}
            title={
              <SectionHeading count={data.members.length}>
                {m.tournaments_org_members_heading()}
              </SectionHeading>
            }
            addDescription={m.tournaments_org_add_member_description()}
            removeDescription={(name) => m.tournaments_org_remove_member_description({ name })}
          />
        </section>

        {canManage ? (
          <section className="flex flex-col gap-3">
            <SectionHeading>{m.tournaments_org_integrations_heading()}</SectionHeading>
            <OrgDeckCheckKeysSection orgId={id} enabled={canManage} />
          </section>
        ) : null}
      </div>
    </>
  );
}
